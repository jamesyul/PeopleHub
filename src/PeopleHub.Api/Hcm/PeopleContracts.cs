using System.ComponentModel.DataAnnotations;
using PeopleHub.Core.Hcm;

namespace PeopleHub.Api.Hcm;

/// <summary>A page of results.</summary>
public sealed record PageResponse<T>(IReadOnlyList<T> Items, int Total);

/// <summary>Directory card: fields every employee may see.</summary>
public sealed record EmployeeCardResponse(
    int Id, string DisplayName, string? JobTitle, int? OrgId, string? OrgName, string? LocationName, string WorkEmail,
    int? ManagerId, string? ManagerName, EmployeeStatus Status);

/// <summary>Job data, returned only with employee.view on the person.</summary>
public sealed record EmployeeJobResponse(
    string EmployeeNumber, DateOnly HireDate, DateOnly? TerminationDate, int PositionId, string PositionCode, string? CostCenterName,
    WorkerType WorkerType, decimal Fte, DateOnly EffectiveFrom, string? ReasonCode);

/// <summary>Private data, returned only with employee.view_private on the person.</summary>
public sealed record EmployeePrivateResponse(string LegalFirstName, string LegalLastName, string? PreferredName, DateOnly BirthDate, string? PersonalPhone);

/// <summary>What the caller may do on this person (the API re-checks every action).</summary>
public sealed record EmployeeCapabilities(bool ViewJob, bool ViewPrivate, bool EditContact, bool ChangeJob, bool Terminate);

/// <summary>Profile as of a date: card always, job and private parts depending on scope.</summary>
public sealed record EmployeeDetailResponse(
    EmployeeCardResponse Card, DateOnly AsOf, EmployeeJobResponse? Job, EmployeePrivateResponse? Private, EmployeeCapabilities Can);

/// <summary>One effective-dated assignment row.</summary>
public sealed record AssignmentHistoryResponse(
    int Id, DateOnly EffectiveFrom, DateOnly? EffectiveTo, string? ReasonCode, string JobTitle, string OrgName,
    string? ManagerName, string LocationName, string CostCenterName, decimal Fte, bool IsCurrent, bool IsFuture);

/// <summary>A dependent of an employee.</summary>
public sealed record DependentResponse(int Id, string FirstName, string LastName, DependentRelationship Relationship, DateOnly BirthDate, bool IsBeneficiary);

/// <summary>Create or update a dependent.</summary>
public sealed record DependentRequest
{
    [Required, MaxLength(100)] public required string FirstName { get; init; }
    [Required, MaxLength(100)] public required string LastName { get; init; }
    public required DependentRelationship Relationship { get; init; }
    public required DateOnly BirthDate { get; init; }
    public bool IsBeneficiary { get; init; }
}

/// <summary>Own contact data.</summary>
public sealed record ContactRequest
{
    [MaxLength(100)] public string? PreferredName { get; init; }
    [MaxLength(30), Phone] public string? PersonalPhone { get; init; }
}

/// <summary>Org chart node.</summary>
public sealed record OrgResponse(int Id, string Code, string Name, int? ParentOrgId, int MemberCount, int? LeadId, string? LeadName);

/// <summary>Option lists for HR forms.</summary>
public sealed record LookupsResponse(
    IReadOnlyList<LookupItem> Orgs, IReadOnlyList<PositionLookup> Positions, IReadOnlyList<LookupItem> JobProfiles,
    IReadOnlyList<LookupItem> CostCenters, IReadOnlyList<LookupItem> Locations);

/// <summary>Id, code and name.</summary>
public sealed record LookupItem(int Id, string Code, string Name);

/// <summary>A position with its org and status.</summary>
public sealed record PositionLookup(int Id, string Code, string Title, int SupervisoryOrgId, PositionStatus Status);
