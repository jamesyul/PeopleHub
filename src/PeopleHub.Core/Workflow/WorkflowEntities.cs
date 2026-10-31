using PeopleHub.Core.Common;

namespace PeopleHub.Core.Workflow;

public enum StepKind { Approval, Todo }
public enum AssigneeRule { InitiatorManager, SubjectManager, ManagerOfManager, RoleInScope, SpecificRole, Employee, Initiator }
public enum InstanceStatus { InProgress, Completed, Denied, Cancelled }
public enum BpTaskStatus { Pending, Approved, Denied, SentBack, Cancelled, Skipped, Done }
public enum BpEventType { Started, StepAssigned, Approved, Denied, SentBack, Resubmitted, Delegated, Cancelled, Completed, Reassigned, Skipped }

public class BpDefinition : BaseEntity
{
    public required string Key { get; set; }
    public required string Module { get; set; }
    public required string NameEn { get; set; }
    public required string NameEs { get; set; }
    public bool IsActive { get; set; } = true;
    public int Version { get; set; } = 1;
    public List<BpStepDefinition> Steps { get; set; } = [];
}

public class BpStepDefinition : BaseEntity
{
    public int DefinitionId { get; set; }
    public int Order { get; set; }
    public required string Key { get; set; }
    public required string NameEn { get; set; }
    public required string NameEs { get; set; }
    public StepKind Kind { get; set; }
    public AssigneeRule AssigneeRule { get; set; }

    /// <summary>Role key for RoleInScope / SpecificRole, employee id as text for Employee.</summary>
    public string? AssigneeParam { get; set; }
    public bool AllowDelegation { get; set; } = true;
    public int? DueInDays { get; set; }
    public bool SkipIfSamePerson { get; set; } = true;
}

public class BpInstance : BaseEntity
{
    public int DefinitionId { get; set; }
    public BpDefinition? Definition { get; set; }
    public required string SubjectType { get; set; }
    public int SubjectId { get; set; }

    /// <summary>Whose data the process changes (used for scope checks and same-person rules).</summary>
    public int SubjectEmployeeId { get; set; }
    public int InitiatedBy { get; set; }
    public DateOnly EffectiveDate { get; set; }
    public InstanceStatus Status { get; set; }

    /// <summary>Module payload (proposed values). The engine never interprets it.</summary>
    public required string PayloadJson { get; set; }
    public DateTime StartedAt { get; set; }
    public DateTime? CompletedAt { get; set; }

    /// <summary>0 = waiting for the initiator after a send back.</summary>
    public int CurrentStepOrder { get; set; }
    public List<BpTask> Tasks { get; set; } = [];
    public List<BpEvent> Events { get; set; } = [];
}

public class BpTask : BaseEntity
{
    public int InstanceId { get; set; }
    public BpInstance? Instance { get; set; }

    /// <summary>Null for the "fix and resubmit" task after a send back.</summary>
    public int? StepDefinitionId { get; set; }
    public BpStepDefinition? StepDefinition { get; set; }
    public int StepOrder { get; set; }
    public StepKind Kind { get; set; }

    /// <summary>Set for a personal task; null for a role pool (any holder in scope may act).</summary>
    public int? AssignedToEmployeeId { get; set; }
    public string? AssignedRoleKey { get; set; }
    public BpTaskStatus Status { get; set; }
    public int? ActedBy { get; set; }
    public DateTime? ActedAt { get; set; }
    public string? Comment { get; set; }
    public DateTime? DueAt { get; set; }
    public int? DelegatedFromEmployeeId { get; set; }
}

public class BpDelegation : BaseEntity
{
    public int DelegatorId { get; set; }
    public int DelegateId { get; set; }
    public DateOnly FromDate { get; set; }
    public DateOnly ToDate { get; set; }

    /// <summary>Null = all processes.</summary>
    public string? DefinitionKey { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Append-only timeline of an instance.</summary>
public class BpEvent
{
    public long Id { get; set; }
    public int InstanceId { get; set; }
    public DateTime At { get; set; }
    public int? ActorId { get; set; }
    public int? OnBehalfOfId { get; set; }
    public BpEventType Type { get; set; }
    public string? DataJson { get; set; }
}

public class Notification : BaseEntity
{
    public int RecipientId { get; set; }
    public required string Type { get; set; }

    /// <summary>i18n key; the UI renders the text with <see cref="ParamsJson"/>.</summary>
    public required string TitleKey { get; set; }
    public string? ParamsJson { get; set; }
    public string? Link { get; set; }
    public DateTime? ReadAt { get; set; }
}
