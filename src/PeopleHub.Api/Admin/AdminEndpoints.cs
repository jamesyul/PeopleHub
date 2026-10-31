using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using PeopleHub.Api.Hcm;
using PeopleHub.Api.Security;
using PeopleHub.Core.Admin;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Security;
using PeopleHub.Data;
using PeopleHub.Data.Seed;

namespace PeopleHub.Api.Admin;

/// <summary>A role with its permission bundle (matrix view).</summary>
public sealed record RoleResponse(string Key, string NameEn, string NameEs, IReadOnlyList<RolePermissionResponse> Permissions);

/// <summary>A permission of a role with its scope.</summary>
public sealed record RolePermissionResponse(string Key, string Module, string Description, ScopeKind Scope);

/// <summary>A role a person holds: explicit grant (with id) or implicit/derived (id null).</summary>
public sealed record UserRoleResponse(int? Id, string RoleKey, string Source, int? ScopeOrgId, string? ScopeOrgName, bool IncludeSubOrgs, DateOnly? EffectiveFrom, DateOnly? EffectiveTo);

/// <summary>Grant a role. Scope org only applies to Hr (null = global).</summary>
public sealed record GrantRoleRequest
{
    public required int EmployeeId { get; init; }
    [Required, RegularExpression("^(Manager|Hr|AdminHris)$")] public required string RoleKey { get; init; }
    public int? ScopeOrgId { get; init; }
    public bool IncludeSubOrgs { get; init; } = true;
    public DateOnly? EffectiveFrom { get; init; }
}

/// <summary>Absence type as configured by Admin HRIS.</summary>
public sealed record AbsenceTypeDto
{
    public int Id { get; init; }
    [Required, MaxLength(20)] public required string Code { get; init; }
    [Required, MaxLength(100)] public required string NameEn { get; init; }
    [Required, MaxLength(100)] public required string NameEs { get; init; }
    public AbsenceUnit Unit { get; init; }
    [Range(0, 365)] public decimal AnnualEntitlement { get; init; }
    public bool AllowNegative { get; init; }
    public bool RequiresApproval { get; init; } = true;
    public bool RequiresAttachment { get; init; }
    public bool CountsWorkingDaysOnly { get; init; } = true;
    [Required, MaxLength(20)] public required string ColorToken { get; init; }
    public bool IsActive { get; init; } = true;
}

/// <summary>Leave of Absence type.</summary>
public sealed record LoaTypeDto
{
    public int Id { get; init; }
    [Required, MaxLength(20)] public required string Code { get; init; }
    [Required, MaxLength(100)] public required string NameEn { get; init; }
    [Required, MaxLength(100)] public required string NameEs { get; init; }
    public bool RequiresAttachment { get; init; }
    public bool IsActive { get; init; } = true;
}

/// <summary>A holiday calendar with its days and the locations using it.</summary>
public sealed record HolidayCalendarResponse(int Id, string Code, string Name, string Country, IReadOnlyList<HolidayDto> Holidays, IReadOnlyList<string> Locations);

/// <summary>One holiday.</summary>
public sealed record HolidayDto
{
    public required DateOnly Date { get; init; }
    [Required, MaxLength(100)] public required string NameEn { get; init; }
    [Required, MaxLength(100)] public required string NameEs { get; init; }
    public bool IsHalfDay { get; init; }
}

/// <summary>Create a calendar.</summary>
public sealed record CreateCalendarRequest
{
    [Required, MaxLength(20)] public required string Code { get; init; }
    [Required, MaxLength(100)] public required string Name { get; init; }
    [Required, StringLength(2, MinimumLength = 2)] public required string Country { get; init; }
}

/// <summary>Assign a calendar to a location.</summary>
public sealed record LocationCalendarRequest
{
    public required int CalendarId { get; init; }
}

/// <summary>One audit row.</summary>
public sealed record AuditEntryResponse(long Id, string Entity, string EntityId, string Action, string ChangesJson, int? ActorId, string? ActorName, DateTimeOffset At);

/// <summary>A login account (test accounts in the MVP).</summary>
public sealed record UserAccountResponse(int Id, int EmployeeId, string Username, string DisplayName, bool IsActive, bool IsLocked, int FailedCount);

public static class AdminEndpoints
{
    public static void MapAdminEndpoints(this WebApplication app)
    {
        var admin = app.MapGroup("/api/v1/admin").WithTags("Admin");

        admin.MapGet("/roles", Roles_).RequirePermission(Permissions.SecurityManage).WithName("ListRoles").WithSummary("Roles and their permission bundles (read-only)");
        admin.MapGet("/user-roles", UserRoles).RequirePermission(Permissions.SecurityManage).WithName("ListUserRoles").WithSummary("Roles a person holds, explicit and derived");
        admin.MapPost("/user-roles", Grant).RequirePermission(Permissions.SecurityManage).WithName("GrantRole").WithSummary("Grant a role (Admin HRIS cannot grant to themselves)");
        admin.MapDelete("/user-roles/{id:int}", Revoke).RequirePermission(Permissions.SecurityManage).WithName("RevokeRole").WithSummary("End-date a role grant (never deleted)");

        admin.MapGet("/absence-types", (PeopleHubDbContext db, CancellationToken ct) => List<AbsenceType, AbsenceTypeDto>(db, ToDto, ct))
            .RequirePermission(Permissions.ConfigView).WithName("ListAbsenceTypes").WithSummary("Absence types");
        admin.MapPost("/absence-types", SaveAbsenceType).RequirePermission(Permissions.ConfigManage).WithName("CreateAbsenceType").WithSummary("Create an absence type");
        admin.MapPut("/absence-types/{id:int}", (int id, AbsenceTypeDto r, PeopleHubDbContext db, CancellationToken ct) => SaveAbsenceType(r with { Id = id }, db, ct))
            .RequirePermission(Permissions.ConfigManage).WithName("UpdateAbsenceType").WithSummary("Edit an absence type");

        admin.MapGet("/loa-types", (PeopleHubDbContext db, CancellationToken ct) => List<LoaType, LoaTypeDto>(db, ToDto, ct))
            .RequirePermission(Permissions.ConfigView).WithName("ListLoaTypes").WithSummary("Leave of Absence types");
        admin.MapPost("/loa-types", SaveLoaType).RequirePermission(Permissions.ConfigManage).WithName("CreateLoaType").WithSummary("Create a LoA type");
        admin.MapPut("/loa-types/{id:int}", (int id, LoaTypeDto r, PeopleHubDbContext db, CancellationToken ct) => SaveLoaType(r with { Id = id }, db, ct))
            .RequirePermission(Permissions.ConfigManage).WithName("UpdateLoaType").WithSummary("Edit a LoA type");

        admin.MapGet("/holiday-calendars", Calendars).RequirePermission(Permissions.ConfigView).WithName("ListHolidayCalendars").WithSummary("Calendars with holidays and locations");
        admin.MapPost("/holiday-calendars", CreateCalendar).RequirePermission(Permissions.ConfigManage).WithName("CreateHolidayCalendar").WithSummary("Create a calendar");
        admin.MapPut("/holiday-calendars/{id:int}/holidays", ReplaceHolidays).RequirePermission(Permissions.ConfigManage)
            .WithName("ReplaceHolidays").WithSummary("Replace the holidays of a calendar");
        admin.MapPut("/locations/{id:int}/calendar", SetLocationCalendar).RequirePermission(Permissions.ConfigManage)
            .WithName("SetLocationCalendar").WithSummary("Assign a calendar to a location");

        admin.MapGet("/audit", Audit).RequirePermission(Permissions.AuditView).WithName("ListAudit").WithSummary("Audit log, newest first");

        admin.MapGet("/users", Users).RequirePermission(Permissions.UsersManage).WithName("ListUsers").WithSummary("Login accounts");
        admin.MapPost("/users/{id:int}/reset-password", ResetPassword).RequirePermission(Permissions.UsersManage)
            .WithName("ResetPassword").WithSummary("Reset to the shared development password");
        admin.MapPost("/users/{id:int}/unlock", Unlock).RequirePermission(Permissions.UsersManage).WithName("UnlockUser").WithSummary("Clear a lockout");
    }

    private static async Task<Ok<List<RoleResponse>>> Roles_(PeopleHubDbContext db, CancellationToken ct)
    {
        var rows = await db.RolePermissions.AsNoTracking()
            .Select(rp => new { rp.Role!.Key, rp.Role.NameEn, rp.Role.NameEs, P = rp.Permission!.Key, rp.Permission.Module, rp.Permission.Description, rp.ScopeKind })
            .ToListAsync(ct);
        var order = RoleDefaults.RoleNames.Select(r => r.Key).ToList();
        return TypedResults.Ok(rows.GroupBy(r => (r.Key, r.NameEn, r.NameEs)).OrderBy(g => order.IndexOf(g.Key.Key))
            .Select(g => new RoleResponse(g.Key.Key, g.Key.NameEn, g.Key.NameEs,
                g.OrderBy(r => r.P).Select(r => new RolePermissionResponse(r.P, r.Module, r.Description, r.ScopeKind)).ToList()))
            .ToList());
    }

    private static async Task<Ok<List<UserRoleResponse>>> UserRoles(int employeeId, PeopleHubDbContext db, AccessService access, CancellationToken ct)
    {
        var today = access.Today;
        var context = await access.GetAsync(employeeId, ct);
        var explicitRows = await db.UserRoles.AsNoTracking().Where(r => r.EmployeeId == employeeId && (r.EffectiveTo == null || r.EffectiveTo >= today))
            .OrderBy(r => r.EffectiveFrom)
            .Select(r => new UserRoleResponse(r.Id, r.Role!.Key, "Explicit", r.ScopeOrgId,
                db.Orgs.Where(o => o.Id == r.ScopeOrgId).Select(o => o.Name).FirstOrDefault(), r.IncludeSubOrgs, r.EffectiveFrom, r.EffectiveTo))
            .ToListAsync(ct);

        var result = new List<UserRoleResponse>();
        if (context.Roles.Contains(Roles.Employee))
        {
            result.Add(new UserRoleResponse(null, Roles.Employee, "Implicit", null, null, false, null, null));
        }

        if (context.Roles.Contains(Roles.Manager) && !explicitRows.Any(r => r.RoleKey == Roles.Manager))
        {
            result.Add(new UserRoleResponse(null, Roles.Manager, "Derived", null, null, false, null, null));
        }

        result.AddRange(explicitRows);
        return TypedResults.Ok(result);
    }

    private static async Task<Created<UserRoleResponse>> Grant(
        GrantRoleRequest r, HttpContext http, PeopleHubDbContext db, AccessService access, IMemoryCache cache, CancellationToken ct)
    {
        if (r.EmployeeId == http.Access().EmployeeId)
        {
            throw DomainException.Forbidden("admin.self_grant");
        }

        if (!await db.Employees.AnyAsync(e => e.Id == r.EmployeeId && (e.Status == EmployeeStatus.Active || e.Status == EmployeeStatus.OnLeave), ct))
        {
            throw DomainException.NotFound("hcm.employee_not_found");
        }

        var role = await db.Roles.SingleAsync(x => x.Key == r.RoleKey, ct);
        var row = new UserRole
        {
            EmployeeId = r.EmployeeId,
            RoleId = role.Id,
            ScopeOrgId = r.RoleKey == Roles.Hr ? r.ScopeOrgId : null,
            IncludeSubOrgs = r.IncludeSubOrgs,
            EffectiveFrom = r.EffectiveFrom ?? access.Today,
            ReasonCode = "AdminGrant",
        };
        db.UserRoles.Add(row);
        await db.SaveChangesAsync(ct);
        AccessService.Invalidate(cache, r.EmployeeId);

        var orgName = row.ScopeOrgId is null ? null : await db.Orgs.Where(o => o.Id == row.ScopeOrgId).Select(o => o.Name).SingleAsync(ct);
        return TypedResults.Created($"/api/v1/admin/user-roles/{row.Id}",
            new UserRoleResponse(row.Id, role.Key, "Explicit", row.ScopeOrgId, orgName, row.IncludeSubOrgs, row.EffectiveFrom, null));
    }

    private static async Task<Results<NoContent, NotFound>> Revoke(
        int id, HttpContext http, PeopleHubDbContext db, AccessService access, IMemoryCache cache, CancellationToken ct)
    {
        var row = await db.UserRoles.SingleOrDefaultAsync(r => r.Id == id, ct);
        if (row is null)
        {
            return TypedResults.NotFound();
        }

        if (row.EmployeeId == http.Access().EmployeeId)
        {
            throw DomainException.Forbidden("admin.self_grant");
        }

        // End yesterday so the role stops today; a grant that has not started yet never becomes valid.
        row.EffectiveTo = access.Today.AddDays(-1);
        await db.SaveChangesAsync(ct);
        AccessService.Invalidate(cache, row.EmployeeId);
        return TypedResults.NoContent();
    }

    private static AbsenceTypeDto ToDto(AbsenceType t) => new()
    {
        Id = t.Id, Code = t.Code, NameEn = t.NameEn, NameEs = t.NameEs, Unit = t.Unit, AnnualEntitlement = t.AnnualEntitlement,
        AllowNegative = t.AllowNegative, RequiresApproval = t.RequiresApproval, RequiresAttachment = t.RequiresAttachment,
        CountsWorkingDaysOnly = t.CountsWorkingDaysOnly, ColorToken = t.ColorToken, IsActive = t.IsActive,
    };

    private static LoaTypeDto ToDto(LoaType t) => new()
    {
        Id = t.Id, Code = t.Code, NameEn = t.NameEn, NameEs = t.NameEs, RequiresAttachment = t.RequiresAttachment, IsActive = t.IsActive,
    };

    private static async Task<Ok<List<TDto>>> List<TEntity, TDto>(PeopleHubDbContext db, Func<TEntity, TDto> map, CancellationToken ct)
        where TEntity : BaseEntity =>
        TypedResults.Ok((await db.Set<TEntity>().AsNoTracking().OrderBy(x => x.Id).ToListAsync(ct)).Select(map).ToList());

    private static async Task<Ok<AbsenceTypeDto>> SaveAbsenceType(AbsenceTypeDto r, PeopleHubDbContext db, CancellationToken ct)
    {
        var t = r.Id == 0 ? db.AbsenceTypes.Add(new AbsenceType { Code = r.Code, NameEn = r.NameEn, NameEs = r.NameEs, ColorToken = r.ColorToken }).Entity
            : await db.AbsenceTypes.SingleOrDefaultAsync(x => x.Id == r.Id, ct) ?? throw DomainException.NotFound("admin.not_found");
        await EnsureUniqueCodeAsync(db.AbsenceTypes.Where(x => x.Code == r.Code && x.Id != r.Id), ct);
        (t.Code, t.NameEn, t.NameEs, t.Unit, t.AnnualEntitlement, t.AllowNegative, t.RequiresApproval, t.RequiresAttachment, t.CountsWorkingDaysOnly, t.ColorToken, t.IsActive) =
            (r.Code, r.NameEn, r.NameEs, r.Unit, r.AnnualEntitlement, r.AllowNegative, r.RequiresApproval, r.RequiresAttachment, r.CountsWorkingDaysOnly, r.ColorToken, r.IsActive);
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(ToDto(t));
    }

    private static async Task<Ok<LoaTypeDto>> SaveLoaType(LoaTypeDto r, PeopleHubDbContext db, CancellationToken ct)
    {
        var t = r.Id == 0 ? db.LoaTypes.Add(new LoaType { Code = r.Code, NameEn = r.NameEn, NameEs = r.NameEs }).Entity
            : await db.LoaTypes.SingleOrDefaultAsync(x => x.Id == r.Id, ct) ?? throw DomainException.NotFound("admin.not_found");
        await EnsureUniqueCodeAsync(db.LoaTypes.Where(x => x.Code == r.Code && x.Id != r.Id), ct);
        (t.Code, t.NameEn, t.NameEs, t.RequiresAttachment, t.IsActive) = (r.Code, r.NameEn, r.NameEs, r.RequiresAttachment, r.IsActive);
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(ToDto(t));
    }

    private static async Task EnsureUniqueCodeAsync<T>(IQueryable<T> sameCode, CancellationToken ct)
    {
        if (await sameCode.AnyAsync(ct))
        {
            throw DomainException.Conflict("admin.code_exists");
        }
    }

    private static async Task<Ok<List<HolidayCalendarResponse>>> Calendars(PeopleHubDbContext db, CancellationToken ct)
    {
        var calendars = await db.HolidayCalendars.AsNoTracking().Include(c => c.Holidays).OrderBy(c => c.Code).ToListAsync(ct);
        var locations = await db.Locations.AsNoTracking().Select(l => new { l.Name, l.HolidayCalendarId }).ToListAsync(ct);
        return TypedResults.Ok(calendars.Select(c => new HolidayCalendarResponse(c.Id, c.Code, c.Name, c.Country,
            c.Holidays.OrderBy(h => h.Date).Select(h => new HolidayDto { Date = h.Date, NameEn = h.NameEn, NameEs = h.NameEs, IsHalfDay = h.IsHalfDay }).ToList(),
            locations.Where(l => l.HolidayCalendarId == c.Id).Select(l => l.Name).ToList())).ToList());
    }

    private static async Task<Created<HolidayCalendarResponse>> CreateCalendar(CreateCalendarRequest r, PeopleHubDbContext db, CancellationToken ct)
    {
        await EnsureUniqueCodeAsync(db.HolidayCalendars.Where(c => c.Code == r.Code), ct);
        var c = new HolidayCalendar { Code = r.Code, Name = r.Name, Country = r.Country.ToUpperInvariant() };
        db.HolidayCalendars.Add(c);
        await db.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/v1/admin/holiday-calendars/{c.Id}", new HolidayCalendarResponse(c.Id, c.Code, c.Name, c.Country, [], []));
    }

    private static async Task<Results<NoContent, NotFound>> ReplaceHolidays(int id, List<HolidayDto> holidays, PeopleHubDbContext db, CancellationToken ct)
    {
        var calendar = await db.HolidayCalendars.Include(c => c.Holidays).SingleOrDefaultAsync(c => c.Id == id, ct);
        if (calendar is null)
        {
            return TypedResults.NotFound();
        }

        if (holidays.GroupBy(h => h.Date).Any(g => g.Count() > 1))
        {
            throw new DomainException("admin.duplicate_holiday");
        }

        db.Holidays.RemoveRange(calendar.Holidays);
        calendar.Holidays = holidays.Select(h => new Holiday { Date = h.Date, NameEn = h.NameEn, NameEs = h.NameEs, IsHalfDay = h.IsHalfDay }).ToList();
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, NotFound>> SetLocationCalendar(int id, LocationCalendarRequest r, PeopleHubDbContext db, CancellationToken ct)
    {
        var location = await db.Locations.SingleOrDefaultAsync(l => l.Id == id, ct);
        if (location is null || !await db.HolidayCalendars.AnyAsync(c => c.Id == r.CalendarId, ct))
        {
            return TypedResults.NotFound();
        }

        location.HolidayCalendarId = r.CalendarId;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static readonly string[] HrEntities =
    [
        nameof(Employee), nameof(EmployeeAssignment), nameof(Dependent), "BpInstance", "BpTask",
        "TimeEntry", "Timesheet", "AbsenceRequest", "AbsenceLedgerEntry", "LeaveOfAbsence", "Compensation", "BankAccount", "Review",
    ];

    private static async Task<Ok<PageResponse<AuditEntryResponse>>> Audit(
        HttpContext http, PeopleHubDbContext db, AccessService accessService, string? entity, string? entityId, int? actorId,
        int? page, int? pageSize, CancellationToken ct)
    {
        var access = http.Access();
        var query = db.AuditLogs.AsNoTracking().AsQueryable();
        if (access.Permissions[Permissions.AuditView] != ScopeKind.All)
        {
            // HR sees HR data only (configuration and security changes are for Admin HRIS)...
            query = query.Where(a => HrEntities.Contains(a.Entity));

            // ...and, when scoped to some orgs, only rows about people in that scope.
            var scope = await accessService.EmployeeIdsInScopeAsync(access, Permissions.AuditView, ct);
            if (scope is not null)
            {
                var people = scope.ToList();
                var employeeKeys = people.Select(id => id.ToString()).ToList();
                var assignmentKeys = (await db.Assignments.Where(a => people.Contains(a.EmployeeId)).Select(a => a.Id).ToListAsync(ct))
                    .Select(id => id.ToString()).ToList();
                var dependentKeys = (await db.Dependents.Where(d => people.Contains(d.EmployeeId)).Select(d => d.Id).ToListAsync(ct))
                    .Select(id => id.ToString()).ToList();
                var instanceKeys = (await db.BpInstances.Where(i => people.Contains(i.SubjectEmployeeId)).Select(i => i.Id).ToListAsync(ct))
                    .Select(id => id.ToString()).ToList();
                var taskKeys = (await db.BpTasks.Where(t => people.Contains(t.Instance!.SubjectEmployeeId)).Select(t => t.Id).ToListAsync(ct))
                    .Select(id => id.ToString()).ToList();

                // Keys come from live rows, so audit rows of deleted dependents are not shown to scoped HR.
                query = query.Where(a =>
                    (a.Entity == nameof(Employee) && employeeKeys.Contains(a.EntityId))
                    || (a.Entity == nameof(EmployeeAssignment) && assignmentKeys.Contains(a.EntityId))
                    || (a.Entity == nameof(Dependent) && dependentKeys.Contains(a.EntityId))
                    || (a.Entity == "BpInstance" && instanceKeys.Contains(a.EntityId))
                    || (a.Entity == "BpTask" && taskKeys.Contains(a.EntityId))

                    // F2-F4 rows: matched by subquery (time entries are too many to list as keys).
                    || (a.Entity == "TimeEntry" && db.TimeEntries.Any(x => x.Id.ToString() == a.EntityId && people.Contains(x.EmployeeId)))
                    || (a.Entity == "Timesheet" && db.Timesheets.Any(x => x.Id.ToString() == a.EntityId && people.Contains(x.EmployeeId)))
                    || (a.Entity == "AbsenceRequest" && db.AbsenceRequests.Any(x => x.Id.ToString() == a.EntityId && people.Contains(x.EmployeeId)))
                    || (a.Entity == "AbsenceLedgerEntry" && db.AbsenceLedger.Any(x => x.Id.ToString() == a.EntityId && people.Contains(x.EmployeeId)))
                    || (a.Entity == "LeaveOfAbsence" && db.Loas.Any(x => x.Id.ToString() == a.EntityId && people.Contains(x.EmployeeId)))
                    || (a.Entity == "Compensation" && db.Compensations.Any(x => x.Id.ToString() == a.EntityId && people.Contains(x.EmployeeId)))
                    || (a.Entity == "BankAccount" && db.BankAccounts.Any(x => x.Id.ToString() == a.EntityId && people.Contains(x.EmployeeId)))
                    || (a.Entity == "Review" && db.Reviews.Any(x => x.Id.ToString() == a.EntityId && people.Contains(x.EmployeeId))));
            }
        }

        if (!string.IsNullOrEmpty(entity)) query = query.Where(a => a.Entity == entity);
        if (!string.IsNullOrEmpty(entityId)) query = query.Where(a => a.EntityId == entityId);
        if (actorId is not null) query = query.Where(a => a.ActorId == actorId);

        var size = Math.Clamp(pageSize ?? 50, 1, 200);
        var total = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(a => a.Id).Skip((Math.Max(page ?? 1, 1) - 1) * size).Take(size)
            .Select(a => new
            {
                a.Id, a.Entity, a.EntityId, a.Action, a.ChangesJson, a.ActorId, a.At,
                ActorName = db.Employees.Where(e => e.Id == a.ActorId).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).FirstOrDefault(),
            })
            .ToListAsync(ct);
        return TypedResults.Ok(new PageResponse<AuditEntryResponse>(
            rows.Select(a => new AuditEntryResponse(a.Id, a.Entity, a.EntityId, a.Action, a.ChangesJson, a.ActorId, a.ActorName, new DateTimeOffset(a.At, TimeSpan.Zero))).ToList(),
            total));
    }

    private static async Task<Ok<List<UserAccountResponse>>> Users(PeopleHubDbContext db, TimeProvider clock, string? q, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var query = db.Users.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q))
        {
            query = query.Where(u => u.Username.Contains(q) || u.Employee!.LegalLastName.Contains(q));
        }

        return TypedResults.Ok(await query.OrderBy(u => u.Username).Take(200)
            .Select(u => new UserAccountResponse(u.Id, u.EmployeeId, u.Username,
                (u.Employee!.PreferredName ?? u.Employee.LegalFirstName) + " " + u.Employee.LegalLastName,
                u.IsActive, u.LockedUntil != null && u.LockedUntil > now, u.FailedCount))
            .ToListAsync(ct));
    }

    private static async Task<Results<NoContent, NotFound>> ResetPassword(int id, PeopleHubDbContext db, IPasswordHasher<AppUser> hasher, CancellationToken ct)
    {
        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
        {
            return TypedResults.NotFound();
        }

        user.PasswordHash = hasher.HashPassword(user, DevSeeder.DevPassword);
        user.FailedCount = 0;
        user.LockedUntil = null;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, NotFound>> Unlock(int id, PeopleHubDbContext db, CancellationToken ct)
    {
        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
        {
            return TypedResults.NotFound();
        }

        user.FailedCount = 0;
        user.LockedUntil = null;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }
}
