using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Security;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Security;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;
using PeopleHub.Data.Hcm;

namespace PeopleHub.Api.Hcm;

/// <summary>Start a hire. The person exists as PendingHire until HR approves.</summary>
public sealed record HireRequest
{
    [Required, MaxLength(100)] public required string LegalFirstName { get; init; }
    [Required, MaxLength(100)] public required string LegalLastName { get; init; }
    [MaxLength(100)] public string? PreferredName { get; init; }
    public required DateOnly BirthDate { get; init; }
    public required DateOnly HireDate { get; init; }
    public required int PositionId { get; init; }
    public required int SupervisoryOrgId { get; init; }
    public int? ManagerId { get; init; }
    public required int CostCenterId { get; init; }
    public required int LocationId { get; init; }
    public WorkerType WorkerType { get; init; } = WorkerType.Employee;
    [Range(0.1, 1.0)] public decimal Fte { get; init; } = 1m;
}

/// <summary>Start a job change effective on a date; null fields keep the current value.</summary>
public sealed record ChangeJobRequest
{
    public required DateOnly EffectiveDate { get; init; }
    public int? PositionId { get; init; }
    public int? SupervisoryOrgId { get; init; }
    public int? ManagerId { get; init; }
    public int? CostCenterId { get; init; }
    public int? LocationId { get; init; }
    [Range(0.1, 1.0)] public decimal? Fte { get; init; }
    [Required, MaxLength(40)] public required string ReasonCode { get; init; }
}

/// <summary>Start a termination; the date is the last working day.</summary>
public sealed record TerminateRequest
{
    public required DateOnly TerminationDate { get; init; }
    [Required, MaxLength(40)] public required string ReasonCode { get; init; }
}

public static class HcmProcessEndpoints
{
    public static void MapHcmProcessEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/employees").WithTags("HR processes");

        group.MapPost("/hire", Hire).RequirePermission(Permissions.HcmHire)
            .WithName("StartHire").WithSummary("Start a hire (HR); goes to HR approval then onboarding");
        group.MapPost("/{id:int}/change-job", ChangeJob).RequirePermission(Permissions.HcmChangeJob)
            .WithName("StartChangeJob").WithSummary("Start a job change (manager for team, HR for org)");
        group.MapPost("/{id:int}/terminate", Terminate).RequirePermission(Permissions.HcmTerminate)
            .WithName("StartTermination").WithSummary("Start a termination (HR)");
    }

    private static async Task<Created<ProcessResponse>> Hire(
        HireRequest r, HttpContext http, PeopleHubDbContext db, HcmService hcm, WorkflowQueries q, CancellationToken ct)
    {
        var access = http.Access();
        if (access.HrOrgIds is not null && !access.HrOrgIds.Contains(r.SupervisoryOrgId))
        {
            throw DomainException.Forbidden("hcm.org_out_of_scope");
        }

        var payload = new HirePayload(r.LegalFirstName, r.LegalLastName, r.PreferredName, r.BirthDate, r.HireDate,
            r.PositionId, r.SupervisoryOrgId, r.ManagerId, r.CostCenterId, r.LocationId, r.WorkerType, r.Fte);
        var instance = await InTransactionAsync(db, () => hcm.StartHireAsync(payload, access.EmployeeId, ct), ct);
        return await CreatedAsync(instance, db, q, ct);
    }

    private static async Task<Created<ProcessResponse>> ChangeJob(
        int id, ChangeJobRequest r, HttpContext http, PeopleHubDbContext db, AccessService access, HcmService hcm, WorkflowQueries q, CancellationToken ct)
    {
        await EnsureScopeAsync(http, access, Permissions.HcmChangeJob, id, ct);
        var payload = new ChangeJobPayload(r.PositionId, r.SupervisoryOrgId, r.ManagerId, r.CostCenterId, r.LocationId, r.Fte, r.ReasonCode);
        var instance = await InTransactionAsync(db, () => hcm.StartChangeJobAsync(id, r.EffectiveDate, payload, http.Access().EmployeeId, ct), ct);
        return await CreatedAsync(instance, db, q, ct);
    }

    private static async Task<Created<ProcessResponse>> Terminate(
        int id, TerminateRequest r, HttpContext http, PeopleHubDbContext db, AccessService access, HcmService hcm, WorkflowQueries q, CancellationToken ct)
    {
        await EnsureScopeAsync(http, access, Permissions.HcmTerminate, id, ct);
        var payload = new TerminatePayload(r.TerminationDate, r.ReasonCode);
        var instance = await InTransactionAsync(db, () => hcm.StartTerminateAsync(id, payload, http.Access().EmployeeId, ct), ct);
        return await CreatedAsync(instance, db, q, ct);
    }

    // Out of scope looks like "not found" so the API does not reveal who exists.
    private static async Task EnsureScopeAsync(HttpContext http, AccessService access, string permission, int employeeId, CancellationToken ct)
    {
        if (!await access.CanAccessAsync(http.Access(), permission, employeeId, ct) || employeeId == http.Access().EmployeeId)
        {
            throw DomainException.NotFound("hcm.employee_not_found");
        }
    }

    private static async Task<Created<ProcessResponse>> CreatedAsync(BpInstance instance, PeopleHubDbContext db, WorkflowQueries q, CancellationToken ct)
    {
        var dto = await q.ProjectProcesses(db.BpInstances.Where(i => i.Id == instance.Id)).SingleAsync(ct);
        return TypedResults.Created($"/api/v1/processes/{instance.Id}", dto);
    }

    /// <summary>Runs several saves atomically under the retrying execution strategy.</summary>
    public static Task<T> InTransactionAsync<T>(PeopleHubDbContext db, Func<Task<T>> work, CancellationToken ct) =>
        db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var result = await work();
            await tx.CommitAsync(ct);
            return result;
        });
}
