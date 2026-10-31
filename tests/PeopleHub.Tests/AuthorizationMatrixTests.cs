using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PeopleHub.Api.Security;
using PeopleHub.Data;

namespace PeopleHub.Tests;

/// <summary>
/// Test users x read endpoints, against the expected table (PLAN 3.2). Out-of-scope single resources answer 404,
/// missing permission 403.
/// </summary>
[Trait("Category", "Database")]
[Collection("Database")]
public class AuthorizationMatrixTests(ApiFactory api)
{
    private static readonly string[] Users = ["emp.ana", "mgr.marta", "hr.sofia", "hr.global", "admin.hris"];

    // Expected status per user, in the order of Users. {ana}, {luis} are replaced by employee ids.
    public static TheoryData<string, string> Matrix => new()
    {
        { "/api/v1/employees", "200,200,200,200,200" },
        { "/api/v1/orgs", "200,200,200,200,200" },
        { "/api/v1/employees/{ana}", "200,200,200,200,200" },
        { "/api/v1/employees/{ana}/assignments", "200,200,200,200,404" },
        { "/api/v1/employees/{luis}/assignments", "404,404,404,200,404" },
        { "/api/v1/employees/{ana}/dependents", "200,404,200,200,404" },
        { "/api/v1/employees/{luis}/dependents", "404,404,404,200,404" },
        { "/api/v1/tasks", "200,200,200,200,200" },
        { "/api/v1/processes?mine=false", "403,403,200,200,200" },
        { "/api/v1/admin/roles", "403,403,403,403,200" },
        { "/api/v1/admin/absence-types", "403,403,200,200,200" },
        { "/api/v1/admin/holiday-calendars", "403,403,200,200,200" },
        { "/api/v1/admin/audit", "403,403,200,200,200" },
        { "/api/v1/admin/users", "403,403,403,403,200" },
        { "/api/v1/time/today", "200,200,200,200,200" },
        { "/api/v1/time/entries?from=2026-10-01&to=2026-10-31&employeeId={ana}", "200,200,200,200,404" },
        { "/api/v1/time/entries?from=2026-10-01&to=2026-10-31&employeeId={luis}", "404,404,404,200,404" },
        { "/api/v1/time/team/timesheets", "403,200,200,200,403" },
        { "/api/v1/absence/balances?employeeId={ana}", "200,404,200,200,404" },
        { "/api/v1/absence/balances?employeeId={luis}", "404,404,404,200,404" },
        { "/api/v1/absence/team-calendar?from=2026-11-01&to=2026-11-30", "403,200,200,200,403" },
        { "/api/v1/absence/loa?all=true", "403,403,200,200,403" },
        { "/api/v1/compensation/me", "200,200,200,200,200" },
        { "/api/v1/compensation/{ana}", "403,403,200,200,403" },
        { "/api/v1/compensation/{luis}", "403,403,404,200,403" },
        { "/api/v1/payslips?employeeId={ana}", "200,404,200,200,404" },
        { "/api/v1/payslips?employeeId={luis}", "404,404,404,200,404" },
        { "/api/v1/payroll/bank-account", "200,200,200,200,200" },
        { "/api/v1/payroll/bank-account?employeeId={ana}", "200,404,200,200,404" },
        { "/api/v1/learning/assignments", "200,200,200,200,200" },
        { "/api/v1/learning/team", "403,200,200,200,403" },
        { "/api/v1/performance/reviews/me", "200,200,200,200,200" },
        { "/api/v1/performance/team", "403,200,200,200,403" },
        { "/api/v1/jobs", "200,200,200,200,200" },
        { "/api/v1/requisitions", "403,200,200,200,403" },
        { "/api/v1/insights", "403,200,200,200,403" },
        { "/api/v1/insights/usage", "403,403,403,403,200" },
    };

    [Theory]
    [MemberData(nameof(Matrix))]
    public async Task Each_user_gets_the_expected_status(string route, string expected)
    {
        var ids = await WithDb(async db => (
            Ana: await db.Users.Where(u => u.Username == "emp.ana").Select(u => u.EmployeeId).SingleAsync(),
            Luis: await db.Users.Where(u => u.Username == "emp.luis").Select(u => u.EmployeeId).SingleAsync()));
        var url = route.Replace("{ana}", ids.Ana.ToString()).Replace("{luis}", ids.Luis.ToString());
        var codes = expected.Split(',').Select(int.Parse).ToArray();

        for (var i = 0; i < Users.Length; i++)
        {
            var r = await (await api.ClientAsAsync(Users[i])).GetAsync(url);
            Assert.True((int)r.StatusCode == codes[i], $"{Users[i]} GET {url}: expected {codes[i]}, got {(int)r.StatusCode}");
        }
    }

    [Fact]
    public async Task Admin_cannot_read_private_data_or_grant_roles_to_self()
    {
        var admin = await api.ClientAsAsync("admin.hris");
        var adminId = await WithDb(db => db.Users.Where(u => u.Username == "admin.hris").Select(u => u.EmployeeId).SingleAsync());
        var r = await admin.PostAsJsonAsync("/api/v1/admin/user-roles", new { employeeId = adminId, roleKey = "Hr" });
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
    }

    [Fact]
    public async Task Granted_role_changes_the_menu_permissions_at_once()
    {
        var admin = await api.ClientAsAsync("admin.hris");
        var luisId = await WithDb(db => db.Users.Where(u => u.Username == "emp.luis").Select(u => u.EmployeeId).SingleAsync());
        var grant = await admin.PostAsJsonAsync("/api/v1/admin/user-roles", new { employeeId = luisId, roleKey = "Hr" });
        Assert.Equal(HttpStatusCode.Created, grant.StatusCode);
        var location = grant.Headers.Location!.ToString();

        try
        {
            var context = await (await api.ClientAsAsync("emp.luis")).GetStringAsync("/api/v1/me/context");
            Assert.Contains("\"Hr\"", context);
            Assert.True(await WithDb(db => db.AuditLogs.AnyAsync(a => a.Entity == "UserRole")), "grant is audited");
        }
        finally
        {
            Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync(location)).StatusCode);
        }
    }

    [Fact]
    public void Every_api_endpoint_requires_authentication_except_login_and_health()
    {
        var endpoints = api.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText?.StartsWith("/api/v1/") == true);
        string[] anonymous = ["/api/v1/auth/login", "/api/v1/health"];

        foreach (var e in endpoints.Where(e => !anonymous.Contains(e.RoutePattern.RawText)))
        {
            Assert.True(e.Metadata.GetMetadata<Microsoft.AspNetCore.Authorization.IAuthorizeData>() is not null,
                $"{e.RoutePattern.RawText} has no authorization");
        }

        Assert.Contains(endpoints, e => e.Metadata.GetMetadata<RequiredPermission>() is not null);
    }

    private async Task<T> WithDb<T>(Func<PeopleHubDbContext, Task<T>> work)
    {
        using var scope = api.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<PeopleHubDbContext>());
    }
}
