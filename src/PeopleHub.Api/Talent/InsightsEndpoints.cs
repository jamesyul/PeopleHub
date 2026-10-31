using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Security;
using PeopleHub.Core.Absence;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Security;
using PeopleHub.Core.Talent;
using PeopleHub.Core.Time;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;

namespace PeopleHub.Api.Talent;

/// <summary>One bar, slice or tile value. Labels are given when the key is not a translatable code.</summary>
public sealed record CountItem(string Key, string? LabelEn, string? LabelEs, decimal Value);

/// <summary>Submitted and approved timesheets against the people expected to submit, per week.</summary>
public sealed record WeekCompliance(DateOnly WeekStart, int Expected, int Submitted, int Approved);

/// <summary>People dashboards for the caller's scope (team for managers, org for HR). Aggregates only.</summary>
public sealed record InsightsResponse(
    int People, int Active, int OnLeave, IReadOnlyList<CountItem> HeadcountByOrg, IReadOnlyList<CountItem> HiresByMonth,
    IReadOnlyList<CountItem> AbsenceDaysByMonth, int OutToday, int PendingAbsenceRequests,
    IReadOnlyList<WeekCompliance> TimeCompliance,
    IReadOnlyList<CountItem> LearningByStatus, IReadOnlyList<CountItem> OverdueMandatoryByCourse,
    string? ReviewCycle, IReadOnlyList<CountItem> ReviewsByStatus,
    IReadOnlyList<CountItem> RequisitionsByStatus, IReadOnlyList<CountItem> ApplicationsByStage);

/// <summary>Process volumes of one definition.</summary>
public sealed record ProcessUsage(string Key, string LabelEn, string LabelEs, int InProgress, int Completed, int Denied, int Cancelled);

/// <summary>System usage for Admin HRIS: no personal data.</summary>
public sealed record UsageResponse(int ActiveUsers, int LockedUsers, int PendingTasks, IReadOnlyList<ProcessUsage> Processes, IReadOnlyList<CountItem> AuditLast30DaysByEntity);

public static class InsightsEndpoints
{
    private static readonly EmployeeStatus[] Working = [EmployeeStatus.Active, EmployeeStatus.OnLeave];

    public static void MapInsightsEndpoints(this WebApplication app)
    {
        var insights = app.MapGroup("/api/v1/insights").WithTags("Insights");
        insights.MapGet("/", People).RequirePermission(Permissions.InsightsPeople)
            .WithName("GetInsights").WithSummary("Headcount, absence, time, learning, performance and recruiting for my scope (orgId narrows it)");
        insights.MapGet("/usage", Usage).RequirePermission(Permissions.InsightsSystem)
            .WithName("GetUsageInsights").WithSummary("System usage (Admin HRIS): processes, tasks, accounts, audit volume");
    }

    private static async Task<Ok<InsightsResponse>> People(HttpContext http, PeopleHubDbContext db, AccessService access, int? orgId, CancellationToken ct)
    {
        var today = access.Today;
        var scope = (await access.EmployeeIdsInScopeAsync(http.Access(), Permissions.InsightsPeople, ct))?.ToList();
        var current = db.Assignments.AsNoTracking().AsOf(today);
        var ids = await current.Where(a => scope == null || scope.Contains(a.EmployeeId)).Select(a => a.EmployeeId).ToListAsync(ct);
        if (orgId is not null)
        {
            var orgs = await TalentQueries.SubtreeAsync(db, orgId.Value, ct);
            ids = await current.Where(a => ids.Contains(a.EmployeeId) && orgs.Contains(a.SupervisoryOrgId)).Select(a => a.EmployeeId).ToListAsync(ct);
        }

        var people = await db.Employees.AsNoTracking().Where(e => ids.Contains(e.Id) && Working.Contains(e.Status))
            .Select(e => new { e.Id, e.Status, e.HireDate }).ToListAsync(ct);
        var working = people.Select(p => p.Id).ToList();

        var byOrg = await current.Where(a => working.Contains(a.EmployeeId))
            .GroupBy(a => new { a.SupervisoryOrgId, a.SupervisoryOrg!.Name })
            .Select(g => new CountItem(g.Key.SupervisoryOrgId.ToString(), g.Key.Name, g.Key.Name, g.Count()))
            .ToListAsync(ct);

        var firstMonth = new DateOnly(today.Year, today.Month, 1).AddMonths(-11);
        var hires = Enumerable.Range(0, 12).Select(i => firstMonth.AddMonths(i))
            .Select(m => new CountItem($"{m:yyyy-MM}", null, null, people.Count(p => p.HireDate.Year == m.Year && p.HireDate.Month == m.Month)))
            .ToList();

        var sixMonths = new DateOnly(today.Year, today.Month, 1).AddMonths(-5);
        var approved = await db.AbsenceRequests.AsNoTracking()
            .Where(r => working.Contains(r.EmployeeId) && r.Status == AbsenceRequestStatus.Approved && r.StartDate >= sixMonths)
            .Select(r => new { r.StartDate, r.EndDate, r.Days }).ToListAsync(ct);
        var absenceByMonth = Enumerable.Range(0, 6).Select(i => sixMonths.AddMonths(i))
            .Select(m => new CountItem($"{m:yyyy-MM}", null, null, approved.Where(r => r.StartDate.Year == m.Year && r.StartDate.Month == m.Month).Sum(r => r.Days)))
            .ToList();
        var outToday = approved.Count(r => r.StartDate <= today && r.EndDate >= today)
            + people.Count(p => p.Status == EmployeeStatus.OnLeave);
        var pendingAbsence = await db.AbsenceRequests.CountAsync(r => working.Contains(r.EmployeeId) && r.Status == AbsenceRequestStatus.Pending, ct);

        var thisWeek = TimePeriods.WeekStartOf(today);
        var weeks = Enumerable.Range(1, 4).Select(i => thisWeek.AddDays(-7 * i)).ToList();
        var sheets = await db.Timesheets.AsNoTracking().Where(t => working.Contains(t.EmployeeId) && weeks.Contains(t.WeekStart))
            .Select(t => new { t.WeekStart, t.Status }).ToListAsync(ct);
        var compliance = weeks.OrderBy(w => w).Select(w => new WeekCompliance(w,
            people.Count(p => p.HireDate <= w.AddDays(6) && p.Status == EmployeeStatus.Active),
            sheets.Count(s => s.WeekStart == w && s.Status == TimesheetStatus.Submitted),
            sheets.Count(s => s.WeekStart == w && s.Status == TimesheetStatus.Approved))).ToList();

        var courses = await db.CourseAssignments.AsNoTracking().Where(a => working.Contains(a.EmployeeId))
            .Select(a => new { a.Status, a.DueDate, a.Course!.IsMandatoryDefault, a.Course.Code, a.Course.TitleEn, a.Course.TitleEs }).ToListAsync(ct);
        bool Overdue(CourseAssignmentStatus s, DateOnly? due) => s != CourseAssignmentStatus.Completed && due < today;
        var learning = new List<CountItem>
        {
            new("Assigned", null, null, courses.Count(c => c.Status == CourseAssignmentStatus.Assigned && !Overdue(c.Status, c.DueDate))),
            new("InProgress", null, null, courses.Count(c => c.Status == CourseAssignmentStatus.InProgress && !Overdue(c.Status, c.DueDate))),
            new("Overdue", null, null, courses.Count(c => Overdue(c.Status, c.DueDate))),
            new("Completed", null, null, courses.Count(c => c.Status == CourseAssignmentStatus.Completed)),
        };
        var overdueMandatory = courses.Where(c => c.IsMandatoryDefault && Overdue(c.Status, c.DueDate))
            .GroupBy(c => (c.Code, c.TitleEn, c.TitleEs))
            .Select(g => new CountItem(g.Key.Code, g.Key.TitleEn, g.Key.TitleEs, g.Count())).OrderByDescending(c => c.Value).ToList();

        var cycle = await db.ReviewCycles.AsNoTracking().OrderByDescending(c => c.StartDate).Select(c => new { c.Id, c.Name }).FirstOrDefaultAsync(ct);
        var reviews = cycle is null ? [] : await db.Reviews.AsNoTracking().Where(r => r.CycleId == cycle.Id && working.Contains(r.EmployeeId))
            .GroupBy(r => r.Status).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var reviewsByStatus = Enum.GetValues<ReviewStatus>()
            .Select(s => new CountItem(s.ToString(), null, null, reviews.Where(r => r.Key == s).Sum(r => r.Count))).ToList();

        var reqs = await db.Requisitions.AsNoTracking().Where(r => scope == null || scope.Contains(r.HiringManagerId))
            .Select(r => new { r.Id, r.Status }).ToListAsync(ct);
        var reqIds = reqs.Select(r => r.Id).ToList();
        var stages = await db.Applications.AsNoTracking().Where(a => reqIds.Contains(a.RequisitionId))
            .GroupBy(a => a.Stage).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);

        return TypedResults.Ok(new InsightsResponse(
            people.Count, people.Count(p => p.Status == EmployeeStatus.Active), people.Count(p => p.Status == EmployeeStatus.OnLeave),
            byOrg.OrderByDescending(o => o.Value).ToList(), hires, absenceByMonth, outToday, pendingAbsence, compliance,
            learning, overdueMandatory, cycle?.Name, reviewsByStatus,
            Enum.GetValues<RequisitionStatus>().Select(s => new CountItem(s.ToString(), null, null, reqs.Count(r => r.Status == s))).ToList(),
            Enum.GetValues<ApplicationStage>().Select(s => new CountItem(s.ToString(), null, null, stages.Where(x => x.Key == s).Sum(x => x.Count))).ToList()));
    }

    private static async Task<Ok<UsageResponse>> Usage(PeopleHubDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var since = now.AddDays(-30);
        var processes = await db.BpInstances.AsNoTracking()
            .GroupBy(i => new { i.Definition!.Key, i.Definition.NameEn, i.Definition.NameEs })
            .Select(g => new ProcessUsage(g.Key.Key, g.Key.NameEn, g.Key.NameEs,
                g.Count(i => i.Status == InstanceStatus.InProgress), g.Count(i => i.Status == InstanceStatus.Completed),
                g.Count(i => i.Status == InstanceStatus.Denied), g.Count(i => i.Status == InstanceStatus.Cancelled)))
            .ToListAsync(ct);
        var audit = await db.AuditLogs.AsNoTracking().Where(a => a.At >= since)
            .GroupBy(a => a.Entity).Select(g => new CountItem(g.Key, g.Key, g.Key, g.Count())).ToListAsync(ct);

        return TypedResults.Ok(new UsageResponse(
            await db.Users.CountAsync(u => u.IsActive, ct),
            await db.Users.CountAsync(u => u.LockedUntil > now, ct),
            await db.BpTasks.CountAsync(t => t.Status == BpTaskStatus.Pending && t.Instance!.Status == InstanceStatus.InProgress, ct),
            processes.OrderBy(p => p.Key).ToList(),
            audit.OrderByDescending(a => a.Value).ToList()));
    }
}
