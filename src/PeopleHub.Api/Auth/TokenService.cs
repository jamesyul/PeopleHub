using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using PeopleHub.Api.Infrastructure;

namespace PeopleHub.Api.Auth;

/// <summary>Issues the MVP's self-signed JWT. Only the user id and employee id go in the token, never roles.</summary>
public sealed class TokenService(IConfiguration config, TimeProvider clock)
{
    public const string Issuer = "peoplehub-dev";
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(60);

    public static SymmetricSecurityKey SigningKey(IConfiguration config) =>
        new(Encoding.UTF8.GetBytes(config["Jwt:Key"] ?? throw new InvalidOperationException("Jwt:Key is not configured (dotnet user-secrets).")));

    public (string Token, DateTimeOffset ExpiresAt) Issue(int userId, int employeeId)
    {
        var now = clock.GetUtcNow();
        var expires = now.Add(Lifetime);
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = Issuer,
            IssuedAt = now.UtcDateTime,
            NotBefore = now.UtcDateTime,
            Expires = expires.UtcDateTime,
            Subject = new ClaimsIdentity(
            [
                new Claim(JwtRegisteredClaimNames.Sub, userId.ToString()),
                new Claim(HttpCurrentUser.EmployeeIdClaim, employeeId.ToString()),
            ]),
            SigningCredentials = new SigningCredentials(SigningKey(config), SecurityAlgorithms.HmacSha256),
        });
        return (token, expires);
    }
}
