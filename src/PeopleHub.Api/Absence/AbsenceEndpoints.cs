using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Hcm;
using PeopleHub.Api.Security;
using PeopleHub.Core.Absence;
using PeopleHub.Core.Admin;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Security;
using PeopleHub.Data;
using PeopleHub.Data.Absence;

namespace PeopleHub.Api.Absence;

public static class AbsenceEndpoints
{
    private const int MaxFileBytes = 5 * 1024 * 1024;
    private const int MaxFilesPerOwner = 5;

    public static void MapAbsenceEndpoints(this WebApplication app)
    {
        var absence = app.MapGroup("/api/v1/absence").WithTags("Absence");
        absence.MapGet("/types", Types).RequirePermission(Permissions.AbsenceSelf)
            .WithName("ListRequestableAbsenceTypes").WithSummary("Active absence and leave of absence types");
        absence.MapGet("/balances", Balances).RequirePermission(Permissions.AbsenceSelf)
            .WithName("ListBalances").WithSummary("Balances per type for a year (own, or HR in scope with employeeId)");
        absence.MapPost("/balances/adjust", Adjust).RequirePermission(Permissions.AbsenceManage)
            .WithName("AdjustBalance").WithSummary("Add or remove days of a balance (HR, not own)");
        absence.MapGet("/requests", Requests).RequirePermission(Permissions.AbsenceSelf)
            .WithName("ListAbsenceRequests").WithSummary("Time off requests of a year (own, or HR in scope with employeeId)");
        absence.MapPost("/requests", Create).RequirePermission(Permissions.AbsenceSelf)
            .WithName("CreateAbsenceRequest").WithSummary("Request time off; goes to the manager unless the type needs no approval");
        absence.MapPost("/requests/{id:int}/cancel", Cancel).RequirePermission(Permissions.AbsenceSelf)
            .WithName("CancelAbsenceRequest").WithSummary("Cancel a pending request, or an approved one that has not started");
        absence.MapPost("/preview", Preview).RequirePermission(Permissions.AbsenceSelf)
            .WithName("PreviewAbsence").WithSummary("Days a request would take (calendar and half days) and the balance after it");
        absence.MapGet("/team-calendar", TeamCalendar).RequirePermission(Permissions.AbsenceViewTeam)
            .WithName("GetTeamCalendar").WithSummary("Approved and pending absences of the team (Manager) or org (HR), max 62 days");
        absence.MapGet("/loa", Loas).RequirePermission(Permissions.AbsenceSelf)
            .WithName("ListLeaves").WithSummary("My leaves of absence; all=true: leaves of people in HR scope");
        absence.MapGet("/loa/{id:int}", Loa).RequirePermission(Permissions.AbsenceSelf)
            .WithName("GetLeave").WithSummary("A leave of absence with its files (owner or HR in scope)");
        absence.MapPost("/loa", CreateLoa).RequirePermission(Permissions.AbsenceSelf)
            .WithName("CreateLeave").WithSummary("Request a leave of absence (HR approval)");
        absence.MapPost("/loa/{id:int}/return", Return).RequirePermission(Permissions.AbsenceManage)
            .WithName("ReturnFromLeave").WithSummary("Record the return from an active leave (HR)");

        // Bearer-token API: no cookie auth, so no antiforgery token for uploads.
        absence.MapPost("/loa/{id:int}/attachments", (int id, IFormFile file, HttpContext h, PeopleHubDbContext db, CancellationToken ct) =>
                UploadAsync(AttachmentOwners.Loa, id, file, h, db, ct))
            .RequirePermission(Permissions.AbsenceSelf).DisableAntiforgery()
            .WithName("UploadLeaveAttachment").WithSummary("Attach a justification (PDF, PNG or JPEG, max 5 MB) to my leave");
        absence.MapPost("/requests/{id:int}/attachments", (int id, IFormFile file, HttpContext h, PeopleHubDbContext db, CancellationToken ct) =>
                UploadAsync(AttachmentOwners.AbsenceRequest, id, file, h, db, ct))
            .RequirePermission(Permissions.AbsenceSelf).DisableAntiforgery()
            .WithName("UploadAbsenceAttachment").WithSummary("Attach a justification (PDF, PNG or JPEG, max 5 MB) to my request");

        var files = app.MapGroup("/api/v1/attachments").WithTags("Absence");
        files.MapGet("/{id:int}", Download).RequirePermission(Permissions.AbsenceSelf)
            .WithName("DownloadAttachment").WithSummary("Download a file (owner, or HR in scope; HR reads are logged)");
        files.MapDelete("/{id:int}", DeleteAttachment).RequirePermission(Permissions.AbsenceSelf)
            .WithName("DeleteAttachment").WithSummary("Remove a file I uploaded while its request is pending");
    }

    private static async Task<Ok<AbsenceTypesResponse>> Types(PeopleHubDbContext db, CancellationToken ct) =>
        TypedResults.Ok(new AbsenceTypesResponse(
            await db.AbsenceTypes.AsNoTracking().Where(t => t.IsActive).OrderBy(t => t.Id)
                .Select(t => new AbsenceTypeResponse(t.Id, t.Code, t.NameEn, t.NameEs, t.Unit, t.AnnualEntitlement, t.AllowNegative,
                    t.RequiresApproval, t.RequiresAttachment, t.ColorToken))
                .ToListAsync(ct),
            await db.LoaTypes.AsNoTracking().Where(t => t.IsActive).OrderBy(t => t.Id)
                .Select(t => new LoaTypeResponse(t.Id, t.Code, t.NameEn, t.NameEs, t.RequiresAttachment))
                .ToListAsync(ct)));

    private static async Task<Ok<List<BalanceResponse>>> Balances(
        HttpContext http, PeopleHubDbContext db, AccessService access, AbsenceService absence, int? employeeId, int? year, CancellationToken ct)
    {
        var target = await TargetAsync(http, access, employeeId, ct);
        var balances = await absence.BalancesAsync(target, year ?? absence.Today.Year, ct);
        var types = await db.AbsenceTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, ct);
        return TypedResults.Ok(balances.Select(b =>
        {
            var t = types[b.AbsenceTypeId];
            return new BalanceResponse(b.AbsenceTypeId, t.Code, t.NameEn, t.NameEs, t.ColorToken, b.Entitlement, b.Taken, b.Pending, b.Available, t.AllowNegative);
        }).ToList());
    }

    private static async Task<NoContent> Adjust(BalanceAdjustBody body, HttpContext http, AccessService access, AbsenceService absence, CancellationToken ct)
    {
        if (body.EmployeeId == http.Access().EmployeeId)
        {
            throw DomainException.Forbidden("absence.self_adjust");
        }

        if (!await access.CanAccessAsync(http.Access(), Permissions.AbsenceManage, body.EmployeeId, ct))
        {
            throw DomainException.NotFound("hcm.employee_not_found");
        }

        await absence.AdjustAsync(body.EmployeeId, body.AbsenceTypeId, body.Year, body.Amount, body.Note, ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<List<AbsenceRequestResponse>>> Requests(
        HttpContext http, PeopleHubDbContext db, AccessService access, AbsenceService absence, int? employeeId, int? year, CancellationToken ct)
    {
        var target = await TargetAsync(http, access, employeeId, ct);
        var y = year ?? absence.Today.Year;
        var query = db.AbsenceRequests.AsNoTracking().Where(r => r.EmployeeId == target && r.StartDate.Year == y);
        return TypedResults.Ok(await ProjectRequestsAsync(db, query, absence.Today, target == http.Access().EmployeeId, ct));
    }

    private static async Task<Created<AbsenceRequestResponse>> Create(
        AbsenceRequestBody body, HttpContext http, PeopleHubDbContext db, AbsenceService absence, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var request = await HcmProcessEndpoints.InTransactionAsync(db, () => absence.RequestAsync(me,
            new AbsenceInput(body.AbsenceTypeId, body.StartDate, body.EndDate, body.StartHalf, body.EndHalf, body.Comment), ct), ct);
        var dto = (await ProjectRequestsAsync(db, db.AbsenceRequests.Where(r => r.Id == request.Id), absence.Today, true, ct)).Single();
        return TypedResults.Created($"/api/v1/absence/requests/{request.Id}", dto);
    }

    private static async Task<NoContent> Cancel(int id, HttpContext http, PeopleHubDbContext db, AbsenceService absence, CancellationToken ct)
    {
        await HcmProcessEndpoints.InTransactionAsync(db, async () =>
        {
            await absence.CancelAsync(http.Access().EmployeeId, id, ct);
            return true;
        }, ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<AbsencePreviewResponse>> Preview(AbsenceRequestBody body, HttpContext http, AbsenceService absence, CancellationToken ct)
    {
        var p = await absence.PreviewAsync(http.Access().EmployeeId,
            new AbsenceInput(body.AbsenceTypeId, body.StartDate, body.EndDate, body.StartHalf, body.EndHalf, body.Comment), ct);
        return TypedResults.Ok(new AbsencePreviewResponse(p.Days, p.BalanceBefore, p.BalanceAfter, p.AllowNegative,
            !p.AllowNegative && p.BalanceAfter < 0, p.Holidays));
    }

    private static async Task<Ok<List<TeamCalendarRowResponse>>> TeamCalendar(
        HttpContext http, PeopleHubDbContext db, AccessService accessService, DateOnly from, DateOnly to, int? orgId, CancellationToken ct)
    {
        if (to < from || to.DayNumber - from.DayNumber > 62)
        {
            throw new DomainException("absence.invalid_range");
        }

        var access = http.Access();
        var today = accessService.Today;
        var scope = (await accessService.EmployeeIdsInScopeAsync(access, Permissions.AbsenceViewTeam, ct))?.ToList();
        var seesTypes = access.Has(Permissions.AbsenceManage);
        EmployeeStatus[] listed = [EmployeeStatus.Active, EmployeeStatus.OnLeave];

        var people = await db.Employees.AsNoTracking()
            .Where(e => (scope == null || scope.Contains(e.Id)) && listed.Contains(e.Status) && e.HireDate <= to
                && (e.TerminationDate == null || e.TerminationDate >= from))
            .Select(e => new
            {
                e.Id,
                Name = (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName,
                Job = e.Assignments.AsQueryable().Where(EffectiveDating.ValidOn<EmployeeAssignment>(today))
                    .Select(a => new { a.SupervisoryOrgId, a.JobProfile!.Title }).FirstOrDefault(),
            })
            .ToListAsync(ct);
        if (orgId is not null)
        {
            people = people.Where(p => p.Job?.SupervisoryOrgId == orgId).ToList();
        }

        var ids = people.Select(p => p.Id).ToList();
        AbsenceRequestStatus[] shown = [AbsenceRequestStatus.Pending, AbsenceRequestStatus.Approved];
        var requests = await db.AbsenceRequests.AsNoTracking()
            .Where(r => ids.Contains(r.EmployeeId) && shown.Contains(r.Status) && r.StartDate <= to && r.EndDate >= from)
            .Select(r => new { r.EmployeeId, r.AbsenceType!.Code, r.AbsenceType.NameEn, r.AbsenceType.NameEs, r.AbsenceType.ColorToken, r.StartDate, r.EndDate, r.StartHalf, r.EndHalf, r.Status })
            .ToListAsync(ct);
        LoaStatus[] loaShown = [LoaStatus.Pending, LoaStatus.Approved, LoaStatus.Active];
        var leaves = await db.Loas.AsNoTracking()
            .Where(l => ids.Contains(l.EmployeeId) && loaShown.Contains(l.Status) && l.StartDate <= to && (l.ActualReturnDate ?? l.ExpectedEndDate) >= from)
            .Select(l => new { l.EmployeeId, l.LoaType!.Code, l.LoaType.NameEn, l.LoaType.NameEs, l.StartDate, End = l.ActualReturnDate ?? l.ExpectedEndDate, l.Status })
            .ToListAsync(ct);

        return TypedResults.Ok(people.OrderBy(p => p.Name).Select(p => new TeamCalendarRowResponse(p.Id, p.Name, p.Job?.Title,
            requests.Where(r => r.EmployeeId == p.Id)
                .Select(r => new TeamCalendarItemResponse("TimeOff", r.Code, r.NameEn, r.NameEs, r.ColorToken, r.StartDate, r.EndDate, r.StartHalf, r.EndHalf, r.Status.ToString()))
                .Concat(leaves.Where(l => l.EmployeeId == p.Id && (seesTypes || l.Status != LoaStatus.Pending))
                    .Select(l => new TeamCalendarItemResponse("Leave", seesTypes ? l.Code : null, seesTypes ? l.NameEn : null, seesTypes ? l.NameEs : null,
                        "muted", l.StartDate, l.End, false, false, l.Status.ToString())))
                .OrderBy(i => i.StartDate)
                .ToList())).ToList());
    }

    private static async Task<Ok<List<LoaResponse>>> Loas(
        HttpContext http, PeopleHubDbContext db, AccessService accessService, bool? all, LoaStatus? status, CancellationToken ct)
    {
        var access = http.Access();
        IQueryable<LeaveOfAbsence> query;
        if (all == true)
        {
            if (!access.Has(Permissions.AbsenceManage))
            {
                throw DomainException.Forbidden();
            }

            var scope = (await accessService.EmployeeIdsInScopeAsync(access, Permissions.AbsenceManage, ct))?.ToList();
            query = db.Loas.AsNoTracking().Where(l => (scope == null || scope.Contains(l.EmployeeId)) && l.EmployeeId != access.EmployeeId);
        }
        else
        {
            query = db.Loas.AsNoTracking().Where(l => l.EmployeeId == access.EmployeeId);
        }

        if (status is not null)
        {
            query = query.Where(l => l.Status == status);
        }

        return TypedResults.Ok(await ProjectLoasAsync(db, query.OrderByDescending(l => l.Id).Take(200), ct));
    }

    private static async Task<Ok<LoaResponse>> Loa(int id, HttpContext http, PeopleHubDbContext db, AccessService access, CancellationToken ct)
    {
        var owner = await db.Loas.Where(l => l.Id == id).Select(l => (int?)l.EmployeeId).SingleOrDefaultAsync(ct);
        if (owner is null || (owner != http.Access().EmployeeId && !await access.CanAccessAsync(http.Access(), Permissions.AbsenceManage, owner.Value, ct)))
        {
            throw DomainException.NotFound("absence.loa_not_found");
        }

        return TypedResults.Ok((await ProjectLoasAsync(db, db.Loas.Where(l => l.Id == id), ct)).Single());
    }

    private static async Task<Created<LoaResponse>> CreateLoa(LoaBody body, HttpContext http, PeopleHubDbContext db, AbsenceService absence, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var loa = await HcmProcessEndpoints.InTransactionAsync(db, () => absence.RequestLoaAsync(me,
            new LoaInput(body.LoaTypeId, body.StartDate, body.ExpectedEndDate, body.Reason), ct), ct);
        var dto = (await ProjectLoasAsync(db, db.Loas.Where(l => l.Id == loa.Id), ct)).Single();
        return TypedResults.Created($"/api/v1/absence/loa/{loa.Id}", dto);
    }

    private static async Task<NoContent> Return(
        int id, LoaReturnBody body, HttpContext http, PeopleHubDbContext db, AccessService access, AbsenceService absence, CancellationToken ct)
    {
        var owner = await db.Loas.Where(l => l.Id == id).Select(l => (int?)l.EmployeeId).SingleOrDefaultAsync(ct);
        if (owner is null || owner == http.Access().EmployeeId || !await access.CanAccessAsync(http.Access(), Permissions.AbsenceManage, owner.Value, ct))
        {
            throw DomainException.NotFound("absence.loa_not_found");
        }

        await absence.ReturnFromLeaveAsync(id, body.ReturnDate, ct);
        return TypedResults.NoContent();
    }

    private static async Task<Created<AttachmentResponse>> UploadAsync(
        string ownerType, int ownerId, IFormFile file, HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var open = ownerType == AttachmentOwners.Loa
            ? await db.Loas.AnyAsync(l => l.Id == ownerId && l.EmployeeId == me
                && (l.Status == LoaStatus.Pending || l.Status == LoaStatus.Approved || l.Status == LoaStatus.Active), ct)
            : await db.AbsenceRequests.AnyAsync(r => r.Id == ownerId && r.EmployeeId == me
                && (r.Status == AbsenceRequestStatus.Pending || r.Status == AbsenceRequestStatus.Approved), ct);
        if (!open)
        {
            throw DomainException.NotFound("absence.request_not_found");
        }

        if (file.Length is 0 or > MaxFileBytes)
        {
            throw new DomainException("attachment.too_large");
        }

        if (await db.Attachments.CountAsync(a => a.OwnerType == ownerType && a.OwnerId == ownerId, ct) >= MaxFilesPerOwner)
        {
            throw DomainException.Conflict("attachment.too_many");
        }

        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        var contentType = Sniff(bytes) ?? throw new DomainException("attachment.invalid_type");

        var name = Path.GetFileName(file.FileName);
        name = new string(name.Where(c => !Path.GetInvalidFileNameChars().Contains(c) && !char.IsControl(c)).ToArray());
        if (string.IsNullOrWhiteSpace(name))
        {
            name = "file";
        }

        var attachment = new Attachment
        {
            OwnerType = ownerType,
            OwnerId = ownerId,
            EmployeeId = me,
            FileName = name.Length > 150 ? name[^150..] : name,
            ContentType = contentType,
            SizeBytes = bytes.Length,
            Content = bytes,
            UploadedBy = me,
        };
        db.Attachments.Add(attachment);
        await db.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/v1/attachments/{attachment.Id}",
            new AttachmentResponse(attachment.Id, attachment.FileName, attachment.ContentType, attachment.SizeBytes, new DateTimeOffset(attachment.CreatedAt, TimeSpan.Zero)));
    }

    private static async Task<FileContentHttpResult> Download(
        int id, HttpContext http, PeopleHubDbContext db, AccessService access, TimeProvider clock, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var meta = await db.Attachments.AsNoTracking().Where(a => a.Id == id).Select(a => new { a.EmployeeId }).SingleOrDefaultAsync(ct);
        if (meta is null || (meta.EmployeeId != me && !await access.CanAccessAsync(http.Access(), Permissions.AbsenceManage, meta.EmployeeId, ct)))
        {
            throw DomainException.NotFound("attachment.not_found");
        }

        if (meta.EmployeeId != me)
        {
            db.AccessLogs.Add(new AccessLog { ActorId = me, TargetEmployeeId = meta.EmployeeId, Resource = $"attachment:{id}", At = clock.GetUtcNow().UtcDateTime });
            await db.SaveChangesAsync(ct);
        }

        var file = await db.Attachments.AsNoTracking().Where(a => a.Id == id)
            .Select(a => new { a.Content, a.ContentType, a.FileName }).SingleAsync(ct);
        http.Response.Headers.CacheControl = "no-store";
        return TypedResults.File(file.Content, file.ContentType, file.FileName);
    }

    private static async Task<NoContent> DeleteAttachment(int id, HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var attachment = await db.Attachments.SingleOrDefaultAsync(a => a.Id == id && a.UploadedBy == me, ct)
            ?? throw DomainException.NotFound("attachment.not_found");
        var pending = attachment.OwnerType == AttachmentOwners.Loa
            ? await db.Loas.AnyAsync(l => l.Id == attachment.OwnerId && l.Status == LoaStatus.Pending, ct)
            : await db.AbsenceRequests.AnyAsync(r => r.Id == attachment.OwnerId && r.Status == AbsenceRequestStatus.Pending, ct);
        if (!pending)
        {
            throw DomainException.Conflict("attachment.locked");
        }

        db.Attachments.Remove(attachment);
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    /// <summary>Content type from the file's first bytes (the client's claim is not trusted).</summary>
    private static string? Sniff(byte[] b) => b switch
    {
        [0x25, 0x50, 0x44, 0x46, ..] => "application/pdf",
        [0x89, 0x50, 0x4E, 0x47, ..] => "image/png",
        [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
        _ => null,
    };

    /// <summary>Own data, or HR with absence.manage in scope (out of scope looks like not found).</summary>
    private static async Task<int> TargetAsync(HttpContext http, AccessService access, int? employeeId, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        if (employeeId is null || employeeId == me)
        {
            return me;
        }

        return await access.CanAccessAsync(http.Access(), Permissions.AbsenceManage, employeeId.Value, ct)
            ? employeeId.Value
            : throw DomainException.NotFound("hcm.employee_not_found");
    }

    private static async Task<List<AbsenceRequestResponse>> ProjectRequestsAsync(
        PeopleHubDbContext db, IQueryable<AbsenceRequest> query, DateOnly today, bool own, CancellationToken ct)
    {
        var rows = await query.OrderByDescending(r => r.StartDate)
            .Select(r => new { r, r.AbsenceType!.Code, r.AbsenceType.NameEn, r.AbsenceType.NameEs, r.AbsenceType.ColorToken })
            .ToListAsync(ct);
        var files = await FilesAsync(db, AttachmentOwners.AbsenceRequest, rows.Select(x => x.r.Id).ToList(), ct);
        return rows.Select(x => new AbsenceRequestResponse(x.r.Id, x.r.EmployeeId, x.r.AbsenceTypeId, x.Code, x.NameEn, x.NameEs, x.ColorToken,
            x.r.StartDate, x.r.EndDate, x.r.StartHalf, x.r.EndHalf, x.r.Days, x.r.Comment, x.r.Status, x.r.BpInstanceId,
            own && (x.r.Status == AbsenceRequestStatus.Pending || (x.r.Status == AbsenceRequestStatus.Approved && x.r.StartDate > today)),
            files.GetValueOrDefault(x.r.Id) ?? [])).ToList();
    }

    private static async Task<List<LoaResponse>> ProjectLoasAsync(PeopleHubDbContext db, IQueryable<LeaveOfAbsence> query, CancellationToken ct)
    {
        var rows = await query
            .Select(l => new
            {
                l,
                Name = db.Employees.Where(e => e.Id == l.EmployeeId).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).First(),
                l.LoaType!.Code,
                l.LoaType.NameEn,
                l.LoaType.NameEs,
                l.LoaType.RequiresAttachment,
            })
            .ToListAsync(ct);
        var files = await FilesAsync(db, AttachmentOwners.Loa, rows.Select(x => x.l.Id).ToList(), ct);
        return rows.Select(x => new LoaResponse(x.l.Id, x.l.EmployeeId, x.Name, x.l.LoaTypeId, x.Code, x.NameEn, x.NameEs,
            x.l.StartDate, x.l.ExpectedEndDate, x.l.ActualReturnDate, x.l.Reason, x.l.Status, x.l.BpInstanceId, x.RequiresAttachment,
            files.GetValueOrDefault(x.l.Id) ?? [])).ToList();
    }

    private static async Task<Dictionary<int, List<AttachmentResponse>>> FilesAsync(
        PeopleHubDbContext db, string ownerType, List<int> ownerIds, CancellationToken ct) =>
        (await db.Attachments.AsNoTracking()
            .Where(a => a.OwnerType == ownerType && ownerIds.Contains(a.OwnerId))
            .Select(a => new { a.OwnerId, a.Id, a.FileName, a.ContentType, a.SizeBytes, a.CreatedAt })
            .ToListAsync(ct))
        .GroupBy(a => a.OwnerId)
        .ToDictionary(g => g.Key, g => g.Select(a => new AttachmentResponse(a.Id, a.FileName, a.ContentType, a.SizeBytes, new DateTimeOffset(a.CreatedAt, TimeSpan.Zero))).ToList());
}
