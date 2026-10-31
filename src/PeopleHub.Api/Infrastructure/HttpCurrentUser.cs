using System.Security.Claims;
using PeopleHub.Core.Common;

namespace PeopleHub.Api.Infrastructure;

/// <summary>Reads the employee id from the authenticated principal. The single place that reads the token.</summary>
public sealed class HttpCurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    public const string EmployeeIdClaim = "employee_id";

    public int? EmployeeId =>
        int.TryParse(accessor.HttpContext?.User.FindFirstValue(EmployeeIdClaim), out var id) ? id : null;
}
