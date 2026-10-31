using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Core.Time;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Data.Time;

/// <summary>Values of a manual entry or of an edit. Instants are UTC.</summary>
public sealed record TimeEntryInput(DateTime CheckInAt, DateTime CheckOutAt, int BreakMinutes, string? Note, string Reason);

/// <summary>
/// Check-in/out and timesheet rules. Work dates use the employee's location time zone; months lock on day 8
/// of the next month (<see cref="TimePeriods"/>); a submitted or approved week cannot change.
/// </summary>
public sealed class TimeService(PeopleHubDbContext db, BpEngine engine, TimeProvider clock)
{
    public const string DefaultTimeZone = "Europe/Madrid";
    private static readonly TimeSpan MaxShift = TimeSpan.FromHours(16);

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public DateOnly ServerToday => DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

    /// <summary>Time zone of the employee's current location (or the first one for someone not started yet).</summary>
    public async Task<TimeZoneInfo> ZoneOfAsync(int employeeId, CancellationToken ct)
    {
        var today = ServerToday;
        var id = await db.Assignments.AsNoTracking()
            .Where(a => a.EmployeeId == employeeId && (a.EffectiveTo == null || a.EffectiveTo >= today))
            .OrderBy(a => a.EffectiveFrom <= today ? 0 : 1).ThenBy(a => a.EffectiveFrom)
            .Select(a => a.Location!.TimeZone)
            .FirstOrDefaultAsync(ct);
        return TimeZoneInfo.FindSystemTimeZoneById(id ?? DefaultTimeZone);
    }

    public static DateOnly LocalDate(DateTime utc, TimeZoneInfo zone) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(utc, zone));

    public async Task<DateOnly> LocalTodayAsync(int employeeId, CancellationToken ct) =>
        LocalDate(Now, await ZoneOfAsync(employeeId, ct));

    public async Task<bool> IsLockedAsync(DateOnly workDate, DateOnly today, CancellationToken ct)
    {
        var reopenedUntil = await db.TimePeriodReopens.AsNoTracking()
            .Where(r => r.Year == workDate.Year && r.Month == workDate.Month)
            .MaxAsync(r => (DateOnly?)r.ReopenedUntil, ct);
        return TimePeriods.IsLocked(workDate, today, reopenedUntil);
    }

    public async Task<TimeEntry> CheckInAsync(int employeeId, TimeSource source, CancellationToken ct)
    {
        if (await db.TimeEntries.AnyAsync(e => e.EmployeeId == employeeId && e.CheckOutAt == null, ct))
        {
            throw DomainException.Conflict("time.already_checked_in");
        }

        var today = await LocalTodayAsync(employeeId, ct);
        await EnsureEditableAsync(employeeId, today, today, ct);
        var entry = new TimeEntry
        {
            EmployeeId = employeeId,
            WorkDate = today,
            CheckInAt = Now,
            Source = source,
            Status = TimeEntryStatus.Draft,
        };
        db.TimeEntries.Add(entry);
        await db.SaveChangesAsync(ct);
        return entry;
    }

    public async Task<TimeEntry> CheckOutAsync(int employeeId, CancellationToken ct)
    {
        var entry = await db.TimeEntries.SingleOrDefaultAsync(e => e.EmployeeId == employeeId && e.CheckOutAt == null, ct)
            ?? throw DomainException.Conflict("time.not_checked_in");
        if (Now - entry.CheckInAt > MaxShift)
        {
            // A forgotten check-out must be corrected by hand with a reason.
            throw DomainException.Conflict("time.shift_too_long");
        }

        entry.CheckOutAt = Now;
        await db.SaveChangesAsync(ct);
        return entry;
    }

    public async Task<TimeEntry> AddManualAsync(int employeeId, TimeEntryInput input, CancellationToken ct)
    {
        var zone = await ZoneOfAsync(employeeId, ct);
        var workDate = await ValidateAsync(employeeId, null, input, zone, ct);
        var entry = new TimeEntry
        {
            EmployeeId = employeeId,
            WorkDate = workDate,
            CheckInAt = input.CheckInAt,
            CheckOutAt = input.CheckOutAt,
            BreakMinutes = input.BreakMinutes,
            Note = input.Note,
            ManualReason = input.Reason,
            Source = TimeSource.Manual,
            Status = TimeEntryStatus.Draft,
        };
        db.TimeEntries.Add(entry);
        await db.SaveChangesAsync(ct);
        return entry;
    }

    public async Task<TimeEntry> UpdateAsync(int employeeId, int entryId, TimeEntryInput input, CancellationToken ct)
    {
        var entry = await OwnEntryAsync(employeeId, entryId, ct);
        var zone = await ZoneOfAsync(employeeId, ct);
        await EnsureEditableAsync(employeeId, entry.WorkDate, LocalDate(Now, zone), ct);
        entry.WorkDate = await ValidateAsync(employeeId, entry.Id, input, zone, ct);
        entry.CheckInAt = input.CheckInAt;
        entry.CheckOutAt = input.CheckOutAt;
        entry.BreakMinutes = input.BreakMinutes;
        entry.Note = input.Note;
        entry.ManualReason = input.Reason;
        await db.SaveChangesAsync(ct);
        return entry;
    }

    public async Task DeleteAsync(int employeeId, int entryId, CancellationToken ct)
    {
        var entry = await OwnEntryAsync(employeeId, entryId, ct);
        await EnsureEditableAsync(employeeId, entry.WorkDate, await LocalTodayAsync(employeeId, ct), ct);
        db.TimeEntries.Remove(entry);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Submits a week (Monday) for the manager's approval. Totals are taken now.</summary>
    public async Task<Timesheet> SubmitWeekAsync(int employeeId, DateOnly weekStart, CancellationToken ct)
    {
        if (TimePeriods.WeekStartOf(weekStart) != weekStart)
        {
            throw new DomainException("time.invalid_week");
        }

        if (weekStart > await LocalTodayAsync(employeeId, ct))
        {
            throw new DomainException("time.week_not_started");
        }

        var sheet = await db.Timesheets.SingleOrDefaultAsync(t => t.EmployeeId == employeeId && t.WeekStart == weekStart, ct);
        if (sheet is { Status: TimesheetStatus.Submitted or TimesheetStatus.Approved })
        {
            throw DomainException.Conflict("time.week_submitted");
        }

        // Sent back: the open process waits for "resubmit" in the inbox; a second process would race with it.
        if (sheet?.BpInstanceId is { } open && await db.BpInstances.AnyAsync(i => i.Id == open && i.Status == InstanceStatus.InProgress, ct))
        {
            throw DomainException.Conflict("time.resubmit_in_inbox");
        }

        if (sheet is null)
        {
            sheet = new Timesheet { EmployeeId = employeeId, WeekStart = weekStart };
            db.Timesheets.Add(sheet);
            await db.SaveChangesAsync(ct);
        }

        await TimesheetRules.MarkSubmittedAsync(db, sheet, Now, ct);
        await db.SaveChangesAsync(ct);

        var instance = await engine.StartAsync(BpDefinitions.Timesheet, nameof(Timesheet), sheet.Id, employeeId, employeeId,
            weekStart, new { weekStart, sheet.TotalMinutes }, ct);
        sheet.BpInstanceId = instance.Id;
        await db.SaveChangesAsync(ct);
        return sheet;
    }


    private async Task<TimeEntry> OwnEntryAsync(int employeeId, int entryId, CancellationToken ct) =>
        await db.TimeEntries.SingleOrDefaultAsync(e => e.Id == entryId && e.EmployeeId == employeeId, ct)
        ?? throw DomainException.NotFound("time.entry_not_found");

    private async Task<DateOnly> ValidateAsync(int employeeId, int? entryId, TimeEntryInput input, TimeZoneInfo zone, CancellationToken ct)
    {
        if (input.CheckOutAt <= input.CheckInAt || input.CheckOutAt - input.CheckInAt > MaxShift
            || input.BreakMinutes >= (input.CheckOutAt - input.CheckInAt).TotalMinutes)
        {
            throw new DomainException("time.invalid_range");
        }

        if (input.CheckOutAt > Now)
        {
            throw new DomainException("time.in_future");
        }

        var workDate = LocalDate(input.CheckInAt, zone);
        await EnsureEditableAsync(employeeId, workDate, LocalDate(Now, zone), ct);

        var now = Now;
        if (await db.TimeEntries.AnyAsync(e => e.EmployeeId == employeeId && e.Id != entryId
                && e.CheckInAt < input.CheckOutAt && (e.CheckOutAt ?? now) > input.CheckInAt, ct))
        {
            throw DomainException.Conflict("time.overlap");
        }

        return workDate;
    }

    private async Task EnsureEditableAsync(int employeeId, DateOnly workDate, DateOnly today, CancellationToken ct)
    {
        if (await IsLockedAsync(workDate, today, ct))
        {
            throw DomainException.Conflict("time.period_locked");
        }

        var week = TimePeriods.WeekStartOf(workDate);
        if (await db.Timesheets.AnyAsync(t => t.EmployeeId == employeeId && t.WeekStart == week
                && (t.Status == TimesheetStatus.Submitted || t.Status == TimesheetStatus.Approved), ct))
        {
            throw DomainException.Conflict("time.week_submitted");
        }
    }
}

/// <summary>Shared by the service and the process handler (the handler cannot depend on the engine's callers).</summary>
public static class TimesheetRules
{
    /// <summary>Links the week's entries to the sheet and snapshots the total. No open entry may remain in the week.</summary>
    public static async Task MarkSubmittedAsync(PeopleHubDbContext db, Timesheet sheet, DateTime now, CancellationToken ct)
    {
        var end = sheet.WeekStart.AddDays(6);
        var entries = await db.TimeEntries
            .Where(e => e.EmployeeId == sheet.EmployeeId && e.WorkDate >= sheet.WeekStart && e.WorkDate <= end)
            .ToListAsync(ct);
        if (entries.Any(e => e.CheckOutAt is null))
        {
            throw DomainException.Conflict("time.open_entry");
        }

        foreach (var e in entries)
        {
            e.Status = TimeEntryStatus.Submitted;
            e.TimesheetId = sheet.Id;
        }

        sheet.TotalMinutes = entries.Sum(WorkedMinutes);
        sheet.Status = TimesheetStatus.Submitted;
        sheet.SubmittedAt = now;
    }

    public static int WorkedMinutes(TimeEntry e) =>
        e.CheckOutAt is { } outAt ? Math.Max(0, (int)(outAt - e.CheckInAt).TotalMinutes - e.BreakMinutes) : 0;
}

/// <summary>Approved: the week and its entries are final. Denied, cancelled or sent back: editable again.</summary>
public sealed class TimesheetHandler(PeopleHubDbContext db, TimeProvider clock) : IBusinessProcessHandler
{
    public string DefinitionKey => BpDefinitions.Timesheet;

    public Task OnCompletedAsync(BpInstance instance, CancellationToken ct) =>
        SetAsync(instance, TimesheetStatus.Approved, TimeEntryStatus.Approved, ct);

    public Task OnDeniedAsync(BpInstance instance, CancellationToken ct) =>
        SetAsync(instance, TimesheetStatus.Rejected, TimeEntryStatus.Draft, ct);

    public Task OnCancelledAsync(BpInstance instance, CancellationToken ct) =>
        SetAsync(instance, TimesheetStatus.Draft, TimeEntryStatus.Draft, ct);

    public Task OnSentBackAsync(BpInstance instance, CancellationToken ct) =>
        SetAsync(instance, TimesheetStatus.Draft, TimeEntryStatus.Draft, ct);

    public async Task OnResubmittedAsync(BpInstance instance, CancellationToken ct)
    {
        var sheet = await db.Timesheets.SingleAsync(t => t.Id == instance.SubjectId, ct);
        await TimesheetRules.MarkSubmittedAsync(db, sheet, clock.GetUtcNow().UtcDateTime, ct);
    }

    private async Task SetAsync(BpInstance instance, TimesheetStatus sheetStatus, TimeEntryStatus entryStatus, CancellationToken ct)
    {
        var sheet = await db.Timesheets.SingleAsync(t => t.Id == instance.SubjectId, ct);
        sheet.Status = sheetStatus;
        await db.TimeEntries.Where(e => e.TimesheetId == sheet.Id).ForEachAsync(e =>
        {
            e.Status = entryStatus;
            if (entryStatus == TimeEntryStatus.Draft)
            {
                e.TimesheetId = null;
            }
        }, ct);
    }
}
