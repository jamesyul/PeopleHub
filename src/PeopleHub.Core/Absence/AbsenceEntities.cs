using PeopleHub.Core.Common;

namespace PeopleHub.Core.Absence;

public enum AbsenceRequestStatus { Pending, Approved, Denied, Cancelled }
public enum LedgerEntryType { Accrual, CarryOver, Taken, Pending, Release, Adjustment }
public enum LoaStatus { Pending, Approved, Denied, Active, Returned, Cancelled }

public class AbsenceRequest : BaseEntity
{
    public int EmployeeId { get; set; }
    public int AbsenceTypeId { get; set; }
    public Admin.AbsenceType? AbsenceType { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }

    /// <summary>Only the afternoon of the first day.</summary>
    public bool StartHalf { get; set; }

    /// <summary>Only the morning of the last day.</summary>
    public bool EndHalf { get; set; }

    /// <summary>Computed from the calendar when the request is made.</summary>
    public decimal Days { get; set; }
    public string? Comment { get; set; }
    public AbsenceRequestStatus Status { get; set; }
    public int? BpInstanceId { get; set; }
}

/// <summary>
/// Append-only balance ledger. Balance = SUM(Amount). Submit reserves (Pending, negative); approval adds
/// Release (+) and Taken (-); deny or cancel adds Release (+).
/// </summary>
public class AbsenceLedgerEntry : BaseEntity
{
    public int EmployeeId { get; set; }
    public int AbsenceTypeId { get; set; }
    public int Year { get; set; }
    public LedgerEntryType EntryType { get; set; }
    public decimal Amount { get; set; }
    public int? AbsenceRequestId { get; set; }
    public string? Note { get; set; }
}

public class LeaveOfAbsence : BaseEntity
{
    public int EmployeeId { get; set; }
    public int LoaTypeId { get; set; }
    public Admin.LoaType? LoaType { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly ExpectedEndDate { get; set; }
    public DateOnly? ActualReturnDate { get; set; }
    public string? Reason { get; set; }
    public LoaStatus Status { get; set; }
    public int? BpInstanceId { get; set; }
}

/// <summary>A file stored in the database (justifications). Content is read only on download.</summary>
public class Attachment : BaseEntity
{
    /// <summary>Owning row kind, e.g. <c>leave_of_absence</c> or <c>absence_request</c>.</summary>
    public required string OwnerType { get; set; }
    public int OwnerId { get; set; }

    /// <summary>Whose data the file belongs to (scope checks).</summary>
    public int EmployeeId { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public int SizeBytes { get; set; }
    public byte[] Content { get; set; } = [];
    public int UploadedBy { get; set; }
}

/// <summary>Working days between two dates, using the location's holiday calendar.</summary>
public static class AbsenceDays
{
    public static decimal Count(
        DateOnly start, DateOnly end, bool startHalf, bool endHalf, bool workingDaysOnly,
        IReadOnlyDictionary<DateOnly, bool> holidays)
    {
        decimal total = 0;
        for (var d = start; d <= end; d = d.AddDays(1))
        {
            decimal day = 1;
            if (workingDaysOnly)
            {
                if (d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                {
                    continue;
                }

                if (holidays.TryGetValue(d, out var isHalf))
                {
                    if (!isHalf)
                    {
                        continue;
                    }

                    day = 0.5m;
                }
            }

            if ((d == start && startHalf) || (d == end && endHalf))
            {
                day = Math.Min(day, 0.5m);
            }

            total += day;
        }

        return total;
    }
}

/// <summary>Values of <see cref="Attachment.OwnerType"/>.</summary>
public static class AttachmentOwners
{
    public const string Loa = "leave_of_absence";
    public const string AbsenceRequest = "absence_request";
}
