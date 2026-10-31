using PeopleHub.Core.Common;

namespace PeopleHub.Core.Time;

public enum TimeSource { Web, Mobile, Manual }
public enum TimeEntryStatus { Draft, Submitted, Approved }
public enum TimesheetStatus { Draft, Submitted, Approved, Rejected }

/// <summary>One check-in/check-out pair. Open while <see cref="CheckOutAt"/> is null (at most one per employee).</summary>
public class TimeEntry : BaseEntity
{
    public int EmployeeId { get; set; }

    /// <summary>Date of the check-in in the employee's location time zone.</summary>
    public DateOnly WorkDate { get; set; }
    public DateTime CheckInAt { get; set; }
    public DateTime? CheckOutAt { get; set; }
    public TimeSource Source { get; set; }
    public int BreakMinutes { get; set; }
    public string? Note { get; set; }

    /// <summary>Required for manual entries and for every edit.</summary>
    public string? ManualReason { get; set; }
    public int? TimesheetId { get; set; }
    public TimeEntryStatus Status { get; set; }
}

/// <summary>A week (Monday start) submitted for approval. Totals are a snapshot taken at submission.</summary>
public class Timesheet : BaseEntity
{
    public int EmployeeId { get; set; }
    public DateOnly WeekStart { get; set; }
    public TimesheetStatus Status { get; set; }
    public int TotalMinutes { get; set; }
    public DateTime? SubmittedAt { get; set; }
    public int? BpInstanceId { get; set; }
}

/// <summary>
/// HR reopening of a locked month. Months lock by date (day 8 of the next month), so a row exists only
/// when HR reopened that month.
/// </summary>
public class TimePeriodReopen : BaseEntity
{
    public int Year { get; set; }
    public int Month { get; set; }
    public DateOnly ReopenedUntil { get; set; }
    public int ReopenedBy { get; set; }
    public required string Reason { get; set; }
}

/// <summary>Month lock rule: month M can be edited until day 7 of month M+1; HR can reopen it until a date.</summary>
public static class TimePeriods
{
    public const int LockDay = 8;

    public static bool IsLocked(DateOnly workDate, DateOnly today, DateOnly? reopenedUntil)
    {
        var firstOfNext = new DateOnly(workDate.Year, workDate.Month, 1).AddMonths(1);
        var lockStarts = firstOfNext.AddDays(LockDay - 1);
        return today >= lockStarts && !(reopenedUntil >= today);
    }

    public static DateOnly WeekStartOf(DateOnly date) =>
        date.AddDays(-(((int)date.DayOfWeek + 6) % 7));
}
