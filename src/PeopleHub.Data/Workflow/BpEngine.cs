using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Core.Workflow;

namespace PeopleHub.Data.Workflow;

/// <summary>Answers "may this person act on a role pool task for this subject?" (implemented with the scope rules).</summary>
public interface IPoolMembership
{
    Task<bool> CanActAsync(int actorId, string roleKey, int subjectEmployeeId, CancellationToken ct);
}

/// <summary>Result of one item in a batch action.</summary>
public sealed record BatchItemResult(int TaskId, bool Ok, string? Code);

/// <summary>
/// The one generic approval engine. Modules start instances and react through <see cref="IBusinessProcessHandler"/>;
/// the engine knows nothing about module tables. Each action is a single SaveChanges (atomic with the handler).
/// </summary>
public sealed class BpEngine(
    PeopleHubDbContext db, IEnumerable<IBusinessProcessHandler> handlers, IPoolMembership pools, TimeProvider clock)
{
    private DateTime Now => clock.GetUtcNow().UtcDateTime;
    private DateOnly Today => DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

    public async Task<BpInstance> StartAsync(
        string definitionKey, string subjectType, int subjectId, int subjectEmployeeId, int initiatorId,
        DateOnly effectiveDate, object payload, CancellationToken ct)
    {
        var definition = await db.BpDefinitions.Include(d => d.Steps)
            .SingleOrDefaultAsync(d => d.Key == definitionKey && d.IsActive, ct)
            ?? throw DomainException.NotFound("bp.definition_not_found");

        var instance = new BpInstance
        {
            Definition = definition,
            DefinitionId = definition.Id,
            SubjectType = subjectType,
            SubjectId = subjectId,
            SubjectEmployeeId = subjectEmployeeId,
            InitiatedBy = initiatorId,
            EffectiveDate = effectiveDate,
            Status = InstanceStatus.InProgress,
            PayloadJson = JsonSerializer.Serialize(payload, BpJson.Options),
            StartedAt = Now,
        };
        db.BpInstances.Add(instance);
        AddEvent(instance, BpEventType.Started, initiatorId);

        await AdvanceAsync(instance, fromOrder: 1, initiatorId, ct);
        await db.SaveChangesAsync(ct);
        return instance;
    }

    public async Task ActAsync(int taskId, int actorId, BpAction action, string? comment, CancellationToken ct)
    {
        var task = await db.BpTasks
            .Include(t => t.Instance!).ThenInclude(i => i.Definition!).ThenInclude(d => d.Steps)
            .SingleOrDefaultAsync(t => t.Id == taskId, ct)
            ?? throw DomainException.NotFound("bp.task_not_found");
        var instance = task.Instance!;

        if (task.Status != BpTaskStatus.Pending || instance.Status != InstanceStatus.InProgress)
        {
            throw DomainException.Conflict("bp.task_not_pending");
        }

        await EnsureCanActAsync(task, instance, actorId, ct);

        if (action is BpAction.Deny or BpAction.SendBack && string.IsNullOrWhiteSpace(comment))
        {
            throw new DomainException("bp.comment_required");
        }

        var valid = (task.Kind, action) switch
        {
            (StepKind.Approval, BpAction.Approve or BpAction.Deny or BpAction.SendBack) => true,
            (StepKind.Todo, BpAction.Done) => true,
            _ => false,
        };
        if (!valid)
        {
            throw new DomainException("bp.invalid_action");
        }

        task.ActedBy = actorId;
        task.ActedAt = Now;
        task.Comment = comment;
        var handler = HandlerFor(instance);

        switch (action)
        {
            case BpAction.Approve or BpAction.Done:
                task.Status = action == BpAction.Approve ? BpTaskStatus.Approved : BpTaskStatus.Done;
                CloseSiblings(instance, task);
                var resubmitted = task.StepOrder == 0;
                AddEvent(instance, resubmitted ? BpEventType.Resubmitted : BpEventType.Approved, actorId, task.DelegatedFromEmployeeId, new { task.StepOrder, comment });
                if (resubmitted)
                {
                    await handler.OnResubmittedAsync(instance, ct);
                }

                await AdvanceAsync(instance, resubmitted ? 1 : task.StepOrder + 1, actorId, ct);
                break;

            case BpAction.Deny:
                task.Status = BpTaskStatus.Denied;
                CloseSiblings(instance, task);
                instance.Status = InstanceStatus.Denied;
                instance.CompletedAt = Now;
                AddEvent(instance, BpEventType.Denied, actorId, task.DelegatedFromEmployeeId, new { comment });
                Notify(instance.InitiatedBy, "bp.denied", instance);
                await handler.OnDeniedAsync(instance, ct);
                break;

            case BpAction.SendBack:
                task.Status = BpTaskStatus.SentBack;
                CloseSiblings(instance, task);
                instance.CurrentStepOrder = 0;
                AddEvent(instance, BpEventType.SentBack, actorId, task.DelegatedFromEmployeeId, new { comment });
                AddTask(instance, null, 0, StepKind.Todo, instance.InitiatedBy, null, null);
                await handler.OnSentBackAsync(instance, ct);
                break;
        }

        await db.SaveChangesAsync(ct);
    }

    /// <summary>Runs each action on its own; partial success is normal.</summary>
    public async Task<IReadOnlyList<BatchItemResult>> BatchAsync(
        IReadOnlyList<int> taskIds, int actorId, BpAction action, string? comment, CancellationToken ct)
    {
        var results = new List<BatchItemResult>();
        foreach (var id in taskIds.Distinct())
        {
            try
            {
                await ActAsync(id, actorId, action, comment, ct);
                results.Add(new BatchItemResult(id, true, null));
            }
            catch (DomainException e)
            {
                results.Add(new BatchItemResult(id, false, e.Code));
            }
            catch (DbUpdateConcurrencyException)
            {
                results.Add(new BatchItemResult(id, false, "concurrency.conflict"));
            }
            catch (InvalidOperationException e) when (e.Message.Contains('.') && !e.Message.Contains(' '))
            {
                results.Add(new BatchItemResult(id, false, e.Message));
            }
            finally
            {
                db.ChangeTracker.Clear();
            }
        }

        return results;
    }

    /// <summary>Cancels an in-progress instance. <paramref name="isMonitor"/>: caller holds process.monitor for the subject.</summary>
    public async Task CancelAsync(int instanceId, int actorId, bool isMonitor, CancellationToken ct)
    {
        var instance = await db.BpInstances.Include(i => i.Tasks).Include(i => i.Definition)
            .SingleOrDefaultAsync(i => i.Id == instanceId, ct)
            ?? throw DomainException.NotFound("bp.instance_not_found");

        if (instance.InitiatedBy != actorId && !isMonitor)
        {
            throw DomainException.Forbidden();
        }

        if (instance.Status != InstanceStatus.InProgress)
        {
            throw DomainException.Conflict("bp.instance_not_in_progress");
        }

        instance.Status = InstanceStatus.Cancelled;
        instance.CompletedAt = Now;
        foreach (var t in instance.Tasks.Where(t => t.Status == BpTaskStatus.Pending))
        {
            t.Status = BpTaskStatus.Cancelled;
        }

        AddEvent(instance, BpEventType.Cancelled, actorId);
        await HandlerFor(instance).OnCancelledAsync(instance, ct);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Moves a pending task to another person (process monitors only; checked by the caller).</summary>
    public async Task ReassignAsync(int taskId, int newAssigneeId, int actorId, CancellationToken ct)
    {
        var task = await db.BpTasks.Include(t => t.Instance!).ThenInclude(i => i.Definition).SingleOrDefaultAsync(t => t.Id == taskId, ct)
            ?? throw DomainException.NotFound("bp.task_not_found");
        if (task.Status != BpTaskStatus.Pending)
        {
            throw DomainException.Conflict("bp.task_not_pending");
        }

        if (newAssigneeId == task.Instance!.InitiatedBy || newAssigneeId == task.Instance.SubjectEmployeeId)
        {
            throw new DomainException("bp.self_approval");
        }

        var from = task.AssignedToEmployeeId;
        task.AssignedToEmployeeId = newAssigneeId;
        task.AssignedRoleKey = null;
        task.DelegatedFromEmployeeId = null;
        AddEvent(task.Instance, BpEventType.Reassigned, actorId, null, new { task.StepOrder, from, to = newAssigneeId });
        Notify(newAssigneeId, "bp.task_assigned", task.Instance);
        await db.SaveChangesAsync(ct);
    }

    private async Task EnsureCanActAsync(BpTask task, BpInstance instance, int actorId, CancellationToken ct)
    {
        if (task.AssignedToEmployeeId is { } assignee)
        {
            if (assignee != actorId)
            {
                throw DomainException.Forbidden("bp.not_assignee");
            }

            // Only the "fix and resubmit" step (0) belongs to the initiator; no one approves their own or their own data.
            if (task.StepOrder != 0 && (actorId == instance.InitiatedBy || actorId == instance.SubjectEmployeeId))
            {
                throw DomainException.Forbidden("bp.self_approval");
            }

            return;
        }

        // Role pool: any holder in scope, but never the initiator or the subject (no self-approval).
        if (actorId == instance.InitiatedBy || actorId == instance.SubjectEmployeeId)
        {
            throw DomainException.Forbidden("bp.self_approval");
        }

        if (!await pools.CanActAsync(actorId, task.AssignedRoleKey!, instance.SubjectEmployeeId, ct))
        {
            throw DomainException.Forbidden("bp.not_assignee");
        }
    }

    /// <summary>Creates tasks for the first applicable step from <paramref name="fromOrder"/>, or completes the instance.</summary>
    private async Task AdvanceAsync(BpInstance instance, int fromOrder, int actorId, CancellationToken ct)
    {
        foreach (var step in instance.Definition!.Steps.Where(s => s.Order >= fromOrder).OrderBy(s => s.Order))
        {
            var (assignee, role) = await ResolveAsync(step, instance, ct);
            if (assignee is not null && step.SkipIfSamePerson
                && (assignee == instance.InitiatedBy || assignee == instance.SubjectEmployeeId))
            {
                AddEvent(instance, BpEventType.Skipped, null, null, new { step.Order, reason = "same_person" });
                continue;
            }

            instance.CurrentStepOrder = step.Order;
            var dueAt = step.DueInDays is { } d ? Now.AddDays(d) : (DateTime?)null;
            if (assignee is not null)
            {
                var (target, delegatedFrom) = step.AllowDelegation
                    ? await ApplyDelegationAsync(assignee.Value, instance, ct)
                    : (assignee.Value, null);
                AddTask(instance, step, step.Order, step.Kind, target, null, dueAt, delegatedFrom);
                if (delegatedFrom is not null)
                {
                    AddEvent(instance, BpEventType.Delegated, null, delegatedFrom, new { step.Order, to = target });
                }
            }
            else
            {
                AddTask(instance, step, step.Order, step.Kind, null, role, dueAt);
            }

            AddEvent(instance, BpEventType.StepAssigned, null, null, new { step.Order, assignee, role });
            return;
        }

        instance.Status = InstanceStatus.Completed;
        instance.CompletedAt = Now;
        AddEvent(instance, BpEventType.Completed, actorId);
        Notify(instance.InitiatedBy, "bp.completed", instance);
        await HandlerFor(instance).OnCompletedAsync(instance, ct);
    }

    /// <summary>Resolves a step to one person, or to a role pool. No manager found falls back to the Hr pool.</summary>
    private async Task<(int? Assignee, string? Role)> ResolveAsync(BpStepDefinition step, BpInstance instance, CancellationToken ct)
    {
        int? person = step.AssigneeRule switch
        {
            AssigneeRule.InitiatorManager => await ManagerOfAsync(instance.InitiatedBy, ct),
            AssigneeRule.SubjectManager => await ManagerOfAsync(instance.SubjectEmployeeId, ct),
            AssigneeRule.ManagerOfManager => await ManagerOfAsync(await ManagerOfAsync(instance.InitiatedBy, ct), ct),
            AssigneeRule.Employee => int.TryParse(step.AssigneeParam, out var id) ? id : null,
            AssigneeRule.Initiator => instance.InitiatedBy,
            _ => null,
        };

        if (step.AssigneeRule is AssigneeRule.RoleInScope or AssigneeRule.SpecificRole)
        {
            return (null, step.AssigneeParam);
        }

        return person is null ? (null, Core.Security.Roles.Hr) : (person, null);
    }

    private async Task<int?> ManagerOfAsync(int? employeeId, CancellationToken ct) =>
        employeeId is null ? null : await db.Assignments.AsNoTracking().AsOf(Today)
            .Where(a => a.EmployeeId == employeeId)
            .Select(a => a.ManagerId)
            .FirstOrDefaultAsync(ct);

    /// <summary>Active delegation of the assignee, unless the delegate is the initiator or the subject (no self-approval).</summary>
    private async Task<(int Target, int? DelegatedFrom)> ApplyDelegationAsync(int assignee, BpInstance instance, CancellationToken ct)
    {
        var today = Today;
        var key = instance.Definition!.Key;
        var delegate_ = await db.BpDelegations.AsNoTracking()
            .Where(d => d.DelegatorId == assignee && d.IsActive && d.FromDate <= today && d.ToDate >= today
                && (d.DefinitionKey == null || d.DefinitionKey == key))
            .Select(d => (int?)d.DelegateId)
            .FirstOrDefaultAsync(ct);
        return delegate_ is null || delegate_ == instance.InitiatedBy || delegate_ == instance.SubjectEmployeeId
            ? (assignee, null)
            : (delegate_.Value, assignee);
    }

    private void AddTask(BpInstance instance, BpStepDefinition? step, int order, StepKind kind, int? assignee, string? role,
        DateTime? dueAt, int? delegatedFrom = null)
    {
        instance.Tasks.Add(new BpTask
        {
            Instance = instance,
            StepDefinitionId = step?.Id,
            StepOrder = order,
            Kind = kind,
            AssignedToEmployeeId = assignee,
            AssignedRoleKey = role,
            Status = BpTaskStatus.Pending,
            DueAt = dueAt,
            DelegatedFromEmployeeId = delegatedFrom,
        });

        if (assignee is not null)
        {
            Notify(assignee.Value, "bp.task_assigned", instance);
        }
    }

    /// <summary>A pool task acted on by one holder: nothing else is pending at that step.</summary>
    private static void CloseSiblings(BpInstance instance, BpTask acted)
    {
        foreach (var t in instance.Tasks.Where(t => t != acted && t.StepOrder == acted.StepOrder && t.Status == BpTaskStatus.Pending))
        {
            t.Status = BpTaskStatus.Skipped;
        }
    }

    private void AddEvent(BpInstance instance, BpEventType type, int? actorId, int? onBehalfOf = null, object? data = null) =>
        instance.Events.Add(new BpEvent
        {
            At = Now,
            ActorId = actorId,
            OnBehalfOfId = onBehalfOf,
            Type = type,
            DataJson = data is null ? null : JsonSerializer.Serialize(data, BpJson.Options),
        });

    private void Notify(int recipientId, string titleKey, BpInstance instance) =>
        db.Notifications.Add(new Notification
        {
            RecipientId = recipientId,
            Type = "bp",
            TitleKey = titleKey,
            ParamsJson = JsonSerializer.Serialize(new { definition = instance.Definition!.Key }, BpJson.Options),
            Link = "/inbox",
        });

    private IBusinessProcessHandler HandlerFor(BpInstance instance) =>
        handlers.SingleOrDefault(h => h.DefinitionKey == instance.Definition!.Key)
        ?? throw new InvalidOperationException($"No handler registered for {instance.Definition!.Key}");
}
