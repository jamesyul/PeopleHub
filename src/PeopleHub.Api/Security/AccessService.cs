using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Security;
using PeopleHub.Data;

namespace PeopleHub.Api.Security;

/// <summary>Effective access of one employee: roles held, widest scope per permission, team and org scope sets.</summary>
public sealed record AccessContext(
    int EmployeeId,
    IReadOnlyList<string> Roles,
    IReadOnlyDictionary<string, ScopeKind> Permissions,
    IReadOnlySet<int> TeamEmployeeIds,
    IReadOnlySet<int>? HrOrgIds)
{
    public bool Has(string permission) => Permissions.ContainsKey(permission);
}

/// <summary>
/// Computes <see cref="AccessContext"/> from the database on each request (cached 30 s), so role changes apply fast.
/// Employee is implicit for active employees; Manager is derived from current direct reports.
/// </summary>
public sealed class AccessService(PeopleHubDbContext db, IMemoryCache cache, TimeProvider clock)
{
    private static readonly TimeSpan CacheFor = TimeSpan.FromSeconds(30);

    public DateOnly Today => DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

    public async Task<AccessContext> GetAsync(int employeeId, CancellationToken ct) =>
        (await cache.GetOrCreateAsync(("access", employeeId), entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = CacheFor;
            return LoadAsync(employeeId, ct);
        }))!;

    public static void Invalidate(IMemoryCache cache, int employeeId) => cache.Remove(("access", employeeId));

    private async Task<AccessContext> LoadAsync(int employeeId, CancellationToken ct)
    {
        var today = Today;
        var person = await db.Employees.Where(e => e.Id == employeeId)
            .Select(e => new { e.Status, e.TerminationDate }).SingleAsync(ct);
        var status = person.TerminationDate < today ? EmployeeStatus.Terminated : person.Status;

        var grants = await db.UserRoles.AsNoTracking().AsOf(today)
            .Where(r => r.EmployeeId == employeeId)
            .Select(r => new { r.Role!.Key, r.ScopeOrgId, r.IncludeSubOrgs })
            .ToListAsync(ct);

        var team = await TeamOfAsync(employeeId, today, ct);

        var roles = new List<string>();
        if (status is EmployeeStatus.Active or EmployeeStatus.OnLeave)
        {
            roles.Add(Roles.Employee);
        }

        if (team.Count > 0 || grants.Any(g => g.Key == Roles.Manager))
        {
            roles.Add(Roles.Manager);
        }

        roles.AddRange(grants.Select(g => g.Key).Where(k => k is not (Roles.Employee or Roles.Manager)).Distinct());

        var bundles = await db.RolePermissions.AsNoTracking()
            .Where(rp => roles.Contains(rp.Role!.Key))
            .Select(rp => new { rp.Permission!.Key, rp.ScopeKind })
            .ToListAsync(ct);
        var permissions = bundles
            .GroupBy(b => b.Key)
            .ToDictionary(g => g.Key, g => g.Max(b => b.ScopeKind));

        // Hr scope: null org on any Hr grant = global; otherwise the union of the granted subtrees.
        IReadOnlySet<int>? hrOrgs = null;
        var hrGrants = grants.Where(g => g.Key == Roles.Hr).ToList();
        if (hrGrants.Count > 0 && hrGrants.All(g => g.ScopeOrgId is not null))
        {
            var tree = await db.Orgs.AsNoTracking().Select(o => new { o.Id, o.ParentOrgId }).ToListAsync(ct);
            var set = new HashSet<int>();
            foreach (var g in hrGrants)
            {
                set.Add(g.ScopeOrgId!.Value);
                if (g.IncludeSubOrgs)
                {
                    var frontier = new Queue<int>([g.ScopeOrgId.Value]);
                    while (frontier.TryDequeue(out var parent))
                    {
                        foreach (var child in tree.Where(o => o.ParentOrgId == parent && set.Add(o.Id)))
                        {
                            frontier.Enqueue(child.Id);
                        }
                    }
                }
            }

            hrOrgs = set;
        }

        // Org scope without any Hr grant (should not happen with the defaults) reaches nothing.
        if (hrGrants.Count == 0)
        {
            hrOrgs = new HashSet<int>();
        }

        return new AccessContext(employeeId, roles, permissions, team, hrOrgs);
    }

    /// <summary>Direct and indirect reports as of <paramref name="date"/>.</summary>
    private async Task<HashSet<int>> TeamOfAsync(int managerId, DateOnly date, CancellationToken ct)
    {
        var links = await db.Assignments.AsNoTracking().AsOf(date)
            .Where(a => a.ManagerId != null)
            .Select(a => new { a.EmployeeId, ManagerId = a.ManagerId!.Value })
            .ToListAsync(ct);

        var team = new HashSet<int>();
        var frontier = new Queue<int>([managerId]);
        while (frontier.TryDequeue(out var m))
        {
            foreach (var link in links.Where(l => l.ManagerId == m && l.EmployeeId != managerId && team.Add(l.EmployeeId)))
            {
                frontier.Enqueue(link.EmployeeId);
            }
        }

        return team;
    }

    /// <summary>Can <paramref name="access"/> use <paramref name="permission"/> on <paramref name="targetEmployeeId"/>?</summary>
    public async Task<bool> CanAccessAsync(AccessContext access, string permission, int targetEmployeeId, CancellationToken ct)
    {
        if (!access.Permissions.TryGetValue(permission, out var scope))
        {
            return false;
        }

        if (targetEmployeeId == access.EmployeeId || scope == ScopeKind.All)
        {
            return true;
        }

        if (scope >= ScopeKind.Team && access.TeamEmployeeIds.Contains(targetEmployeeId) && HasTeamGrant(access, permission))
        {
            return true;
        }

        if (scope == ScopeKind.Org)
        {
            if (access.HrOrgIds is null)
            {
                return true;
            }

            var org = await ScopeOrgOfAsync(targetEmployeeId, ct);
            return org is not null && access.HrOrgIds.Contains(org.Value);
        }

        return false;
    }

    /// <summary>Employee ids reachable with <paramref name="permission"/>; null means everyone.</summary>
    public async Task<IReadOnlySet<int>?> EmployeeIdsInScopeAsync(AccessContext access, string permission, CancellationToken ct)
    {
        if (!access.Permissions.TryGetValue(permission, out var scope))
        {
            return new HashSet<int>();
        }

        if (scope == ScopeKind.All || (scope == ScopeKind.Org && access.HrOrgIds is null))
        {
            return null;
        }

        var ids = new HashSet<int> { access.EmployeeId };
        if (scope >= ScopeKind.Team && HasTeamGrant(access, permission))
        {
            ids.UnionWith(access.TeamEmployeeIds);
        }

        if (scope == ScopeKind.Org)
        {
            var orgIds = access.HrOrgIds!.ToList();
            var today = Today;
            var current = db.Assignments.AsNoTracking().AsOf(today);
            ids.UnionWith(await current.Where(a => orgIds.Contains(a.SupervisoryOrgId)).Select(a => a.EmployeeId).ToListAsync(ct));

            // People not yet started (future hires) belong to the org of their first assignment.
            ids.UnionWith(await db.Assignments.AsNoTracking()
                .Where(a => a.EffectiveFrom > today && orgIds.Contains(a.SupervisoryOrgId)
                    && !current.Any(c => c.EmployeeId == a.EmployeeId)
                    && !db.Assignments.Any(o => o.EmployeeId == a.EmployeeId && o.EffectiveFrom > today && o.EffectiveFrom < a.EffectiveFrom))
                .Select(a => a.EmployeeId)
                .ToListAsync(ct));
        }

        return ids;
    }

    /// <summary>Org that decides Hr scope: today's assignment, or the first future one for someone not started yet.</summary>
    private Task<int?> ScopeOrgOfAsync(int employeeId, CancellationToken ct)
    {
        var today = Today;
        return db.Assignments.AsNoTracking()
            .Where(a => a.EmployeeId == employeeId && (a.EffectiveTo == null || a.EffectiveTo >= today))
            .OrderBy(a => a.EffectiveFrom <= today ? 0 : 1).ThenBy(a => a.EffectiveFrom)
            .Select(a => (int?)a.SupervisoryOrgId)
            .FirstOrDefaultAsync(ct);
    }

    // Team reach comes from the Manager bundle; an Org-only permission (Hr) does not imply team reach.
    private static bool HasTeamGrant(AccessContext access, string permission) =>
        access.Roles.Contains(Roles.Manager)
        && RoleDefaults.Bundles[Roles.Manager].Any(b => b.Permission == permission && b.Scope >= ScopeKind.Team);
}
