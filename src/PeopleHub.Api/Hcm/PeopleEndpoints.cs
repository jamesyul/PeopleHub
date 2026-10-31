using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Security;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Security;
using PeopleHub.Data;

namespace PeopleHub.Api.Hcm;

public static class PeopleEndpoints
{
    private static readonly EmployeeStatus[] Listed = [EmployeeStatus.Active, EmployeeStatus.OnLeave];

    public static void MapPeopleEndpoints(this WebApplication app)
    {
        var people = app.MapGroup("/api/v1/employees").WithTags("People");
        people.MapGet("/", Directory).RequirePermission(Permissions.DirectoryView)
            .WithName("ListEmployees").WithSummary("Company directory (active and on leave), searchable and filterable");
        people.MapGet("/{id:int}", Detail).RequirePermission(Permissions.DirectoryView)
            .WithName("GetEmployee").WithSummary("Profile as of a date (asOf, default today); job and private parts by scope");
        people.MapGet("/{id:int}/assignments", History).RequirePermission(Permissions.EmployeeView)
            .WithName("ListEmployeeAssignments").WithSummary("Effective-dated job history including future rows");
        people.MapGet("/{id:int}/reports", Reports).RequirePermission(Permissions.DirectoryView)
            .WithName("ListDirectReports").WithSummary("Current direct reports; indirect=true adds everyone below them");
        people.MapGet("/{id:int}/dependents", Dependents).RequirePermission(Permissions.EmployeeViewPrivate)
            .WithName("ListDependents").WithSummary("Dependents (own, or HR in scope)");

        var me = app.MapGroup("/api/v1/me").WithTags("Me");
        me.MapPost("/dependents", AddDependent).RequirePermission(Permissions.ProfileSelf).WithName("AddMyDependent").WithSummary("Add a dependent");
        me.MapPut("/dependents/{id:int}", UpdateDependent).RequirePermission(Permissions.ProfileSelf).WithName("UpdateMyDependent").WithSummary("Edit a dependent");
        me.MapDelete("/dependents/{id:int}", DeleteDependent).RequirePermission(Permissions.ProfileSelf).WithName("DeleteMyDependent").WithSummary("Remove a dependent");
        me.MapPut("/contact", UpdateContact).RequirePermission(Permissions.ProfileSelf).WithName("UpdateMyContact").WithSummary("Edit preferred name and personal phone");

        app.MapGet("/api/v1/orgs", Orgs).WithTags("Organization").RequirePermission(Permissions.OrgView)
            .WithName("ListOrgs").WithSummary("Organization tree (flat, with parent ids), member counts and leads");
        app.MapGet("/api/v1/lookups", Lookups).WithTags("Organization").RequirePermission(Permissions.DirectoryView)
            .WithName("GetLookups").WithSummary("Orgs, positions, job profiles, cost centers and locations for forms");
    }

    private static DateOnly Today(AccessService a) => a.Today;

    private static IQueryable<EmployeeCardResponse> Cards(PeopleHubDbContext db, IQueryable<Employee> employees, DateOnly asOf) =>
        employees.Select(e => new
        {
            e,
            a = e.Assignments.AsQueryable().Where(EffectiveDating.ValidOn<EmployeeAssignment>(asOf)).FirstOrDefault(),
        })
        .Select(x => new EmployeeCardResponse(
            x.e.Id,
            (x.e.PreferredName ?? x.e.LegalFirstName) + " " + x.e.LegalLastName,
            x.a != null ? x.a.JobProfile!.Title : null,
            x.a != null ? x.a.SupervisoryOrgId : null,
            x.a != null ? x.a.SupervisoryOrg!.Name : null,
            x.a != null ? x.a.Location!.Name : null,
            x.e.WorkEmail,
            x.a != null ? x.a.ManagerId : null,
            x.a != null && x.a.Manager != null ? (x.a.Manager.PreferredName ?? x.a.Manager.LegalFirstName) + " " + x.a.Manager.LegalLastName : null,
            x.e.Status));

    private static async Task<Ok<PageResponse<EmployeeCardResponse>>> Directory(
        PeopleHubDbContext db, AccessService access, string? q, int? orgId, int? locationId, int? page, int? pageSize, CancellationToken ct)
    {
        var today = Today(access);
        var query = db.Employees.AsNoTracking()
            .Where(e => Listed.Contains(e.Status) && e.HireDate <= today && (e.TerminationDate == null || e.TerminationDate >= today));
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(e => (e.PreferredName ?? e.LegalFirstName).Contains(term) || e.LegalLastName.Contains(term)
                || e.WorkEmail.Contains(term)
                || e.Assignments.AsQueryable().Where(EffectiveDating.ValidOn<EmployeeAssignment>(today)).Any(a => a.JobProfile!.Title.Contains(term)));
        }

        if (orgId is not null)
        {
            query = query.Where(e => e.Assignments.AsQueryable().Where(EffectiveDating.ValidOn<EmployeeAssignment>(today)).Any(a => a.SupervisoryOrgId == orgId));
        }

        if (locationId is not null)
        {
            query = query.Where(e => e.Assignments.AsQueryable().Where(EffectiveDating.ValidOn<EmployeeAssignment>(today)).Any(a => a.LocationId == locationId));
        }

        var size = Math.Clamp(pageSize ?? 25, 1, 100);
        var skip = (Math.Max(page ?? 1, 1) - 1) * size;
        var total = await query.CountAsync(ct);
        var items = await Cards(db, query.OrderBy(e => e.LegalLastName).ThenBy(e => e.Id).Skip(skip).Take(size), today).ToListAsync(ct);
        return TypedResults.Ok(new PageResponse<EmployeeCardResponse>(items, total));
    }

    private static async Task<Results<Ok<EmployeeDetailResponse>, NotFound>> Detail(
        int id, DateOnly? asOf, HttpContext http, PeopleHubDbContext db, AccessService accessService, CancellationToken ct)
    {
        var access = http.Access();
        var viewJob = await accessService.CanAccessAsync(access, Permissions.EmployeeView, id, ct);

        // Other dates (future changes, history) only for people who may see the job.
        var date = viewJob ? asOf ?? Today(accessService) : Today(accessService);
        var employee = await db.Employees.AsNoTracking().SingleOrDefaultAsync(e => e.Id == id, ct);
        var gone = !Listed.Contains(employee?.Status ?? EmployeeStatus.Rejected) || employee!.TerminationDate < Today(accessService);
        if (employee is null || (gone && !viewJob))
        {
            return TypedResults.NotFound();
        }

        var viewPrivate = await accessService.CanAccessAsync(access, Permissions.EmployeeViewPrivate, id, ct);
        var card = await Cards(db, db.Employees.Where(e => e.Id == id), date).SingleAsync(ct);

        EmployeeJobResponse? job = null;
        if (viewJob)
        {
            job = await db.Assignments.AsNoTracking().AsOf(date).Where(a => a.EmployeeId == id)
                .Select(a => new EmployeeJobResponse(employee.EmployeeNumber, employee.HireDate, employee.TerminationDate, a.PositionId,
                    a.Position!.Code, a.CostCenter!.Name, a.WorkerType, a.Fte, a.EffectiveFrom, a.ReasonCode))
                .FirstOrDefaultAsync(ct);
        }

        var priv = viewPrivate
            ? new EmployeePrivateResponse(employee.LegalFirstName, employee.LegalLastName, employee.PreferredName, employee.BirthDate, employee.PersonalPhone)
            : null;
        var self = id == access.EmployeeId;
        var can = new EmployeeCapabilities(viewJob, viewPrivate, self,
            !self && await accessService.CanAccessAsync(access, Permissions.HcmChangeJob, id, ct),
            !self && await accessService.CanAccessAsync(access, Permissions.HcmTerminate, id, ct));

        return TypedResults.Ok(new EmployeeDetailResponse(card, date, job, priv, can));
    }

    private static async Task<Ok<List<AssignmentHistoryResponse>>> History(
        int id, HttpContext http, PeopleHubDbContext db, AccessService access, CancellationToken ct)
    {
        await EnsureAsync(http, access, Permissions.EmployeeView, id, ct);
        var today = access.Today;
        var rows = await db.Assignments.AsNoTracking().Where(a => a.EmployeeId == id).OrderByDescending(a => a.EffectiveFrom)
            .Select(a => new AssignmentHistoryResponse(a.Id, a.EffectiveFrom, a.EffectiveTo, a.ReasonCode, a.JobProfile!.Title, a.SupervisoryOrg!.Name,
                a.Manager != null ? (a.Manager.PreferredName ?? a.Manager.LegalFirstName) + " " + a.Manager.LegalLastName : null,
                a.Location!.Name, a.CostCenter!.Name, a.Fte,
                a.EffectiveFrom <= today && (a.EffectiveTo == null || a.EffectiveTo >= today),
                a.EffectiveFrom > today))
            .ToListAsync(ct);
        return TypedResults.Ok(rows);
    }

    private static async Task<Ok<List<EmployeeCardResponse>>> Reports(
        int id, bool? indirect, PeopleHubDbContext db, AccessService access, CancellationToken ct)
    {
        var today = access.Today;
        var links = await db.Assignments.AsNoTracking().AsOf(today).Where(a => a.ManagerId != null)
            .Select(a => new { a.EmployeeId, ManagerId = a.ManagerId!.Value }).ToListAsync(ct);

        // Direct reports, plus (indirect=true) everyone below them.
        var ids = new HashSet<int>();
        var frontier = new Queue<int>([id]);
        while (frontier.TryDequeue(out var manager))
        {
            foreach (var link in links.Where(l => l.ManagerId == manager && l.EmployeeId != id && ids.Add(l.EmployeeId)))
            {
                if (indirect == true)
                {
                    frontier.Enqueue(link.EmployeeId);
                }
            }
        }

        var query = db.Employees.AsNoTracking()
            .Where(e => ids.Contains(e.Id) && Listed.Contains(e.Status) && (e.TerminationDate == null || e.TerminationDate >= today))
            .OrderBy(e => e.LegalLastName);
        return TypedResults.Ok(await Cards(db, query, today).ToListAsync(ct));
    }

    private static async Task<Ok<List<DependentResponse>>> Dependents(int id, HttpContext http, PeopleHubDbContext db, AccessService access, CancellationToken ct)
    {
        await EnsureAsync(http, access, Permissions.EmployeeViewPrivate, id, ct);
        return TypedResults.Ok(await db.Dependents.AsNoTracking().Where(d => d.EmployeeId == id).OrderBy(d => d.BirthDate)
            .Select(d => new DependentResponse(d.Id, d.FirstName, d.LastName, d.Relationship, d.BirthDate, d.IsBeneficiary))
            .ToListAsync(ct));
    }

    private static async Task<Created<DependentResponse>> AddDependent(DependentRequest r, HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var d = new Dependent
        {
            EmployeeId = http.Access().EmployeeId,
            FirstName = r.FirstName,
            LastName = r.LastName,
            Relationship = r.Relationship,
            BirthDate = r.BirthDate,
            IsBeneficiary = r.IsBeneficiary,
        };
        db.Dependents.Add(d);
        await db.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/v1/me/dependents/{d.Id}", new DependentResponse(d.Id, d.FirstName, d.LastName, d.Relationship, d.BirthDate, d.IsBeneficiary));
    }

    private static async Task<Results<Ok<DependentResponse>, NotFound>> UpdateDependent(
        int id, DependentRequest r, HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var d = await db.Dependents.SingleOrDefaultAsync(x => x.Id == id && x.EmployeeId == http.Access().EmployeeId, ct);
        if (d is null)
        {
            return TypedResults.NotFound();
        }

        (d.FirstName, d.LastName, d.Relationship, d.BirthDate, d.IsBeneficiary) = (r.FirstName, r.LastName, r.Relationship, r.BirthDate, r.IsBeneficiary);
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(new DependentResponse(d.Id, d.FirstName, d.LastName, d.Relationship, d.BirthDate, d.IsBeneficiary));
    }

    private static async Task<Results<NoContent, NotFound>> DeleteDependent(int id, HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var d = await db.Dependents.SingleOrDefaultAsync(x => x.Id == id && x.EmployeeId == http.Access().EmployeeId, ct);
        if (d is null)
        {
            return TypedResults.NotFound();
        }

        db.Dependents.Remove(d);
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<NoContent> UpdateContact(ContactRequest r, HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var e = await db.Employees.SingleAsync(x => x.Id == http.Access().EmployeeId, ct);
        e.PreferredName = string.IsNullOrWhiteSpace(r.PreferredName) ? null : r.PreferredName.Trim();
        e.PersonalPhone = string.IsNullOrWhiteSpace(r.PersonalPhone) ? null : r.PersonalPhone.Trim();
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<List<OrgResponse>>> Orgs(PeopleHubDbContext db, AccessService access, CancellationToken ct)
    {
        var today = access.Today;
        var current = db.Assignments.AsNoTracking().AsOf(today).Where(a => Listed.Contains(a.Employee!.Status));
        var orgs = await db.Orgs.AsNoTracking().Where(o => o.IsActive).OrderBy(o => o.Code)
            .Select(o => new
            {
                o.Id,
                o.Code,
                o.Name,
                o.ParentOrgId,
                Members = current.Count(a => a.SupervisoryOrgId == o.Id),
                // Lead = the person in the org whose manager sits outside it.
                Lead = current.Where(a => a.SupervisoryOrgId == o.Id && (a.ManagerId == null || !current.Any(m => m.EmployeeId == a.ManagerId && m.SupervisoryOrgId == o.Id)))
                    .Select(a => new { a.EmployeeId, Name = (a.Employee!.PreferredName ?? a.Employee.LegalFirstName) + " " + a.Employee.LegalLastName })
                    .FirstOrDefault(),
            })
            .ToListAsync(ct);
        return TypedResults.Ok(orgs.Select(o => new OrgResponse(o.Id, o.Code, o.Name, o.ParentOrgId, o.Members, o.Lead?.EmployeeId, o.Lead?.Name)).ToList());
    }

    private static async Task<Ok<LookupsResponse>> Lookups(PeopleHubDbContext db, CancellationToken ct) =>
        TypedResults.Ok(new LookupsResponse(
            await db.Orgs.AsNoTracking().Where(o => o.IsActive).OrderBy(o => o.Name).Select(o => new LookupItem(o.Id, o.Code, o.Name)).ToListAsync(ct),
            await db.Positions.AsNoTracking().Where(p => p.Status != PositionStatus.Closed).OrderBy(p => p.Code)
                .Select(p => new PositionLookup(p.Id, p.Code, p.Title, p.SupervisoryOrgId, p.Status)).ToListAsync(ct),
            await db.JobProfiles.AsNoTracking().Where(j => j.IsActive).OrderBy(j => j.Title).Select(j => new LookupItem(j.Id, j.Code, j.Title)).ToListAsync(ct),
            await db.CostCenters.AsNoTracking().Where(c => c.IsActive).OrderBy(c => c.Code).Select(c => new LookupItem(c.Id, c.Code, c.Name)).ToListAsync(ct),
            await db.Locations.AsNoTracking().OrderBy(l => l.Name).Select(l => new LookupItem(l.Id, l.Code, l.Name)).ToListAsync(ct)));

    // Out of scope looks like "not found" so the API does not reveal who exists.
    private static async Task EnsureAsync(HttpContext http, AccessService access, string permission, int employeeId, CancellationToken ct)
    {
        if (!await access.CanAccessAsync(http.Access(), permission, employeeId, ct))
        {
            throw DomainException.NotFound("hcm.employee_not_found");
        }
    }
}
