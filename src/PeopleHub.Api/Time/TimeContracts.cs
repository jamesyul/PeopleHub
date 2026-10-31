using System.ComponentModel.DataAnnotations;
using PeopleHub.Core.Time;

namespace PeopleHub.Api.Time;

/// <summary>A check-in/check-out pair. <see cref="Editable"/>: draft, month not locked and week not submitted.</summary>
public sealed record TimeEntryResponse(
    int Id, int EmployeeId, DateOnly WorkDate, DateTimeOffset CheckInAt, DateTimeOffset? CheckOutAt, TimeSource Source,
    int BreakMinutes, int WorkedMinutes, string? Note, string? ManualReason, TimeEntryStatus Status, bool Editable);

/// <summary>Today's state for the punch card. <see cref="Open"/> may come from an earlier day (forgotten check-out).</summary>
public sealed record TimeTodayResponse(
    DateOnly WorkDate, string TimeZone, DateTimeOffset ServerNow, TimeEntryResponse? Open, IReadOnlyList<TimeEntryResponse> Entries,
    int WorkedMinutesToday, int WorkedMinutesWeek);

/// <summary>Check in from the web or the mobile layout.</summary>
public sealed record CheckInRequest
{
    public TimeSource Source { get; init; } = TimeSource.Web;
}

/// <summary>A manual entry or a correction; the reason is kept with the entry and in the audit log.</summary>
public sealed record TimeEntryRequest
{
    public required DateTimeOffset CheckInAt { get; init; }
    public required DateTimeOffset CheckOutAt { get; init; }

    [Range(0, 240)]
    public int BreakMinutes { get; init; }

    [MaxLength(500)]
    public string? Note { get; init; }

    [Required, MaxLength(500)]
    public required string Reason { get; init; }
}

/// <summary>Minutes worked on one day of a week.</summary>
public sealed record TimesheetDayResponse(DateOnly Date, int Minutes);

/// <summary>A week of time. Without a stored sheet the week is Draft and totals are live.</summary>
public sealed record TimesheetResponse(
    DateOnly WeekStart, TimesheetStatus Status, int TotalMinutes, IReadOnlyList<TimesheetDayResponse> Days,
    IReadOnlyList<TimeEntryResponse> Entries, bool Locked, bool CanSubmit, int? ProcessId, DateTimeOffset? SubmittedAt);

/// <summary>One person of the team for a week; <see cref="TaskId"/> is the caller's pending approval, if any.</summary>
public sealed record TeamTimesheetResponse(
    int EmployeeId, string Name, string? JobTitle, TimesheetStatus Status, int TotalMinutes, int? TaskId);

/// <summary>A month and its lock state.</summary>
public sealed record TimePeriodResponse(int Year, int Month, bool Locked, DateOnly LocksOn, DateOnly? ReopenedUntil);

/// <summary>Reopen a locked month until a date (HR).</summary>
public sealed record ReopenPeriodRequest
{
    public required DateOnly Until { get; init; }

    [Required, MaxLength(500)]
    public required string Reason { get; init; }
}
