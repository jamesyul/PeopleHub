using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using PeopleHub.Api.Absence;
using PeopleHub.Api.Admin;
using PeopleHub.Api.Auth;
using PeopleHub.Api.Hcm;
using PeopleHub.Api.Infrastructure;
using PeopleHub.Api.Me;
using PeopleHub.Api.Pay;
using PeopleHub.Api.Security;
using PeopleHub.Api.Talent;
using PeopleHub.Api.Time;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Absence;
using PeopleHub.Data.Hcm;
using PeopleHub.Data.Pay;
using PeopleHub.Data.Talent;
using PeopleHub.Data.Time;
using PeopleHub.Data.Workflow;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Data;
using PeopleHub.Data.Seed;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();
builder.Services.AddScoped<AuditInterceptor>();
builder.Services.AddDbContext<PeopleHubDbContext>((sp, options) => options
    .UseSqlServer(builder.Configuration.GetConnectionString("Main"), sql => sql.EnableRetryOnFailure())
    .AddInterceptors(sp.GetRequiredService<AuditInterceptor>()));
builder.Services.AddScoped<DevSeeder>();
builder.Services.AddSingleton<IPasswordHasher<AppUser>, PasswordHasher<AppUser>>();

builder.Services.AddMemoryCache();
builder.Services.AddScoped<AccessService>();
builder.Services.AddScoped<IPoolMembership, PoolMembership>();
builder.Services.AddScoped<IPasswordHashing, AspNetPasswordHashing>();
builder.Services.AddScoped<BpEngine>();
builder.Services.AddScoped<WorkflowQueries>();
builder.Services.AddScoped<HcmService>();
builder.Services.AddScoped<IBusinessProcessHandler, HireHandler>();
builder.Services.AddScoped<IBusinessProcessHandler, ChangeJobHandler>();
builder.Services.AddScoped<IBusinessProcessHandler, TerminateHandler>();
builder.Services.AddScoped<TimeService>();
builder.Services.AddScoped<AbsenceService>();
builder.Services.AddScoped<IBusinessProcessHandler, TimesheetHandler>();
builder.Services.AddScoped<IBusinessProcessHandler, TimeOffHandler>();
builder.Services.AddScoped<IBusinessProcessHandler, LoaHandler>();
builder.Services.AddScoped<PayService>();
builder.Services.AddScoped<IBusinessProcessHandler, BankAccountHandler>();
builder.Services.AddScoped<IBusinessProcessHandler, CompChangeHandler>();
builder.Services.AddScoped<TalentService>();
builder.Services.AddScoped<IBusinessProcessHandler, RequisitionHandler>();
if (!builder.Environment.IsEnvironment("Testing"))
{
    // Tests reset the database while the host runs; a background writer would race with them.
    builder.Services.AddHostedService<LoaActivationService>();
}

builder.Services.AddSingleton<TokenService>();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidIssuer = TokenService.Issuer,
        ValidAudience = TokenService.Issuer,
        IssuerSigningKey = TokenService.SigningKey(builder.Configuration),
        ClockSkew = TimeSpan.FromSeconds(30),
    };
});
builder.Services.AddAuthorization();
builder.Services.AddScoped<IAuthorizationHandler, PermissionHandler>();
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy("login", http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = builder.Configuration.GetValue("RateLimit:LoginPerMinute", 20),
            Window = TimeSpan.FromMinutes(1),
        }));
});
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
    .WithOrigins(builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? [])
    .AllowAnyHeader()
    .AllowAnyMethod()));

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddValidation();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddOpenApi();

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.Use(async (context, next) =>
{
    var headers = context.Response.Headers;
    headers.XContentTypeOptions = "nosniff";
    headers.XFrameOptions = "DENY";
    headers["Referrer-Policy"] = "no-referrer";
    await next();
});
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference();
    await SeedOnStartupAsync(app, reset: args.Contains("--seed"));
}

app.MapGet("/api/v1/health", () => TypedResults.Ok(new HealthResponse("ok")))
    .WithName("GetHealth")
    .WithTags("Ops")
    .WithSummary("Liveness check");

app.MapAuthEndpoints();
app.MapMeEndpoints();
app.MapWorkflowEndpoints();
app.MapHcmProcessEndpoints();
app.MapPeopleEndpoints();
app.MapAdminEndpoints();
app.MapTimeEndpoints();
app.MapAbsenceEndpoints();
app.MapPayEndpoints();
app.MapLearningEndpoints();
app.MapPerformanceEndpoints();
app.MapRecruitingEndpoints();
app.MapInsightsEndpoints();

app.Run();

static async Task SeedOnStartupAsync(WebApplication app, bool reset)
{
    using var scope = app.Services.CreateScope();
    var seeder = scope.ServiceProvider.GetRequiredService<DevSeeder>();
    var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<AppUser>>();
    if (reset)
    {
        await seeder.ResetAsync();
    }

    await seeder.SeedAsync(p => hasher.HashPassword(null!, p));
}

/// <summary>Health check result.</summary>
public sealed record HealthResponse(string Status);

public partial class Program;
