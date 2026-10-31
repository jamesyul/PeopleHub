using PeopleHub.Core.Common;

namespace PeopleHub.Core.Security;

/// <summary>How far a permission reaches. Order matters: a wider scope has a higher value.</summary>
public enum ScopeKind { Self = 0, Team = 1, Org = 2, All = 3 }

public class Role : BaseEntity
{
    public required string Key { get; set; }
    public required string NameEn { get; set; }
    public required string NameEs { get; set; }
}

public class Permission : BaseEntity
{
    public required string Key { get; set; }
    public required string Module { get; set; }
    public required string Description { get; set; }
}

public class RolePermission : BaseEntity
{
    public int RoleId { get; set; }
    public Role? Role { get; set; }
    public int PermissionId { get; set; }
    public Permission? Permission { get; set; }
    public ScopeKind ScopeKind { get; set; }
}

/// <summary>
/// Explicit role grant. Employee is implicit for active employees and Manager is derived from reports,
/// but both may also be granted here. Hr with <see cref="ScopeOrgId"/> null is global.
/// </summary>
public class UserRole : BaseEntity, IEffectiveDated
{
    public int EmployeeId { get; set; }
    public int RoleId { get; set; }
    public Role? Role { get; set; }
    public int? ScopeOrgId { get; set; }
    public bool IncludeSubOrgs { get; set; } = true;

    public DateOnly EffectiveFrom { get; set; }
    public DateOnly? EffectiveTo { get; set; }
    public string? ReasonCode { get; set; }
    public int? BpInstanceId { get; set; }
}
