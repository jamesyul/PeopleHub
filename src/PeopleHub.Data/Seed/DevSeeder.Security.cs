using PeopleHub.Core.Security;
using PeopleHub.Core.Workflow;

namespace PeopleHub.Data.Seed;

public sealed partial class DevSeeder
{
    private async Task SeedSecurityAsync(SeedPeople people, CancellationToken ct)
    {
        var roles = RoleDefaults.RoleNames.ToDictionary(r => r.Key, r => new Role { Key = r.Key, NameEn = r.En, NameEs = r.Es });
        var permissions = Permissions.All.ToDictionary(p => p.Key, p => new Permission { Key = p.Key, Module = p.Module, Description = p.Description });
        db.Roles.AddRange(roles.Values);
        db.Permissions.AddRange(permissions.Values);

        foreach (var (roleKey, bundle) in RoleDefaults.Bundles)
        {
            db.RolePermissions.AddRange(bundle.Select(b => new RolePermission
            {
                Role = roles[roleKey],
                Permission = permissions[b.Permission],
                ScopeKind = b.Scope,
            }));
        }

        await db.SaveChangesAsync(ct);

        // Explicit grants. Employee is implicit and Manager derived from reports, so only Hr and AdminHris rows.
        var since = _today.AddYears(-2);
        UserRole Grant(string person, string role, string? scopeOrg = null) => new()
        {
            EmployeeId = people.ByKey[person].Id,
            RoleId = roles[role].Id,
            ScopeOrgId = scopeOrg is null ? null : people.Orgs[scopeOrg].Id,
            IncludeSubOrgs = true,
            EffectiveFrom = since,
            ReasonCode = "Seed",
        };

        db.UserRoles.AddRange(
            Grant("hr.sofia", Roles.Hr, "ENG"),
            Grant("hr.sofia", Roles.Hr, "OPS"),
            Grant("hr.global", Roles.Hr),
            Grant("hrmgr.carla", Roles.Hr),
            Grant("admin.hris", Roles.AdminHris),
            Grant("admin.mgr", Roles.AdminHris));
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Business process definitions (demo instances and delegations come with the HCM processes).</summary>
    private async Task SeedWorkflowAsync(SeedPeople people, CancellationToken ct)
    {
        foreach (var d in BpDefinitions.All)
        {
            db.BpDefinitions.Add(new BpDefinition
            {
                Key = d.Key,
                Module = d.Module,
                NameEn = d.En,
                NameEs = d.Es,
                Steps = d.Steps.Select((s, i) => new BpStepDefinition
                {
                    Order = i + 1,
                    Key = s.Key,
                    NameEn = s.En,
                    NameEs = s.Es,
                    Kind = s.Kind,
                    AssigneeRule = s.Rule,
                    AssigneeParam = s.Param,
                    DueInDays = s.DueInDays,
                }).ToList(),
            });
        }

        await db.SaveChangesAsync(ct);
        await SeedDemoProcessesAsync(people, ct);
    }
}
