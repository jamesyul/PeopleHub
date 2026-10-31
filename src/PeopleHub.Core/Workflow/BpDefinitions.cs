using PeopleHub.Core.Security;

namespace PeopleHub.Core.Workflow;

/// <summary>Reacts to the outcome of a process. Handlers change tracked entities only; the engine saves once.</summary>
public interface IBusinessProcessHandler
{
    string DefinitionKey { get; }
    Task OnCompletedAsync(BpInstance instance, CancellationToken ct);
    Task OnDeniedAsync(BpInstance instance, CancellationToken ct);
    Task OnCancelledAsync(BpInstance instance, CancellationToken ct);
    Task OnSentBackAsync(BpInstance instance, CancellationToken ct);

    /// <summary>The initiator resubmitted after a send back; approvals run again from step 1.</summary>
    Task OnResubmittedAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;
}

public enum BpAction { Approve, Deny, SendBack, Done }

/// <summary>JSON shape of process payloads and event data: camelCase, enums as strings (same as the API).</summary>
public static class BpJson
{
    public static readonly System.Text.Json.JsonSerializerOptions Options = new(System.Text.Json.JsonSerializerDefaults.Web)
    {
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() },
    };
}

/// <summary>Seeded process definitions (read-only in the Admin UI in F1).</summary>
public static class BpDefinitions
{
    public const string Hire = "hcm.hire";
    public const string ChangeJob = "hcm.change_job";
    public const string Terminate = "hcm.terminate";
    public const string Timesheet = "time.timesheet";
    public const string TimeOff = "absence.time_off";
    public const string Loa = "absence.loa";
    public const string BankAccount = "payroll.bank_account";
    public const string CompChange = "comp.change";
    public const string Requisition = "recruiting.requisition";

    public sealed record Step(string Key, string En, string Es, StepKind Kind, AssigneeRule Rule, string? Param = null, int? DueInDays = 3);

    public sealed record Definition(string Key, string Module, string En, string Es, Step[] Steps);

    public static readonly Definition[] All =
    [
        new(Hire, "hcm", "Hire", "Contratación",
        [
            new("hr_approval", "HR approval", "Aprobación de RR. HH.", StepKind.Approval, AssigneeRule.RoleInScope, Roles.Hr),
            new("onboarding", "Onboarding checklist", "Lista de incorporación", StepKind.Todo, AssigneeRule.RoleInScope, Roles.Hr, 7),
        ]),
        new(ChangeJob, "hcm", "Change job", "Cambio de puesto",
        [
            new("manager_approval", "Manager approval", "Aprobación del responsable", StepKind.Approval, AssigneeRule.SubjectManager),
            new("hr_approval", "HR approval", "Aprobación de RR. HH.", StepKind.Approval, AssigneeRule.RoleInScope, Roles.Hr),
        ]),
        new(Terminate, "hcm", "Termination", "Baja",
        [
            new("hr_approval", "HR approval", "Aprobación de RR. HH.", StepKind.Approval, AssigneeRule.RoleInScope, Roles.Hr),
        ]),
        new(Timesheet, "time", "Timesheet", "Hoja de horas",
        [
            new("manager_approval", "Manager approval", "Aprobación del responsable", StepKind.Approval, AssigneeRule.SubjectManager),
        ]),
        new(TimeOff, "absence", "Time off", "Ausencia",
        [
            new("manager_approval", "Manager approval", "Aprobación del responsable", StepKind.Approval, AssigneeRule.SubjectManager),
        ]),
        new(Loa, "absence", "Leave of absence", "Excedencia o permiso largo",
        [
            new("hr_approval", "HR approval", "Aprobación de RR. HH.", StepKind.Approval, AssigneeRule.RoleInScope, Roles.Hr),
        ]),
        new(BankAccount, "pay", "Bank account change", "Cambio de cuenta bancaria",
        [
            new("hr_approval", "HR approval", "Aprobación de RR. HH.", StepKind.Approval, AssigneeRule.RoleInScope, Roles.Hr),
        ]),
        new(CompChange, "comp", "Compensation change", "Cambio de retribución",
        [
            new("hr_approval", "Second HR approval", "Aprobación de un segundo RR. HH.", StepKind.Approval, AssigneeRule.RoleInScope, Roles.Hr),
        ]),
        new(Requisition, "recruiting", "Job requisition", "Solicitud de vacante",
        [
            new("manager_approval", "Hiring manager's manager approval", "Aprobación del responsable del solicitante", StepKind.Approval, AssigneeRule.SubjectManager),
            new("hr_approval", "HR approval", "Aprobación de RR. HH.", StepKind.Approval, AssigneeRule.RoleInScope, Roles.Hr),
        ]),
    ];
}
