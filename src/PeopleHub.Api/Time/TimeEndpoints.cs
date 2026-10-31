using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Hcm;
using PeopleHub.Api.Security;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Common;
using PeopleHub.Core.Security;
using PeopleHub.Core.Time;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;
using PeopleHub.Data.Time;

namespace PeopleHub.Api.Time;

public static class TimeEndpoints
{
    public static void MapTimeEndpoints(this WebApplication app)
    {
        var time = app.MapGroup("/api/v1/time").WithTags("Time");
        time.MapGet("/today", Today).RequirePermission(Permissions.TimeSelf)
            .WithName("GetTimeToday").WithSummary("Punch card state: open entry, today's entries and totals");
        time.MapPost("/check-in", CheckIn).RequirePermission(Permissions.TimeSelf)
            .WithName("CheckIn").WithSummary("Start working now (server time); one open entry at most");
        time.MapPost("/check-out", CheckOut).RequirePermission(Permissions.TimeSelf)
            .WithName("CheckOut").WithSummary("Stop working now");
        time.MapGet("/entries", Entries).RequirePermission(Permissions.TimeSelf)
            .WithName("ListTimeEntries").WithSummary("Entries in a date range (own, or a team member with time.view_team)");
        time.MapPost("/entries", AddEntry).RequirePermission(Permissions.TimeSelf)
            .WithName("AddTimeEntry").WithSummary("Manual entry with a reason");
        time.MapPut("/entries/{id:int}", UpdateEntry).RequirePermission(Permissions.TimeSelf)
            .WithName("UpdateTimeEntry").WithSummary("Correct an entry (e.g. a forgotten check-out); reason required");
        time.MapDelete("/entries/{id:int}", DeleteEntry).RequirePermission(Permissions.TimeSelf)
            .WithName("DeleteTimeEntry").WithSummary("Delete an editable entry");
        time.MapGet("/timesheets", Week).RequirePermission(Permissions.TimeSelf)
            .WithName("GetTimesheet").WithSummary("A week (week = any date in it, default this week)");
        time.MapPost("/timesheets/{week}/submit", Submit).RequirePermission(Permissions.TimeSelf)
            .WithName("SubmitTimesheet").WithSummary("Submit a week (Monday) for the manager's approval");
        time.MapGet("/team/timesheets", TeamWeek).RequirePermission(Permissions.TimeViewTeam)
            .WithName("ListTeamTimesheets").WithSummary("Timesheet status of the team (Manager) or org (HR) for a week");
        time.MapGet("/periods", Periods).RequirePermission(Permissions.TimeSelf)
            .WithName("ListTimePeriods").WithSummary("Last 12 months and their lock state (locks on day 8 of the next month)");
        time.MapPost("/periods/{year:int}/{month:int}/reopen", Reopen).RequirePermission(Permissions.TimeReopen)
            .WithName("ReopenTimePeriod").WithSummary("Reopen a locked month until a date (HR)");
    }

    private static async Task<Ok<TimeTodayResponse>> Today(HttpContext http, PeopleHubDbContext db, TimeService time, TimeProvider clock, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var zone = await time.ZoneOfAsync(me, ct);
        var today = TimeService.LocalDate(clock.GetUtcNow().UtcDateTime, zone);
        var week = TimePeriods.WeekStartOf(today);
        var rows = await db.TimeEntries.AsNoTracking()
            .Where(e => e.EmployeeId == me && (e.CheckOutAt == null || e.WorkDate >= week))
            .OrderBy(e => e.CheckInAt)
            .ToListAsync(ct);
        var editable = await EditabilityAsync(db, time, me, rows, today, ct);
        var open = rows.SingleOrDefault(e => e.CheckOutAt is null);
        var todays = rows.Where(e => e.WorkDate == today).ToList();
        var now = clock.GetUtcNow().UtcDateTime;
        int Live(TimeEntry e) => e.CheckOutAt is null ? Math.Max(0, (int)(now - e.CheckInAt).TotalMinutes - e.BreakMinutes) : TimesheetRules.WorkedMinutes(e);

        return TypedResults.Ok(new TimeTodayResponse(today, zone.Id, clock.GetUtcNow(),
            open is null ? null : ToResponse(open, editable(open)),
            todays.Select(e => ToResponse(e, editable(e))).ToList(),
            todays.Sum(Live),
            rows.Where(e => e.WorkDate >= week && e.WorkDate <= week.AddDays(6)).Sum(Live)));
    }

    private static async Task<Ok<TimeEntryResponse>> CheckIn(CheckInRequest request, HttpContext http, TimeService time, CancellationToken ct)
    {
        if (request.Source == TimeSource.Manual)
        {
            throw new DomainException("time.invalid_source");
        }

        var entry = await time.CheckInAsync(http.Access().EmployeeId, request.Source, ct);
        return TypedResults.Ok(ToResponse(entry, true));
    }

    private static async Task<Ok<TimeEntryResponse>> CheckOut(HttpContext http, TimeService time, CancellationToken ct)
    {
        var entry = await time.CheckOutAsync(http.Access().EmployeeId, ct);
        return TypedResults.Ok(ToResponse(entry, true));
    }

    private static async Task<Ok<List<TimeEntryResponse>>> Entries(
        HttpContext http, PeopleHubDbContext db, AccessService access, TimeService time, DateOnly from, DateOnly to, int? employeeId, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var target = employeeId ?? me;
        if (target != me && !await access.CanAccessAsync(http.Access(), Permissions.TimeViewTeam, target, ct))
        {
            throw DomainException.NotFound("hcm.employee_not_found");
        }

        if (to < from || to.DayNumber - from.DayNumber > 93)
        {
            throw new DomainException("time.invalid_range");
        }

        var rows = await db.TimeEntries.AsNoTracking()
            .Where(e => e.EmployeeId == target && e.WorkDate >= from && e.WorkDate <= to)
            .OrderBy(e => e.CheckInAt)
            .ToListAsync(ct);
        var editable = target == me ? await EditabilityAsync(db, time, me, rows, await time.LocalTodayAsync(me, ct), ct) : _ => false;
        return TypedResults.Ok(rows.Select(e => ToResponse(e, editable(e))).ToList());
    }

    private static async Task<Created<TimeEntryResponse>> AddEntry(TimeEntryRequest r, HttpContext http, TimeService time, CancellationToken ct)
    {
        var entry = await time.AddManualAsync(http.Access().EmployeeId, Input(r), ct);
        return TypedResults.Created($"/api/v1/time/entries/{entry.Id}", ToResponse(entry, true));
    }

    private static async Task<Ok<TimeEntryResponse>> UpdateEntry(int id, TimeEntryRequest r, HttpContext http, TimeService time, CancellationToken ct)
    {
        var entry = await time.UpdateAsync(http.Access().EmployeeId, id, Input(r), ct);
        return TypedResults.Ok(ToResponse(entry, true));
    }

    private static async Task<NoContent> DeleteEntry(int id, HttpContext http, TimeService time, CancellationToken ct)
    {
        await time.DeleteAsync(http.Access().EmployeeId, id, ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<TimesheetResponse>> Week(HttpContext http, PeopleHubDbContext db, TimeService time, DateOnly? week, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var today = await time.LocalTodayAsync(me, ct);
        return TypedResults.Ok(await WeekAsync(db, time, me, TimePeriods.WeekStartOf(week ?? today), today, ct));
    }

    private static async Task<Ok<TimesheetResponse>> Submit(DateOnly week, HttpContext http, PeopleHubDbContext db, TimeService time, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        await HcmProcessEndpoints.InTransactionAsync(db, () => time.SubmitWeekAsync(me, week, ct), ct);
        db.ChangeTracker.Clear();
        return TypedResults.Ok(await WeekAsync(db, time, me, week, await time.LocalTodayAsync(me, ct), ct));
    }

    private static async Task<Ok<List<TeamTimesheetResponse>>> TeamWeek(
        HttpContext http, PeopleHubDbContext db, AccessService accessService, WorkflowQueries workflow, DateOnly? week, CancellationToken ct)
    {
        var access = http.Access();
        var weekStart = TimePeriods.WeekStartOf(week ?? accessService.Today);
        var scope = (await accessService.EmployeeIdsInScopeAsync(access, Permissions.TimeViewTeam, ct))?.ToList();
        var today = accessService.Today;

        var people = await db.Employees.AsNoTracking()
            .Where(e => (scope == null || scope.Contains(e.Id)) && e.Id != access.EmployeeId
                && e.HireDate <= weekStart.AddDays(6) && (e.TerminationDate == null || e.TerminationDate >= weekStart))
            .Select(e => new
            {
                e.Id,
                Name = (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName,
                Title = e.Assignments.AsQueryable().Where(EffectiveDating.ValidOn<Core.Hcm.EmployeeAssignment>(today)).Select(a => a.JobProfile!.Title).FirstOrDefault(),
            })
            .OrderBy(e => e.Name)
            .ToListAsync(ct);
        var ids = people.Select(p => p.Id).ToList();
        var sheets = await db.Timesheets.AsNoTracking().Where(t => t.WeekStart == weekStart && ids.Contains(t.EmployeeId)).ToListAsync(ct);
        var weekEnd = weekStart.AddDays(6);
        var live = (await db.TimeEntries.AsNoTracking()
                .Where(e => ids.Contains(e.EmployeeId) && e.WorkDate >= weekStart && e.WorkDate <= weekEnd)
                .ToListAsync(ct))
            .GroupBy(e => e.EmployeeId)
            .ToDictionary(g => g.Key, g => g.Sum(TimesheetRules.WorkedMinutes));
        var instanceIds = sheets.Where(s => s.BpInstanceId != null).Select(s => s.BpInstanceId!.Value).ToList();
        var tasks = await (await workflow.VisibleTasksAsync(access, ct))
            .Where(t => instanceIds.Contains(t.InstanceId) && t.Status == BpTaskStatus.Pending)
            .Select(t => new { t.InstanceId, t.Id })
            .ToListAsync(ct);

        return TypedResults.Ok(people.Select(p =>
        {
            var sheet = sheets.SingleOrDefault(s => s.EmployeeId == p.Id);
            var task = tasks.FirstOrDefault(t => t.InstanceId == sheet?.BpInstanceId);
            return new TeamTimesheetResponse(p.Id, p.Name, p.Title, sheet?.Status ?? TimesheetStatus.Draft,
                sheet is { Status: TimesheetStatus.Submitted or TimesheetStatus.Approved } ? sheet.TotalMinutes : live.GetValueOrDefault(p.Id),
                task?.Id);
        }).ToList());
    }

    private static async Task<Ok<List<TimePeriodResponse>>> Periods(PeopleHubDbContext db, TimeService time, CancellationToken ct)
    {
        var today = time.ServerToday;
        var first = new DateOnly(today.Year, today.Month, 1).AddMonths(-11);
        var reopens = await db.TimePeriodReopens.AsNoTracking().Where(r => r.ReopenedUntil >= today).ToListAsync(ct);
        return TypedResults.Ok(Enumerable.Range(0, 12).Select(i =>
        {
            var month = first.AddMonths(11 - i);
            var until = reopens.Where(r => r.Year == month.Year && r.Month == month.Month).Max(r => (DateOnly?)r.ReopenedUntil);
            return new TimePeriodResponse(month.Year, month.Month, TimePeriods.IsLocked(month, today, until),
                month.AddMonths(1).AddDays(TimePeriods.LockDay - 1), until);
        }).ToList());
    }

    private static async Task<NoContent> Reopen(int year, int month, ReopenPeriodRequest r, HttpContext http, PeopleHubDbContext db, TimeService time, CancellationToken ct)
    {
        var today = time.ServerToday;
        if (month is < 1 or > 12 || year < 2000 || r.Until < today || r.Until > today.AddDays(31))
        {
            throw new DomainException("time.invalid_range");
        }

        if (!TimePeriods.IsLocked(new DateOnly(year, month, 1), today, null))
        {
            throw DomainException.Conflict("time.period_not_locked");
        }

        db.TimePeriodReopens.Add(new TimePeriodReopen { Year = year, Month = month, ReopenedUntil = r.Until, ReopenedBy = http.Access().EmployeeId, Reason = r.Reason });
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<TimesheetResponse> WeekAsync(PeopleHubDbContext db, TimeService time, int me, DateOnly weekStart, DateOnly today, CancellationToken ct)
    {
        var weekEnd = weekStart.AddDays(6);
        var sheet = await db.Timesheets.AsNoTracking().SingleOrDefaultAsync(t => t.EmployeeId == me && t.WeekStart == weekStart, ct);
        var rows = await db.TimeEntries.AsNoTracking()
            .Where(e => e.EmployeeId == me && e.WorkDate >= weekStart && e.WorkDate <= weekEnd)
            .OrderBy(e => e.CheckInAt)
            .ToListAsync(ct);
        var editable = await EditabilityAsync(db, time, me, rows, today, ct);
        var status = sheet?.Status ?? TimesheetStatus.Draft;
        var final = status is TimesheetStatus.Submitted or TimesheetStatus.Approved;
        var inInbox = sheet?.BpInstanceId is { } open && await db.BpInstances.AnyAsync(i => i.Id == open && i.Status == InstanceStatus.InProgress, ct);
        var days = Enumerable.Range(0, 7).Select(i => weekStart.AddDays(i))
            .Select(d => new TimesheetDayResponse(d, rows.Where(e => e.WorkDate == d).Sum(TimesheetRules.WorkedMinutes)))
            .ToList();

        return new TimesheetResponse(weekStart, status,
            final ? sheet!.TotalMinutes : days.Sum(d => d.Minutes), days,
            rows.Select(e => ToResponse(e, editable(e))).ToList(),
            await time.IsLockedAsync(weekEnd, today, ct),
            !final && !inInbox && weekStart <= today && rows.All(e => e.CheckOutAt is not null),
            sheet?.BpInstanceId,
            sheet?.SubmittedAt is { } at ? new DateTimeOffset(at, TimeSpan.Zero) : null);
    }

    /// <summary>Decides per entry whether it can still be changed (draft, month open, week not submitted).</summary>
    private static async Task<Func<TimeEntry, bool>> EditabilityAsync(
        PeopleHubDbContext db, TimeService time, int me, IReadOnlyCollection<TimeEntry> rows, DateOnly today, CancellationToken ct)
    {
        var locked = new Dictionary<(int, int), bool>();
        foreach (var month in rows.Select(e => new DateOnly(e.WorkDate.Year, e.WorkDate.Month, 1)).Distinct())
        {
            locked[(month.Year, month.Month)] = await time.IsLockedAsync(month, today, ct);
        }

        var weeks = rows.Select(e => TimePeriods.WeekStartOf(e.WorkDate)).Distinct().ToList();
        var closedWeeks = await db.Timesheets.AsNoTracking()
            .Where(t => t.EmployeeId == me && weeks.Contains(t.WeekStart)
                && (t.Status == TimesheetStatus.Submitted || t.Status == TimesheetStatus.Approved))
            .Select(t => t.WeekStart)
            .ToListAsync(ct);

        return e => e.Status == TimeEntryStatus.Draft && !locked[(e.WorkDate.Year, e.WorkDate.Month)]
            && !closedWeeks.Contains(TimePeriods.WeekStartOf(e.WorkDate));
    }

    private static TimeEntryInput Input(TimeEntryRequest r) =>
        new(r.CheckInAt.UtcDateTime, r.CheckOutAt.UtcDateTime, r.BreakMinutes, r.Note, r.Reason);

    private static TimeEntryResponse ToResponse(TimeEntry e, bool editable) => new(
        e.Id, e.EmployeeId, e.WorkDate, new DateTimeOffset(e.CheckInAt, TimeSpan.Zero),
        e.CheckOutAt is { } o ? new DateTimeOffset(o, TimeSpan.Zero) : null,
        e.Source, e.BreakMinutes, TimesheetRules.WorkedMinutes(e), e.Note, e.ManualReason, e.Status, editable);
}
