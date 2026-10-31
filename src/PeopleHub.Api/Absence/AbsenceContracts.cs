using System.ComponentModel.DataAnnotations;
using PeopleHub.Core.Absence;
using PeopleHub.Core.Admin;

namespace PeopleHub.Api.Absence;

/// <summary>An absence type users can request.</summary>
public sealed record AbsenceTypeResponse(
    int Id, string Code, string NameEn, string NameEs, AbsenceUnit Unit, decimal AnnualEntitlement,
    bool AllowNegative, bool RequiresApproval, bool RequiresAttachment, string ColorToken);

/// <summary>A leave of absence type.</summary>
public sealed record LoaTypeResponse(int Id, string Code, string NameEn, string NameEs, bool RequiresAttachment);

/// <summary>Active absence and leave types.</summary>
public sealed record AbsenceTypesResponse(IReadOnlyList<AbsenceTypeResponse> AbsenceTypes, IReadOnlyList<LoaTypeResponse> LoaTypes);

/// <summary>Balance of one type for one year. Available = entitlement - taken - pending.</summary>
public sealed record BalanceResponse(
    int AbsenceTypeId, string Code, string NameEn, string NameEs, string ColorToken,
    decimal Entitlement, decimal Taken, decimal Pending, decimal Available, bool AllowNegative);

/// <summary>A stored file (justification).</summary>
public sealed record AttachmentResponse(int Id, string FileName, string ContentType, int SizeBytes, DateTimeOffset UploadedAt);

/// <summary>A time off request.</summary>
public sealed record AbsenceRequestResponse(
    int Id, int EmployeeId, int AbsenceTypeId, string TypeCode, string TypeNameEn, string TypeNameEs, string ColorToken,
    DateOnly StartDate, DateOnly EndDate, bool StartHalf, bool EndHalf, decimal Days, string? Comment,
    AbsenceRequestStatus Status, int? ProcessId, bool CanCancel, IReadOnlyList<AttachmentResponse> Attachments);

/// <summary>Request time off. Half days: afternoon of the first day, morning of the last day.</summary>
public sealed record AbsenceRequestBody
{
    public required int AbsenceTypeId { get; init; }
    public required DateOnly StartDate { get; init; }
    public required DateOnly EndDate { get; init; }
    public bool StartHalf { get; init; }
    public bool EndHalf { get; init; }

    [MaxLength(1000)]
    public string? Comment { get; init; }
}

/// <summary>Days a request would take and its effect on the balance.</summary>
public sealed record AbsencePreviewResponse(
    decimal Days, decimal BalanceBefore, decimal BalanceAfter, bool AllowNegative, bool Exceeds, IReadOnlyList<DateOnly> Holidays);

/// <summary>One absence on the team calendar. The leave type is shown only to HR (it can be health data).</summary>
public sealed record TeamCalendarItemResponse(
    string Kind, string? TypeCode, string? NameEn, string? NameEs, string ColorToken, DateOnly StartDate, DateOnly EndDate,
    bool StartHalf, bool EndHalf, string Status);

/// <summary>A person and their absences in the range.</summary>
public sealed record TeamCalendarRowResponse(int EmployeeId, string Name, string? JobTitle, IReadOnlyList<TeamCalendarItemResponse> Items);

/// <summary>A leave of absence.</summary>
public sealed record LoaResponse(
    int Id, int EmployeeId, string EmployeeName, int LoaTypeId, string TypeCode, string TypeNameEn, string TypeNameEs,
    DateOnly StartDate, DateOnly ExpectedEndDate, DateOnly? ActualReturnDate, string? Reason, LoaStatus Status,
    int? ProcessId, bool RequiresAttachment, IReadOnlyList<AttachmentResponse> Attachments);

/// <summary>Request a leave of absence; upload the justification afterwards.</summary>
public sealed record LoaBody
{
    public required int LoaTypeId { get; init; }
    public required DateOnly StartDate { get; init; }
    public required DateOnly ExpectedEndDate { get; init; }

    [MaxLength(1000)]
    public string? Reason { get; init; }
}

/// <summary>Record the return from a leave (HR).</summary>
public sealed record LoaReturnBody
{
    public required DateOnly ReturnDate { get; init; }
}

/// <summary>Add or remove days of a balance (HR), with a note.</summary>
public sealed record BalanceAdjustBody
{
    public required int EmployeeId { get; init; }
    public required int AbsenceTypeId { get; init; }

    [Range(2000, 2100)]
    public required int Year { get; init; }

    [Range(-100, 100)]
    public required decimal Amount { get; init; }

    [Required, MaxLength(500)]
    public required string Note { get; init; }
}
