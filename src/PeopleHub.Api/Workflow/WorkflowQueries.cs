using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Security;
using PeopleHub.Core.Security;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;

namespace PeopleHub.Api.Workflow;

/// <summary>Read side of the workflow: which tasks and processes a user may see, projected to DTOs.</summary>
public sealed class WorkflowQueries(PeopleHubDbContext db, AccessService accessService)
{
    /// <summary>Personal tasks plus role-pool tasks the user may act on (never their own requests).</summary>
    public async Task<IQueryable<BpTask>> VisibleTasksAsync(AccessContext access, CancellationToken ct)
    {
        var me = access.EmployeeId;
        var poolRoles = access.Roles.Where(r => r is Roles.Hr or Roles.AdminHris).ToList();
        var hrScope = access.Roles.Contains(Roles.Hr)
            ? await accessService.EmployeeIdsInScopeAsync(access, Permissions.HcmApprove, ct)
            : new HashSet<int>();
        var hrIds = hrScope?.ToList();

        return db.BpTasks.AsNoTracking().Where(t =>
            t.AssignedToEmployeeId == me
            || (t.AssignedToEmployeeId == null && t.AssignedRoleKey != null && poolRoles.Contains(t.AssignedRoleKey)
                && t.Instance!.InitiatedBy != me && t.Instance.SubjectEmployeeId != me
                && (t.AssignedRoleKey != Roles.Hr || hrIds == null || hrIds.Contains(t.Instance.SubjectEmployeeId))));
    }

    /// <summary>Processes visible for monitoring: subject in the monitor scope (null = all).</summary>
    public async Task<IQueryable<BpInstance>> MonitoredProcessesAsync(AccessContext access, CancellationToken ct)
    {
        var scope = await accessService.EmployeeIdsInScopeAsync(access, Permissions.ProcessMonitor, ct);
        var ids = scope?.ToList();
        var pay = access.Has(Permissions.CompView);
        var health = access.Has(Permissions.AbsenceManage);
        return db.BpInstances.AsNoTracking().Where(i => (ids == null || ids.Contains(i.SubjectEmployeeId))
            && (pay || !PayModules.Contains(i.Definition!.Module))
            && (health || i.Definition!.Key != BpDefinitions.Loa));
    }

    /// <summary>Modules whose processes carry pay data: monitors also need comp.view (Admin HRIS never sees them, D3).</summary>
    public static readonly string[] PayModules = ["comp", "pay"];

    /// <summary>Extra permission a monitor needs for processes with sensitive payloads (pay data, leave reasons).</summary>
    public static string? GuardOf(string module, string definitionKey) =>
        PayModules.Contains(module) ? Permissions.CompView
        : definitionKey == BpDefinitions.Loa ? Permissions.AbsenceManage
        : null;

    public IQueryable<TaskResponse> ProjectTasks(IQueryable<BpTask> tasks) =>
        tasks.Select(t => new TaskResponse(
            t.Id, t.InstanceId, t.Instance!.Definition!.Key, t.Instance.Definition.NameEn, t.Instance.Definition.NameEs,
            t.StepOrder, t.StepDefinition != null ? t.StepDefinition.NameEn : null, t.StepDefinition != null ? t.StepDefinition.NameEs : null,
            t.Kind, t.Status,
            t.Instance.SubjectEmployeeId,
            db.Employees.Where(e => e.Id == t.Instance.SubjectEmployeeId).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).First(),
            t.Instance.InitiatedBy,
            db.Employees.Where(e => e.Id == t.Instance.InitiatedBy).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).First(),
            t.AssignedToEmployeeId, t.AssignedRoleKey, t.DelegatedFromEmployeeId,
            t.Instance.EffectiveDate,
            new DateTimeOffset(t.CreatedAt, TimeSpan.Zero),
            t.DueAt == null ? null : new DateTimeOffset(t.DueAt.Value, TimeSpan.Zero),
            t.ActedAt == null ? null : new DateTimeOffset(t.ActedAt.Value, TimeSpan.Zero),
            t.Comment));

    public IQueryable<ProcessResponse> ProjectProcesses(IQueryable<BpInstance> instances) =>
        instances.Select(i => new ProcessResponse(
            i.Id, i.Definition!.Key, i.Definition.NameEn, i.Definition.NameEs, i.Status,
            i.SubjectEmployeeId,
            db.Employees.Where(e => e.Id == i.SubjectEmployeeId).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).First(),
            i.InitiatedBy,
            db.Employees.Where(e => e.Id == i.InitiatedBy).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).First(),
            i.EffectiveDate,
            new DateTimeOffset(i.StartedAt, TimeSpan.Zero),
            i.CompletedAt == null ? null : new DateTimeOffset(i.CompletedAt.Value, TimeSpan.Zero),
            i.CurrentStepOrder));

    public async Task<IReadOnlyList<BpEventResponse>> EventsAsync(int instanceId, CancellationToken ct)
    {
        var rows = await db.BpEvents.AsNoTracking().Where(e => e.InstanceId == instanceId).OrderBy(e => e.Id)
            .Select(e => new
            {
                e.Type,
                e.At,
                e.ActorId,
                ActorName = db.Employees.Where(x => x.Id == e.ActorId).Select(x => (x.PreferredName ?? x.LegalFirstName) + " " + x.LegalLastName).FirstOrDefault(),
                e.OnBehalfOfId,
                e.DataJson,
            })
            .ToListAsync(ct);

        return rows.Select(r => new BpEventResponse(r.Type, new DateTimeOffset(r.At, TimeSpan.Zero), r.ActorId, r.ActorName, r.OnBehalfOfId,
            r.DataJson is null ? null : JsonDocument.Parse(r.DataJson).RootElement.Clone())).ToList();
    }

    /// <summary>
    /// Initiator, anyone who has or had a task on it, or a monitor in scope. The subject alone does not see it
    /// (a pending termination or job change is not shown to the person before it is decided).
    /// </summary>
    public async Task<bool> CanSeeProcessAsync(AccessContext access, int instanceId, CancellationToken ct)
    {
        var me = access.EmployeeId;
        var instance = await db.BpInstances.AsNoTracking().Where(i => i.Id == instanceId)
            .Select(i => new { i.InitiatedBy, i.SubjectEmployeeId, i.Definition!.Module, i.Definition.Key }).SingleOrDefaultAsync(ct);
        if (instance is null)
        {
            return false;
        }

        if (instance.InitiatedBy == me
            || await db.BpTasks.AnyAsync(t => t.InstanceId == instanceId && (t.AssignedToEmployeeId == me || t.ActedBy == me), ct)
            || await (await VisibleTasksAsync(access, ct)).AnyAsync(t => t.InstanceId == instanceId, ct))
        {
            return true;
        }

        return await CanMonitorAsync(access, instance.SubjectEmployeeId, instance.Module, instance.Key, ct);
    }

    /// <summary>process.monitor on the subject; sensitive processes also need their guard permission on the subject.</summary>
    public async Task<bool> CanMonitorAsync(AccessContext access, int subjectEmployeeId, string module, string definitionKey, CancellationToken ct) =>
        await accessService.CanAccessAsync(access, Permissions.ProcessMonitor, subjectEmployeeId, ct)
        && (GuardOf(module, definitionKey) is not { } guard || await accessService.CanAccessAsync(access, guard, subjectEmployeeId, ct));
}
