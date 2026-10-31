using Microsoft.AspNetCore.Authorization;
using PeopleHub.Core.Common;

namespace PeopleHub.Api.Security;

public static class PermissionEndpointExtensions
{
    /// <summary>
    /// Requires an authenticated user holding <paramref name="permission"/> with any scope.
    /// Checked during authorization, before body validation, so a user without the permission gets 403 whatever they send.
    /// </summary>
    public static TBuilder RequirePermission<TBuilder>(this TBuilder builder, string permission)
        where TBuilder : IEndpointConventionBuilder
    {
        builder.RequireAuthorization(policy => policy.RequireAuthenticatedUser().AddRequirements(new PermissionRequirement(permission)));
        builder.WithMetadata(new RequiredPermission(permission));
        return builder;
    }

    /// <summary>The <see cref="AccessContext"/> loaded while authorizing the request.</summary>
    public static AccessContext Access(this HttpContext http) =>
        (AccessContext)http.Items[typeof(AccessContext)]!;
}

/// <summary>Endpoint metadata: the permission an endpoint requires (shown in OpenAPI, used by the matrix test).</summary>
public sealed record RequiredPermission(string Key);

public sealed record PermissionRequirement(string Permission) : IAuthorizationRequirement;

public sealed class PermissionHandler(IHttpContextAccessor accessor) : AuthorizationHandler<PermissionRequirement>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        var http = accessor.HttpContext;
        var employeeId = http?.RequestServices.GetRequiredService<ICurrentUser>().EmployeeId;
        if (http is null || employeeId is null)
        {
            return;
        }

        var access = await http.RequestServices.GetRequiredService<AccessService>().GetAsync(employeeId.Value, http.RequestAborted);
        if (access.Has(requirement.Permission))
        {
            http.Items[typeof(AccessContext)] = access;
            context.Succeed(requirement);
        }
    }
}
