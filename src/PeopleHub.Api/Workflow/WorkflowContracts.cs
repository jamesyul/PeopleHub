using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using PeopleHub.Core.Workflow;

namespace PeopleHub.Api.Workflow;

/// <summary>A task in the inbox.</summary>
public sealed record TaskResponse(
    int Id, int InstanceId, string DefinitionKey, string DefinitionNameEn, string DefinitionNameEs,
    int StepOrder, string? StepNameEn, string? StepNameEs, StepKind Kind, BpTaskStatus Status,
    int SubjectEmployeeId, string SubjectName, int InitiatedBy, string InitiatorName,
    int? AssignedToEmployeeId, string? AssignedRoleKey, int? DelegatedFromEmployeeId,
    DateOnly EffectiveDate, DateTimeOffset CreatedAt, DateTimeOffset? DueAt, DateTimeOffset? ActedAt, string? Comment);

/// <summary>One entry of a process timeline.</summary>
public sealed record BpEventResponse(BpEventType Type, DateTimeOffset At, int? ActorId, string? ActorName, int? OnBehalfOfId, JsonElement? Data);

/// <summary>A process instance (monitoring and "my requests").</summary>
public sealed record ProcessResponse(
    int Id, string DefinitionKey, string DefinitionNameEn, string DefinitionNameEs, InstanceStatus Status,
    int SubjectEmployeeId, string SubjectName, int InitiatedBy, string InitiatorName,
    DateOnly EffectiveDate, DateTimeOffset StartedAt, DateTimeOffset? CompletedAt, int CurrentStepOrder);

/// <summary>Process with its proposed values, tasks and timeline.</summary>
public sealed record ProcessDetailResponse(
    ProcessResponse Process, JsonElement Payload, IReadOnlyList<TaskResponse> Tasks, IReadOnlyList<BpEventResponse> Events,
    bool CanCancel);

/// <summary>Optional comment; required to deny or send back.</summary>
public sealed record TaskActionRequest
{
    [MaxLength(2000)]
    public string? Comment { get; init; }
}

/// <summary>Same action on several tasks; each runs on its own.</summary>
public sealed record BatchActionRequest
{
    [Required, MinLength(1), MaxLength(100)]
    public required IReadOnlyList<int> TaskIds { get; init; }

    public required BpAction Action { get; init; }

    [MaxLength(2000)]
    public string? Comment { get; init; }
}

/// <summary>Per-task outcome of a batch.</summary>
public sealed record BatchItemResponse(int TaskId, bool Ok, string? Code);

/// <summary>Move a pending task to another person.</summary>
public sealed record ReassignRequest
{
    public required int EmployeeId { get; init; }
}

/// <summary>Create a delegation of my tasks.</summary>
public sealed record CreateDelegationRequest
{
    public required int DelegateId { get; init; }
    public required DateOnly FromDate { get; init; }
    public required DateOnly ToDate { get; init; }

    [MaxLength(100)]
    public string? DefinitionKey { get; init; }
}

/// <summary>A delegation (mine as delegator, or to me as delegate).</summary>
public sealed record DelegationResponse(
    int Id, int DelegatorId, string DelegatorName, int DelegateId, string DelegateName,
    DateOnly FromDate, DateOnly ToDate, string? DefinitionKey, bool IsActive);

/// <summary>An in-app notification; the UI renders <see cref="TitleKey"/> with <see cref="Params"/>.</summary>
public sealed record NotificationResponse(int Id, string Type, string TitleKey, JsonElement? Params, string? Link, DateTimeOffset CreatedAt, DateTimeOffset? ReadAt);

/// <summary>A process definition and its steps (read-only in F1).</summary>
public sealed record BpDefinitionResponse(string Key, string Module, string NameEn, string NameEs, bool IsActive, IReadOnlyList<BpStepResponse> Steps);

/// <summary>A step of a process definition.</summary>
public sealed record BpStepResponse(int Order, string Key, string NameEn, string NameEs, StepKind Kind, AssigneeRule AssigneeRule, string? AssigneeParam, int? DueInDays);

/// <summary>Unread count for the bell and pending tasks for the inbox badge.</summary>
public sealed record InboxCountResponse(int PendingTasks, int UnreadNotifications);
