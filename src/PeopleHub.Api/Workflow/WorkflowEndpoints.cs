using System.Text.Json;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Security;
using PeopleHub.Core.Common;
using PeopleHub.Core.Security;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Api.Workflow;

public static class WorkflowEndpoints
{
    public static void MapWorkflowEndpoints(this WebApplication app)
    {
        var tasks = app.MapGroup("/api/v1/tasks").WithTags("Tasks").RequirePermission(Permissions.InboxUse);
        tasks.MapGet("/", ListTasks).WithName("ListTasks")
            .WithSummary("My inbox: pending tasks (status=Pending, default) or tasks I acted on (status=Archive)");
        tasks.MapGet("/count", Count).WithName("GetInboxCount").WithSummary("Pending tasks and unread notifications");
        tasks.MapGet("/{id:int}", GetTask).WithName("GetTask").WithSummary("A task with its process, payload and timeline");
        tasks.MapPost("/{id:int}/approve", (int id, TaskActionRequest r, HttpContext h, BpEngine e, CancellationToken ct) => Act(id, BpAction.Approve, r, h, e, ct))
            .WithName("ApproveTask").WithSummary("Approve an approval task");
        tasks.MapPost("/{id:int}/deny", (int id, TaskActionRequest r, HttpContext h, BpEngine e, CancellationToken ct) => Act(id, BpAction.Deny, r, h, e, ct))
            .WithName("DenyTask").WithSummary("Deny (comment required); ends the process");
        tasks.MapPost("/{id:int}/send-back", (int id, TaskActionRequest r, HttpContext h, BpEngine e, CancellationToken ct) => Act(id, BpAction.SendBack, r, h, e, ct))
            .WithName("SendBackTask").WithSummary("Send back to the initiator (comment required)");
        tasks.MapPost("/{id:int}/done", (int id, TaskActionRequest r, HttpContext h, BpEngine e, CancellationToken ct) => Act(id, BpAction.Done, r, h, e, ct))
            .WithName("CompleteTask").WithSummary("Mark a to-do done (also resubmits after a send back)");
        tasks.MapPost("/batch", Batch).WithName("BatchTasks").WithSummary("Same action on several tasks; per-item results");
        tasks.MapPost("/{id:int}/reassign", Reassign).WithName("ReassignTask")
            .WithSummary("Move a pending task to another person (process monitors)");

        var processes = app.MapGroup("/api/v1/processes").WithTags("Processes").RequirePermission(Permissions.InboxUse);
        processes.MapGet("/", ListProcesses).WithName("ListProcesses")
            .WithSummary("mine=true: processes I started; otherwise processes I monitor (process.monitor)");
        processes.MapGet("/{id:int}", GetProcess).WithName("GetProcess").WithSummary("Process detail with tasks and timeline");
        processes.MapPost("/{id:int}/cancel", Cancel).WithName("CancelProcess").WithSummary("Cancel an in-progress process");

        app.MapGet("/api/v1/bp/definitions", Definitions).WithTags("Processes").WithName("ListProcessDefinitions")
            .WithSummary("Process definitions and steps (read-only in F1)").RequirePermission(Permissions.InboxUse);

        var delegations = app.MapGroup("/api/v1/delegations").WithTags("Delegations").RequirePermission(Permissions.InboxUse);
        delegations.MapGet("/", ListDelegations).WithName("ListDelegations").WithSummary("Delegations I gave and received");
        delegations.MapPost("/", CreateDelegation).WithName("CreateDelegation").WithSummary("Delegate my tasks for a period");
        delegations.MapDelete("/{id:int}", EndDelegation).WithName("EndDelegation").WithSummary("End one of my delegations");

        var notifications = app.MapGroup("/api/v1/notifications").WithTags("Notifications").RequirePermission(Permissions.InboxUse);
        notifications.MapGet("/", ListNotifications).WithName("ListNotifications").WithSummary("My latest notifications");
        notifications.MapPost("/{id:int}/read", ReadOne).WithName("ReadNotification").WithSummary("Mark one as read");
        notifications.MapPost("/read-all", ReadAll).WithName("ReadAllNotifications").WithSummary("Mark all as read");
    }

    private static async Task<Ok<List<TaskResponse>>> ListTasks(
        HttpContext http, WorkflowQueries q, PeopleHubDbContext db, string? status, string? definition, CancellationToken ct)
    {
        var access = http.Access();
        IQueryable<BpTask> query;
        if (string.Equals(status, "Archive", StringComparison.OrdinalIgnoreCase))
        {
            query = db.BpTasks.AsNoTracking().Where(t => t.ActedBy == access.EmployeeId && t.Status != BpTaskStatus.Pending);
        }
        else
        {
            query = (await q.VisibleTasksAsync(access, ct))
                .Where(t => t.Status == BpTaskStatus.Pending && t.Instance!.Status == InstanceStatus.InProgress);
        }

        if (!string.IsNullOrEmpty(definition))
        {
            query = query.Where(t => t.Instance!.Definition!.Key == definition);
        }

        return TypedResults.Ok(await q.ProjectTasks(query.OrderByDescending(t => t.Id).Take(200)).ToListAsync(ct));
    }

    private static async Task<Ok<InboxCountResponse>> Count(HttpContext http, WorkflowQueries q, PeopleHubDbContext db, CancellationToken ct)
    {
        var access = http.Access();
        var pending = await (await q.VisibleTasksAsync(access, ct))
            .CountAsync(t => t.Status == BpTaskStatus.Pending && t.Instance!.Status == InstanceStatus.InProgress, ct);
        var unread = await db.Notifications.CountAsync(n => n.RecipientId == access.EmployeeId && n.ReadAt == null, ct);
        return TypedResults.Ok(new InboxCountResponse(pending, unread));
    }

    private static async Task<Results<Ok<ProcessDetailResponse>, NotFound>> GetTask(
        int id, HttpContext http, WorkflowQueries q, PeopleHubDbContext db, AccessService access, CancellationToken ct)
    {
        var instanceId = await db.BpTasks.Where(t => t.Id == id).Select(t => (int?)t.InstanceId).SingleOrDefaultAsync(ct);
        return instanceId is null ? TypedResults.NotFound() : await GetProcess(instanceId.Value, http, q, db, access, ct);
    }

    private static async Task<NoContent> Act(int id, BpAction action, TaskActionRequest request, HttpContext http, BpEngine engine, CancellationToken ct)
    {
        await engine.ActAsync(id, http.Access().EmployeeId, action, request.Comment, ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<List<BatchItemResponse>>> Batch(BatchActionRequest request, HttpContext http, BpEngine engine, CancellationToken ct)
    {
        var results = await engine.BatchAsync(request.TaskIds, http.Access().EmployeeId, request.Action, request.Comment, ct);
        return TypedResults.Ok(results.Select(r => new BatchItemResponse(r.TaskId, r.Ok, r.Code)).ToList());
    }

    private static async Task<NoContent> Reassign(
        int id, ReassignRequest request, HttpContext http, PeopleHubDbContext db, WorkflowQueries q, AccessService access, BpEngine engine, CancellationToken ct)
    {
        var subject = await db.BpTasks.Where(t => t.Id == id).Select(t => new { t.Instance!.SubjectEmployeeId, t.Instance.Definition!.Module, t.Instance.Definition.Key }).SingleOrDefaultAsync(ct)
            ?? throw DomainException.NotFound("bp.task_not_found");
        if (!await q.CanMonitorAsync(http.Access(), subject.SubjectEmployeeId, subject.Module, subject.Key, ct))
        {
            throw DomainException.Forbidden();
        }

        if (!await db.Employees.AnyAsync(e => e.Id == request.EmployeeId, ct))
        {
            throw DomainException.NotFound("hcm.employee_not_found");
        }

        // A task with pay data or a leave reason may only go to someone allowed to read it.
        if (WorkflowQueries.GuardOf(subject.Module, subject.Key) is { } guard
            && !await access.CanAccessAsync(await access.GetAsync(request.EmployeeId, ct), guard, subject.SubjectEmployeeId, ct))
        {
            throw DomainException.Forbidden("bp.reassign_not_allowed");
        }

        await engine.ReassignAsync(id, request.EmployeeId, http.Access().EmployeeId, ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<List<ProcessResponse>>> ListProcesses(
        HttpContext http, WorkflowQueries q, PeopleHubDbContext db, bool? mine, InstanceStatus? status, CancellationToken ct)
    {
        var access = http.Access();
        IQueryable<BpInstance> query;
        if (mine ?? true)
        {
            query = db.BpInstances.AsNoTracking().Where(i => i.InitiatedBy == access.EmployeeId);
        }
        else
        {
            if (!access.Has(Permissions.ProcessMonitor))
            {
                throw DomainException.Forbidden();
            }

            query = await q.MonitoredProcessesAsync(access, ct);
        }

        if (status is not null)
        {
            query = query.Where(i => i.Status == status);
        }

        return TypedResults.Ok(await q.ProjectProcesses(query.OrderByDescending(i => i.Id).Take(200)).ToListAsync(ct));
    }

    private static async Task<Results<Ok<ProcessDetailResponse>, NotFound>> GetProcess(
        int id, HttpContext http, WorkflowQueries q, PeopleHubDbContext db, AccessService accessService, CancellationToken ct)
    {
        var access = http.Access();
        if (!await q.CanSeeProcessAsync(access, id, ct))
        {
            return TypedResults.NotFound();
        }

        var process = await q.ProjectProcesses(db.BpInstances.Where(i => i.Id == id)).SingleAsync(ct);
        var (payload, module, key) = await db.BpInstances.Where(i => i.Id == id).Select(i => new Tuple<string, string, string>(i.PayloadJson, i.Definition!.Module, i.Definition.Key)).SingleAsync(ct);
        var taskRows = await q.ProjectTasks(db.BpTasks.Where(t => t.InstanceId == id).OrderBy(t => t.Id)).ToListAsync(ct);
        var canCancel = process.Status == InstanceStatus.InProgress
            && (process.InitiatedBy == access.EmployeeId
                || await q.CanMonitorAsync(access, process.SubjectEmployeeId, module, key, ct));

        return TypedResults.Ok(new ProcessDetailResponse(
            process, JsonDocument.Parse(payload).RootElement.Clone(), taskRows, await q.EventsAsync(id, ct), canCancel));
    }

    private static async Task<NoContent> Cancel(
        int id, HttpContext http, PeopleHubDbContext db, WorkflowQueries q, BpEngine engine, CancellationToken ct)
    {
        var subject = await db.BpInstances.Where(i => i.Id == id).Select(i => new { i.SubjectEmployeeId, i.Definition!.Module, i.Definition.Key }).SingleOrDefaultAsync(ct)
            ?? throw DomainException.NotFound("bp.instance_not_found");
        var isMonitor = await q.CanMonitorAsync(http.Access(), subject.SubjectEmployeeId, subject.Module, subject.Key, ct);
        await engine.CancelAsync(id, http.Access().EmployeeId, isMonitor, ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<List<BpDefinitionResponse>>> Definitions(PeopleHubDbContext db, CancellationToken ct) =>
        TypedResults.Ok(await db.BpDefinitions.AsNoTracking().OrderBy(d => d.Key)
            .Select(d => new BpDefinitionResponse(d.Key, d.Module, d.NameEn, d.NameEs, d.IsActive,
                d.Steps.OrderBy(s => s.Order)
                    .Select(s => new BpStepResponse(s.Order, s.Key, s.NameEn, s.NameEs, s.Kind, s.AssigneeRule, s.AssigneeParam, s.DueInDays))
                    .ToList()))
            .ToListAsync(ct));

    private static async Task<Ok<List<DelegationResponse>>> ListDelegations(HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        return TypedResults.Ok(await db.BpDelegations.AsNoTracking()
            .Where(d => d.DelegatorId == me || d.DelegateId == me)
            .OrderByDescending(d => d.Id)
            .Select(d => new DelegationResponse(d.Id, d.DelegatorId,
                db.Employees.Where(e => e.Id == d.DelegatorId).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).First(),
                d.DelegateId,
                db.Employees.Where(e => e.Id == d.DelegateId).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).First(),
                d.FromDate, d.ToDate, d.DefinitionKey, d.IsActive))
            .ToListAsync(ct));
    }

    private static async Task<Created<DelegationResponse>> CreateDelegation(
        CreateDelegationRequest request, HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        if (request.DelegateId == me)
        {
            throw new DomainException("delegation.self");
        }

        if (request.ToDate < request.FromDate)
        {
            throw new DomainException("delegation.invalid_range");
        }

        if (!await db.Users.AnyAsync(u => u.EmployeeId == request.DelegateId && u.IsActive, ct))
        {
            throw new DomainException("delegation.delegate_not_active");
        }

        var delegation = new BpDelegation
        {
            DelegatorId = me,
            DelegateId = request.DelegateId,
            FromDate = request.FromDate,
            ToDate = request.ToDate,
            DefinitionKey = request.DefinitionKey,
        };
        db.BpDelegations.Add(delegation);
        await db.SaveChangesAsync(ct);

        var names = await db.Employees.Where(e => e.Id == me || e.Id == request.DelegateId)
            .Select(e => new { e.Id, Name = (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName }).ToListAsync(ct);
        return TypedResults.Created($"/api/v1/delegations/{delegation.Id}", new DelegationResponse(
            delegation.Id, me, names.Single(n => n.Id == me).Name, request.DelegateId, names.Single(n => n.Id == request.DelegateId).Name,
            delegation.FromDate, delegation.ToDate, delegation.DefinitionKey, true));
    }

    private static async Task<Results<NoContent, NotFound>> EndDelegation(int id, HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var delegation = await db.BpDelegations.SingleOrDefaultAsync(d => d.Id == id && d.DelegatorId == http.Access().EmployeeId, ct);
        if (delegation is null)
        {
            return TypedResults.NotFound();
        }

        delegation.IsActive = false;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<List<NotificationResponse>>> ListNotifications(HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var rows = await db.Notifications.AsNoTracking()
            .Where(n => n.RecipientId == http.Access().EmployeeId)
            .OrderByDescending(n => n.Id).Take(50)
            .ToListAsync(ct);
        return TypedResults.Ok(rows.Select(n => new NotificationResponse(n.Id, n.Type, n.TitleKey,
            n.ParamsJson is null ? null : JsonDocument.Parse(n.ParamsJson).RootElement.Clone(), n.Link,
            new DateTimeOffset(n.CreatedAt, TimeSpan.Zero), n.ReadAt is null ? null : new DateTimeOffset(n.ReadAt.Value, TimeSpan.Zero))).ToList());
    }

    private static async Task<NoContent> ReadOne(int id, HttpContext http, PeopleHubDbContext db, TimeProvider clock, CancellationToken ct)
    {
        await db.Notifications.Where(n => n.Id == id && n.RecipientId == http.Access().EmployeeId && n.ReadAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.ReadAt, clock.GetUtcNow().UtcDateTime), ct);
        return TypedResults.NoContent();
    }

    private static async Task<NoContent> ReadAll(HttpContext http, PeopleHubDbContext db, TimeProvider clock, CancellationToken ct)
    {
        await db.Notifications.Where(n => n.RecipientId == http.Access().EmployeeId && n.ReadAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.ReadAt, clock.GetUtcNow().UtcDateTime), ct);
        return TypedResults.NoContent();
    }
}
