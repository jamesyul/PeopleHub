using Microsoft.AspNetCore.Identity;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Security;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Api.Security;

/// <summary>A role pool task can be acted on by holders of that role whose scope covers the subject employee.</summary>
public sealed class PoolMembership(AccessService access) : IPoolMembership
{
    public async Task<bool> CanActAsync(int actorId, string roleKey, int subjectEmployeeId, CancellationToken ct)
    {
        var context = await access.GetAsync(actorId, ct);
        if (!context.Roles.Contains(roleKey))
        {
            return false;
        }

        return roleKey != Roles.Hr || await access.CanAccessAsync(context, Permissions.HcmApprove, subjectEmployeeId, ct);
    }
}

public sealed class AspNetPasswordHashing(IPasswordHasher<AppUser> hasher) : IPasswordHashing
{
    public string Hash(string password) => hasher.HashPassword(null!, password);
}
