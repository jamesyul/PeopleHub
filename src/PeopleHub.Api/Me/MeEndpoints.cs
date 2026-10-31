using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using PeopleHub.Api.Infrastructure;
using PeopleHub.Api.Security;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Common;
using PeopleHub.Core.Security;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;

namespace PeopleHub.Api.Me;

/// <summary>Who is signed in, as shown in the shell.</summary>
public sealed record MeEmployeeResponse(int Id, string DisplayName, string? JobTitle, string? OrgName, string? PhotoUrl);

/// <summary>A permission with the widest scope the user holds for it.</summary>
public sealed record PermissionGrantResponse(string Key, ScopeKind Scope);

/// <summary>Everything the UI needs to build menus and home cards. The API stays the final authority.</summary>
public sealed record MeContextResponse(
    MeEmployeeResponse Employee,
    IReadOnlyList<string> Roles,
    IReadOnlyList<PermissionGrantResponse> Permissions,
    int PendingTasksCount,
    string Locale,
    string Theme);

/// <summary>UI preferences of the signed-in user.</summary>
public sealed record UpdatePreferencesRequest
{
    [RegularExpression("^(en|es)$")]
    public string? Locale { get; init; }

    [RegularExpression("^(system|light|dark)$")]
    public string? Theme { get; init; }
}

public static class MeEndpoints
{
    public static void MapMeEndpoints(this WebApplication app)
    {
        var me = app.MapGroup("/api/v1/me").WithTags("Me").RequireAuthorization();

        me.MapGet("/context", GetContext)
            .WithName("GetMeContext")
            .WithSummary("Signed-in user, roles, permissions with scope, pending task count and preferences");

        me.MapPut("/preferences", UpdatePreferences)
            .WithName("UpdateMePreferences")
            .WithSummary("Save language and theme");
    }

    private static async Task<Ok<MeContextResponse>> GetContext(
        ICurrentUser current, AccessService accessService, WorkflowQueries workflow, PeopleHubDbContext db, CancellationToken ct)
    {
        var id = current.EmployeeId!.Value;
        var access = await accessService.GetAsync(id, ct);
        var today = accessService.Today;

        var employee = await db.Employees.AsNoTracking()
            .Where(e => e.Id == id)
            .Select(e => new
            {
                e.PreferredName,
                e.LegalFirstName,
                e.LegalLastName,
                Job = e.Assignments.AsQueryable().Where(EffectiveDating.ValidOn<Core.Hcm.EmployeeAssignment>(today))
                    .Select(a => new { a.JobProfile!.Title, OrgName = a.SupervisoryOrg!.Name })
                    .FirstOrDefault(),
            })
            .SingleAsync(ct);
        var user = await db.Users.AsNoTracking().Where(u => u.EmployeeId == id)
            .Select(u => new { u.PreferredLocale, u.PreferredTheme }).SingleAsync(ct);
        var pending = await (await workflow.VisibleTasksAsync(access, ct))
            .CountAsync(t => t.Status == BpTaskStatus.Pending && t.Instance!.Status == InstanceStatus.InProgress, ct);

        return TypedResults.Ok(new MeContextResponse(
            new MeEmployeeResponse(id, $"{employee.PreferredName ?? employee.LegalFirstName} {employee.LegalLastName}",
                employee.Job?.Title, employee.Job?.OrgName, null),
            access.Roles,
            access.Permissions.OrderBy(p => p.Key).Select(p => new PermissionGrantResponse(p.Key, p.Value)).ToList(),
            pending,
            user.PreferredLocale,
            user.PreferredTheme));
    }

    private static async Task<NoContent> UpdatePreferences(
        UpdatePreferencesRequest request, ICurrentUser current, PeopleHubDbContext db, CancellationToken ct)
    {
        var user = await db.Users.SingleAsync(u => u.EmployeeId == current.EmployeeId, ct);
        user.PreferredLocale = request.Locale ?? user.PreferredLocale;
        user.PreferredTheme = request.Theme ?? user.PreferredTheme;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }
}
