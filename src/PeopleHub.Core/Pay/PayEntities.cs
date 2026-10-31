using PeopleHub.Core.Common;

namespace PeopleHub.Core.Pay;

public enum PayFrequency { Annual, Monthly }
public enum BonusStatus { Target, Proposed, Approved, Paid }
public enum RewardCategory { BaseSalary, Bonus, Benefit, Allowance, Equity, Other }
public enum BankAccountStatus { PendingApproval, Active, Replaced, Rejected }

/// <summary>Effective-dated salary. Changes only through the <c>comp.change</c> process.</summary>
public class Compensation : BaseEntity, IEffectiveDated
{
    public int EmployeeId { get; set; }
    public decimal BaseSalary { get; set; }
    public required string Currency { get; set; }
    public PayFrequency PayFrequency { get; set; }
    public string? Grade { get; set; }
    public DateOnly EffectiveFrom { get; set; }
    public DateOnly? EffectiveTo { get; set; }
    public string? ReasonCode { get; set; }
    public int? BpInstanceId { get; set; }
}

public class BonusPlan : BaseEntity
{
    public required string Code { get; set; }
    public required string Name { get; set; }
    public int Year { get; set; }
    public decimal TargetPctDefault { get; set; }
}

public class BonusAward : BaseEntity
{
    public int EmployeeId { get; set; }
    public int BonusPlanId { get; set; }
    public BonusPlan? BonusPlan { get; set; }
    public int Year { get; set; }
    public decimal TargetAmount { get; set; }
    public decimal? AwardedAmount { get; set; }
    public BonusStatus Status { get; set; }
    public DateOnly? PaidDate { get; set; }
}

/// <summary>One line of the Total Rewards statement.</summary>
public class RewardItem : BaseEntity
{
    public int EmployeeId { get; set; }
    public int Year { get; set; }
    public RewardCategory Category { get; set; }
    public required string NameEn { get; set; }
    public required string NameEs { get; set; }
    public decimal AnnualValue { get; set; }
    public required string Currency { get; set; }
    public bool IsEmployerCost { get; set; }
}

/// <summary>
/// A monthly payslip as issued by payroll (fake figures from the seed). PeopleHub never calculates pay;
/// the PDF is rendered from these numbers when downloaded.
/// </summary>
public class Payslip : BaseEntity
{
    public int EmployeeId { get; set; }
    public int PeriodYear { get; set; }
    public int PeriodMonth { get; set; }
    public decimal Gross { get; set; }
    public decimal IncomeTax { get; set; }
    public decimal SocialSecurity { get; set; }
    public decimal Net { get; set; }
    public required string Currency { get; set; }
    public DateTime IssuedAt { get; set; }
}

/// <summary>
/// Salary bank account. A change is a new row PendingApproval; when HR approves it becomes Active and the
/// previous one Replaced, so history keeps both.
/// </summary>
public class BankAccount : BaseEntity
{
    public int EmployeeId { get; set; }
    public required string BankName { get; set; }
    public required string AccountHolder { get; set; }
    public required string Iban { get; set; }
    public BankAccountStatus Status { get; set; }
    public DateOnly? ValidFrom { get; set; }
    public DateOnly? ValidTo { get; set; }
    public int? BpInstanceId { get; set; }

    /// <summary>Country, check digits hidden, last four digits shown.</summary>
    public static string Mask(string iban)
    {
        var compact = iban.Replace(" ", string.Empty);
        return compact.Length < 8 ? "••••" : $"{compact[..2]}•• •••• •••• •••• {compact[^4..]}";
    }
}
