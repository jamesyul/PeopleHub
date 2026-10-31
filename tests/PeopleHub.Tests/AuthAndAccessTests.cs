using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PeopleHub.Api.Auth;
using PeopleHub.Api.Me;
using PeopleHub.Api.Security;
using PeopleHub.Core.Security;
using PeopleHub.Data;
using PeopleHub.Data.Seed;

namespace PeopleHub.Tests;

[Trait("Category", "Database")]
[Collection("Database")]
public class AuthAndAccessTests(ApiFactory api)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() },
    };

    private static async Task<string?> CodeOf(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString();

    [Fact]
    public async Task Login_returns_a_token_without_roles()
    {
        var r = await api.CreateClient().PostAsJsonAsync("/api/v1/auth/login", new { username = "hr.sofia", password = DevSeeder.DevPassword });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);

        var token = (await r.Content.ReadFromJsonAsync<LoginResponse>())!.AccessToken;
        var payload = token.Split('.')[1].Replace('-', '+').Replace('_', '/');
        payload = payload.PadRight(payload.Length + ((4 - payload.Length % 4) % 4), '=');
        var claims = JsonDocument.Parse(Encoding.UTF8.GetString(Convert.FromBase64String(payload))).RootElement;

        Assert.True(claims.TryGetProperty("employee_id", out _));
        Assert.False(claims.TryGetProperty("role", out _));
        Assert.False(claims.TryGetProperty("roles", out _));
    }

    [Theory]
    [InlineData("emp.ana", "wrong-password")]
    [InlineData("term.user", DevSeeder.DevPassword)]
    [InlineData("nobody", DevSeeder.DevPassword)]
    public async Task Bad_credentials_and_inactive_users_get_401(string username, string password)
    {
        var r = await api.CreateClient().PostAsJsonAsync("/api/v1/auth/login", new { username, password });
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        Assert.Equal("auth.invalid_credentials", await CodeOf(r));
    }

    [Fact]
    public async Task Account_locks_after_five_failures()
    {
        var client = api.CreateClient();
        try
        {
            HttpResponseMessage last = null!;
            for (var i = 0; i < AuthEndpoints.MaxFailedAttempts; i++)
            {
                last = await client.PostAsJsonAsync("/api/v1/auth/login", new { username = "dir.pablo", password = "bad" });
            }

            Assert.Equal((HttpStatusCode)423, last.StatusCode);
            var correct = await client.PostAsJsonAsync("/api/v1/auth/login", new { username = "dir.pablo", password = DevSeeder.DevPassword });
            Assert.Equal((HttpStatusCode)423, correct.StatusCode);
            Assert.Equal("auth.locked", await CodeOf(correct));
        }
        finally
        {
            using var scope = api.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<PeopleHubDbContext>();
            await db.Users.Where(u => u.Username == "dir.pablo")
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.LockedUntil, (DateTime?)null).SetProperty(u => u.FailedCount, 0));
        }
    }

    [Fact]
    public async Task Me_context_requires_a_token()
    {
        var r = await api.CreateClient().GetAsync("/api/v1/me/context");
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Theory]
    [InlineData("emp.ana", "Employee")]
    [InlineData("emp.luis", "Employee")]
    [InlineData("mgr.marta", "Employee,Manager")]
    [InlineData("dir.pablo", "Employee,Manager")]
    [InlineData("hr.sofia", "Employee,Hr")]
    [InlineData("hr.global", "Employee,Hr")]
    [InlineData("hrmgr.carla", "Employee,Manager,Hr")]
    [InlineData("admin.hris", "Employee,AdminHris")]
    [InlineData("admin.mgr", "Employee,Manager,AdminHris")]
    public async Task Me_context_lists_the_combined_roles(string username, string expected)
    {
        var client = await api.ClientAsAsync(username);
        var context = await client.GetFromJsonAsync<MeContextResponse>("/api/v1/me/context", Json);

        Assert.Equal(expected.Split(','), context!.Roles);
        Assert.Contains(context.Permissions, p => p.Key == Permissions.InboxUse);
        Assert.False(string.IsNullOrEmpty(context.Employee.JobTitle));
    }

    [Fact]
    public async Task Widest_scope_wins_and_admin_has_no_private_data_access()
    {
        var carla = await (await api.ClientAsAsync("hrmgr.carla")).GetFromJsonAsync<MeContextResponse>("/api/v1/me/context", Json);
        Assert.Equal(ScopeKind.Org, carla!.Permissions.Single(p => p.Key == Permissions.EmployeeView).Scope);

        var marta = await (await api.ClientAsAsync("mgr.marta")).GetFromJsonAsync<MeContextResponse>("/api/v1/me/context", Json);
        Assert.Equal(ScopeKind.Team, marta!.Permissions.Single(p => p.Key == Permissions.EmployeeView).Scope);
        Assert.Equal(ScopeKind.Self, marta.Permissions.Single(p => p.Key == Permissions.EmployeeViewPrivate).Scope);

        var admin = await (await api.ClientAsAsync("admin.hris")).GetFromJsonAsync<MeContextResponse>("/api/v1/me/context", Json);
        Assert.Equal(ScopeKind.Self, admin!.Permissions.Single(p => p.Key == Permissions.EmployeeViewPrivate).Scope);
    }

    [Fact]
    public async Task Scopes_reach_the_right_people()
    {
        using var scope = api.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PeopleHubDbContext>();
        var access = scope.ServiceProvider.GetRequiredService<AccessService>();
        async Task<int> Id(string username) => await db.Users.Where(u => u.Username == username).Select(u => u.EmployeeId).SingleAsync();

        var (ana, luis, marta, pablo, sofia) = (await Id("emp.ana"), await Id("emp.luis"), await Id("mgr.marta"), await Id("dir.pablo"), await Id("hr.sofia"));
        var opsPerson = await Id("admin.mgr");

        var martaAccess = await access.GetAsync(marta, default);
        Assert.True(await access.CanAccessAsync(martaAccess, Permissions.EmployeeView, ana, default));
        Assert.False(await access.CanAccessAsync(martaAccess, Permissions.EmployeeView, luis, default));
        Assert.False(await access.CanAccessAsync(martaAccess, Permissions.EmployeeViewPrivate, ana, default));

        var pabloAccess = await access.GetAsync(pablo, default);
        Assert.True(await access.CanAccessAsync(pabloAccess, Permissions.EmployeeView, ana, default), "indirect report");

        // hr.sofia is Hr for Engineering and Operations only.
        var sofiaAccess = await access.GetAsync(sofia, default);
        Assert.True(await access.CanAccessAsync(sofiaAccess, Permissions.EmployeeViewPrivate, ana, default));
        Assert.True(await access.CanAccessAsync(sofiaAccess, Permissions.EmployeeViewPrivate, opsPerson, default));
        Assert.False(await access.CanAccessAsync(sofiaAccess, Permissions.EmployeeViewPrivate, luis, default));

        var inScope = await access.EmployeeIdsInScopeAsync(sofiaAccess, Permissions.EmployeeView, default);
        Assert.NotNull(inScope);
        Assert.Contains(ana, inScope);
        Assert.DoesNotContain(luis, inScope);
    }
}
