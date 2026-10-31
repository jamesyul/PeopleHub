using System.ComponentModel.DataAnnotations;
using PeopleHub.Core.Pay;

namespace PeopleHub.Api.Pay;

/// <summary>One effective-dated salary row.</summary>
public sealed record CompensationRowResponse(
    int Id, decimal BaseSalary, string Currency, PayFrequency PayFrequency, string? Grade,
    DateOnly EffectiveFrom, DateOnly? EffectiveTo, string? ReasonCode);

/// <summary>A bonus target or award.</summary>
public sealed record BonusResponse(
    int Id, string PlanCode, string PlanName, int Year, decimal TargetAmount, decimal? AwardedAmount, BonusStatus Status, DateOnly? PaidDate);

/// <summary>One line of Total Rewards.</summary>
public sealed record RewardItemResponse(RewardCategory Category, string NameEn, string NameEs, decimal AnnualValue, string Currency, bool IsEmployerCost);

/// <summary>Salary today, a future-dated change if any, bonuses of this and last year and the Total Rewards sum.</summary>
public sealed record CompensationSummaryResponse(
    int EmployeeId, string Name, CompensationRowResponse? Current, CompensationRowResponse? Upcoming,
    IReadOnlyList<BonusResponse> Bonuses, decimal TotalRewards, string Currency);

/// <summary>HR view of one person's pay data (the read is logged).</summary>
public sealed record EmployeeCompensationResponse(
    CompensationSummaryResponse Summary, IReadOnlyList<CompensationRowResponse> History, IReadOnlyList<RewardItemResponse> Rewards);

/// <summary>Propose a new salary from a date; a second HR person approves.</summary>
public sealed record CompChangeRequest
{
    public required DateOnly EffectiveDate { get; init; }

    [Range(10000, 1000000)]
    public required decimal BaseSalary { get; init; }

    [MaxLength(20)]
    public string? Grade { get; init; }

    [Required, MaxLength(40)]
    public required string ReasonCode { get; init; }
}

/// <summary>A payslip; the PDF is at /payslips/{id}/pdf.</summary>
public sealed record PayslipResponse(
    int Id, int PeriodYear, int PeriodMonth, decimal Gross, decimal IncomeTax, decimal SocialSecurity, decimal Net, string Currency,
    DateTimeOffset IssuedAt, string FileName);

/// <summary>A bank account. Only the owner and HR in scope reach these endpoints; the UI shows the masked form by default.</summary>
public sealed record BankAccountResponse(
    int Id, string BankName, string AccountHolder, string Iban, string MaskedIban, BankAccountStatus Status,
    DateOnly? ValidFrom, DateOnly? ValidTo, int? ProcessId);

/// <summary>Active account, pending change and history.</summary>
public sealed record BankAccountsResponse(BankAccountResponse? Active, BankAccountResponse? Pending, IReadOnlyList<BankAccountResponse> History);

/// <summary>Request a new salary account (HR approval; the old one stays active until then).</summary>
public sealed record BankChangeRequest
{
    [Required, MaxLength(100)]
    public required string BankName { get; init; }

    [Required, MaxLength(120)]
    public required string AccountHolder { get; init; }

    [Required, MaxLength(42)]
    public required string Iban { get; init; }
}
