using PeopleHub.Core.Common;

namespace PeopleHub.Core.Admin;

public enum AbsenceUnit { Days, Hours }

public class HolidayCalendar : BaseEntity
{
    public required string Code { get; set; }
    public required string Name { get; set; }
    public required string Country { get; set; }
    public List<Holiday> Holidays { get; set; } = [];
}

public class Holiday : BaseEntity
{
    public int CalendarId { get; set; }
    public DateOnly Date { get; set; }
    public required string NameEn { get; set; }
    public required string NameEs { get; set; }
    public bool IsHalfDay { get; set; }
}

/// <summary>Configured in F1 by Admin HRIS, used by time off in F2.</summary>
public class AbsenceType : BaseEntity
{
    public required string Code { get; set; }
    public required string NameEn { get; set; }
    public required string NameEs { get; set; }
    public AbsenceUnit Unit { get; set; }
    public decimal AnnualEntitlement { get; set; }
    public bool AllowNegative { get; set; }
    public bool RequiresApproval { get; set; } = true;
    public bool RequiresAttachment { get; set; }
    public bool CountsWorkingDaysOnly { get; set; } = true;
    public required string ColorToken { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Leave of Absence types. Configured in F1, used in F2.</summary>
public class LoaType : BaseEntity
{
    public required string Code { get; set; }
    public required string NameEn { get; set; }
    public required string NameEs { get; set; }
    public bool RequiresAttachment { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Append-only change log written by the SaveChanges interceptor.</summary>
public class AuditLog
{
    public long Id { get; set; }
    public required string Entity { get; set; }
    public required string EntityId { get; set; }
    public required string Action { get; set; }
    public required string ChangesJson { get; set; }
    public int? ActorId { get; set; }
    public DateTime At { get; set; }
}

/// <summary>Append-only log of reads of sensitive data (pay, bank, private data).</summary>
public class AccessLog
{
    public long Id { get; set; }
    public int? ActorId { get; set; }
    public int TargetEmployeeId { get; set; }
    public required string Resource { get; set; }
    public DateTime At { get; set; }
}
