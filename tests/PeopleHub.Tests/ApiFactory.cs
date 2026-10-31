using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using PeopleHub.Api.Auth;
using PeopleHub.Core.Hcm;
using PeopleHub.Data.Seed;

namespace PeopleHub.Tests;

/// <summary>The API against the peoplehub-test database, freshly seeded once per test run.</summary>
public sealed class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Main", TestDb.Connection);
        builder.UseSetting("Jwt:Key", "test-signing-key-for-peoplehub-integration-tests-only-0123456789");
        builder.UseSetting("RateLimit:LoginPerMinute", "1000");
    }

    public async Task InitializeAsync()
    {
        using var scope = Services.CreateScope();
        var seeder = scope.ServiceProvider.GetRequiredService<DevSeeder>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<AppUser>>();
        await seeder.ResetAsync();
        await seeder.SeedAsync(p => hasher.HashPassword(null!, p));
    }

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    public async Task<HttpClient> ClientAsAsync(string username)
    {
        var client = CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/auth/login", new { username, password = DevSeeder.DevPassword });
        response.EnsureSuccessStatusCode();
        var login = await response.Content.ReadFromJsonAsync<LoginResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", login!.AccessToken);
        return client;
    }
}

[CollectionDefinition("Database")]
public sealed class DatabaseCollection : ICollectionFixture<ApiFactory>;
