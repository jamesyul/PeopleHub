using PeopleHub.Core.Common;

namespace PeopleHub.Core.Hcm;

public enum EmployeeStatus { PendingHire, Active, OnLeave, Terminated, Rejected }
public enum WorkerType { Employee, Contractor, Intern }
public enum ManagementLevel { IndividualContributor, Manager, Director, Executive }
public enum PositionStatus { Open, Filled, Closed }
public enum DependentRelationship { Spouse, Child, Other }

public class Location : BaseEntity
{
    public required string Code { get; set; }
    public required string Name { get; set; }
    public required string Country { get; set; }
    public required string City { get; set; }

    /// <summary>IANA time zone, e.g. Europe/Madrid.</summary>
    public required string TimeZone { get; set; }
    public int? HolidayCalendarId { get; set; }
    public Admin.HolidayCalendar? HolidayCalendar { get; set; }
}

public class CostCenter : BaseEntity
{
    public required string Code { get; set; }
    public required string Name { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Team / organization tree node.</summary>
public class SupervisoryOrg : BaseEntity
{
    public required string Code { get; set; }
    public required string Name { get; set; }
    public int? ParentOrgId { get; set; }
    public SupervisoryOrg? ParentOrg { get; set; }
    public bool IsActive { get; set; } = true;
}

public class JobProfile : BaseEntity
{
    public required string Code { get; set; }
    public required string Title { get; set; }
    public required string JobFamily { get; set; }
    public ManagementLevel ManagementLevel { get; set; }
    public bool IsManagerRole { get; set; }
    public bool IsActive { get; set; } = true;
}

public class Position : BaseEntity
{
    public required string Code { get; set; }
    public required string Title { get; set; }
    public int JobProfileId { get; set; }
    public JobProfile? JobProfile { get; set; }
    public int SupervisoryOrgId { get; set; }
    public SupervisoryOrg? SupervisoryOrg { get; set; }
    public int Headcount { get; set; } = 1;
    public PositionStatus Status { get; set; }
}

/// <summary>Identity data that rarely changes. Job, org and manager live on <see cref="EmployeeAssignment"/>.</summary>
public class Employee : BaseEntity
{
    public required string EmployeeNumber { get; set; }
    public required string LegalFirstName { get; set; }
    public required string LegalLastName { get; set; }
    public string? PreferredName { get; set; }
    public required string WorkEmail { get; set; }
    public string? PersonalPhone { get; set; }
    public DateOnly BirthDate { get; set; }
    public DateOnly HireDate { get; set; }
    public DateOnly? TerminationDate { get; set; }
    public EmployeeStatus Status { get; set; }
    public string? PhotoFileKey { get; set; }

    public List<EmployeeAssignment> Assignments { get; set; } = [];
    public List<Dependent> Dependents { get; set; } = [];

    public string DisplayName => $"{PreferredName ?? LegalFirstName} {LegalLastName}";
}

/// <summary>The effective-dated "job" slice: position, org, manager, cost center, location.</summary>
public class EmployeeAssignment : BaseEntity, IEffectiveDated
{
    public int EmployeeId { get; set; }
    public Employee? Employee { get; set; }
    public int PositionId { get; set; }
    public Position? Position { get; set; }
    public int SupervisoryOrgId { get; set; }
    public SupervisoryOrg? SupervisoryOrg { get; set; }
    public int? ManagerId { get; set; }
    public Employee? Manager { get; set; }
    public int CostCenterId { get; set; }
    public CostCenter? CostCenter { get; set; }
    public int LocationId { get; set; }
    public Location? Location { get; set; }
    public WorkerType WorkerType { get; set; }
    public decimal Fte { get; set; } = 1m;

    /// <summary>Copied from the position at the time so history stays stable.</summary>
    public int JobProfileId { get; set; }
    public JobProfile? JobProfile { get; set; }

    public DateOnly EffectiveFrom { get; set; }
    public DateOnly? EffectiveTo { get; set; }
    public string? ReasonCode { get; set; }
    public int? BpInstanceId { get; set; }
}

public class Dependent : BaseEntity
{
    public int EmployeeId { get; set; }
    public required string FirstName { get; set; }
    public required string LastName { get; set; }
    public DependentRelationship Relationship { get; set; }
    public DateOnly BirthDate { get; set; }
    public bool IsBeneficiary { get; set; }
}

public class AppUser : BaseEntity
{
    public int EmployeeId { get; set; }
    public Employee? Employee { get; set; }
    public required string Username { get; set; }
    public required string PasswordHash { get; set; }

    /// <summary>Entra ID object id once SSO replaces the MVP login.</summary>
    public string? ExternalId { get; set; }
    public bool IsActive { get; set; } = true;
    public int FailedCount { get; set; }
    public DateTime? LockedUntil { get; set; }
    public string PreferredLocale { get; set; } = "en";
    public string PreferredTheme { get; set; } = "system";
}
