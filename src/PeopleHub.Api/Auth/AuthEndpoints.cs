using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Infrastructure;
using PeopleHub.Api.Security;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Data;

namespace PeopleHub.Api.Auth;

/// <summary>Credentials for the MVP login.</summary>
public sealed record LoginRequest
{
    [Required, MaxLength(100)]
    public required string Username { get; init; }

    [Required, MaxLength(200)]
    public required string Password { get; init; }
}

/// <summary>Bearer token for the API.</summary>
public sealed record LoginResponse(string AccessToken, DateTimeOffset ExpiresAt);

/// <summary>Password change for the signed-in user.</summary>
public sealed record ChangePasswordRequest
{
    [Required, MaxLength(200)]
    public required string CurrentPassword { get; init; }

    [Required, MinLength(10), MaxLength(200)]
    public required string NewPassword { get; init; }
}

/// <summary>A seeded test account shown on the login page in Development.</summary>
public sealed record TestUserResponse(string Username, string DisplayName, IReadOnlyList<string> Roles);

public static class AuthEndpoints
{
    public const int MaxFailedAttempts = 5;
    public static readonly TimeSpan LockoutFor = TimeSpan.FromMinutes(15);

    public static readonly string[] TestUsernames =
        ["emp.ana", "emp.luis", "mgr.marta", "dir.pablo", "hr.sofia", "hr.global", "hrmgr.carla", "admin.hris", "admin.mgr", "new.joiner", "term.user"];

    public static void MapAuthEndpoints(this WebApplication app)
    {
        var auth = app.MapGroup("/api/v1/auth").WithTags("Auth");

        auth.MapPost("/login", Login)
            .WithName("Login")
            .WithSummary("Sign in with username and password")
            .WithDescription("Returns a 60-minute bearer token. 401 auth.invalid_credentials, 423 auth.locked after 5 failures.")
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status423Locked)
            .RequireRateLimiting("login");

        auth.MapPost("/change-password", ChangePassword)
            .WithName("ChangePassword")
            .WithSummary("Change the signed-in user's password")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .RequireAuthorization();

        if (app.Environment.IsDevelopment())
        {
            app.MapGet("/api/v1/dev/test-users", TestUsers)
                .WithName("GetTestUsers")
                .WithTags("Dev")
                .WithSummary("Seeded test accounts (Development only)");
        }
    }

    private static async Task<Ok<LoginResponse>> Login(
        LoginRequest request, PeopleHubDbContext db, IPasswordHasher<AppUser> hasher, TokenService tokens,
        TimeProvider clock, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var today = DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Username == request.Username, ct);

        // A termination dated in the past blocks sign-in even before any job flips the account.
        if (user is null || !user.IsActive
            || await db.Employees.AnyAsync(e => e.Id == user.EmployeeId && e.TerminationDate < today, ct))
        {
            throw new DomainException("auth.invalid_credentials", StatusCodes.Status401Unauthorized);
        }

        if (user.LockedUntil > now)
        {
            throw new DomainException("auth.locked", StatusCodes.Status423Locked);
        }

        if (hasher.VerifyHashedPassword(user, user.PasswordHash, request.Password) == PasswordVerificationResult.Failed)
        {
            user.FailedCount++;
            if (user.FailedCount >= MaxFailedAttempts)
            {
                user.LockedUntil = now.Add(LockoutFor);
                user.FailedCount = 0;
            }

            await db.SaveChangesAsync(ct);
            throw new DomainException(user.LockedUntil > now ? "auth.locked" : "auth.invalid_credentials",
                user.LockedUntil > now ? StatusCodes.Status423Locked : StatusCodes.Status401Unauthorized);
        }

        if (user.FailedCount > 0 || user.LockedUntil is not null)
        {
            user.FailedCount = 0;
            user.LockedUntil = null;
            await db.SaveChangesAsync(ct);
        }

        var (token, expires) = tokens.Issue(user.Id, user.EmployeeId);
        return TypedResults.Ok(new LoginResponse(token, expires));
    }

    private static async Task<NoContent> ChangePassword(
        ChangePasswordRequest request, ICurrentUser me, PeopleHubDbContext db, IPasswordHasher<AppUser> hasher, CancellationToken ct)
    {
        var user = await db.Users.SingleAsync(u => u.EmployeeId == me.EmployeeId, ct);
        if (hasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword) == PasswordVerificationResult.Failed)
        {
            throw new DomainException("auth.wrong_password");
        }

        user.PasswordHash = hasher.HashPassword(user, request.NewPassword);
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<List<TestUserResponse>>> TestUsers(PeopleHubDbContext db, AccessService access, CancellationToken ct)
    {
        var users = await db.Users.AsNoTracking()
            .Where(u => TestUsernames.Contains(u.Username))
            .Select(u => new { u.Username, u.EmployeeId, u.Employee!.PreferredName, u.Employee.LegalFirstName, u.Employee.LegalLastName })
            .ToListAsync(ct);

        var result = new List<TestUserResponse>();
        foreach (var name in TestUsernames)
        {
            var u = users.SingleOrDefault(x => x.Username == name);
            if (u is null)
            {
                continue;
            }

            var roles = (await access.GetAsync(u.EmployeeId, ct)).Roles;
            result.Add(new TestUserResponse(u.Username, $"{u.PreferredName ?? u.LegalFirstName} {u.LegalLastName}", roles));
        }

        return TypedResults.Ok(result);
    }
}
