using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Seed;

namespace PeopleHub.Data.Hcm;

/// <summary>
/// Hire: the employee and first assignment exist from the start with status PendingHire;
/// approval activates them and opens a login, denial or cancel marks them Rejected (never deleted).
/// </summary>
public sealed class HireHandler(PeopleHubDbContext db, IPasswordHashing passwords) : IBusinessProcessHandler
{
    public string DefinitionKey => BpDefinitions.Hire;

    public async Task OnCompletedAsync(BpInstance instance, CancellationToken ct)
    {
        var employee = await db.Employees.Include(e => e.Assignments).SingleAsync(e => e.Id == instance.SubjectEmployeeId, ct);
        employee.Status = EmployeeStatus.Active;
        var positionId = employee.Assignments.Single().PositionId;
        await db.Positions.Where(p => p.Id == positionId).ForEachAsync(p => p.Status = PositionStatus.Filled, ct);

        var baseName = $"{Slug(employee.LegalFirstName)}.{Slug(employee.LegalLastName)}";
        var username = baseName;
        for (var n = 2; await db.Users.AnyAsync(u => u.Username == username, ct); n++)
        {
            username = $"{baseName}{n}";
        }

        db.Users.Add(new AppUser
        {
            EmployeeId = employee.Id,
            Username = username,
            PasswordHash = passwords.Hash(DevSeeder.DevPassword),
        });
    }

    public Task OnDeniedAsync(BpInstance instance, CancellationToken ct) => RejectAsync(instance, ct);

    public Task OnCancelledAsync(BpInstance instance, CancellationToken ct) => RejectAsync(instance, ct);

    public Task OnSentBackAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;

    private async Task RejectAsync(BpInstance instance, CancellationToken ct)
    {
        var employee = await db.Employees.SingleAsync(e => e.Id == instance.SubjectEmployeeId, ct);
        employee.Status = EmployeeStatus.Rejected;
        await Talent.RecruitingRules.RevertHireAsync(db, instance.Id, ct);
    }

    internal static string Slug(string s) =>
        new(s.Normalize(System.Text.NormalizationForm.FormD)
            .Where(c => char.IsAsciiLetterOrDigit(c))
            .Select(char.ToLowerInvariant)
            .ToArray());
}

/// <summary>Job change: on approval a new effective-dated assignment row starts on the effective date.</summary>
public sealed class ChangeJobHandler(PeopleHubDbContext db) : IBusinessProcessHandler
{
    public string DefinitionKey => BpDefinitions.ChangeJob;

    public async Task OnCompletedAsync(BpInstance instance, CancellationToken ct)
    {
        var change = JsonSerializer.Deserialize<ChangeJobPayload>(instance.PayloadJson, BpJson.Options)!;
        var history = await db.Assignments.Where(a => a.EmployeeId == instance.SubjectEmployeeId).ToListAsync(ct);
        var current = history.AsQueryable().AsOf(instance.EffectiveDate).SingleOrDefault()
            ?? throw DomainException.Conflict("hcm.no_assignment_on_date");

        var position = change.PositionId is { } pid
            ? await db.Positions.SingleAsync(p => p.Id == pid, ct)
            : await db.Positions.SingleAsync(p => p.Id == current.PositionId, ct);

        var next = new EmployeeAssignment
        {
            EmployeeId = current.EmployeeId,
            PositionId = position.Id,
            JobProfileId = position.JobProfileId,
            SupervisoryOrgId = change.SupervisoryOrgId ?? (change.PositionId is null ? current.SupervisoryOrgId : position.SupervisoryOrgId),
            ManagerId = change.ManagerId ?? current.ManagerId,
            CostCenterId = change.CostCenterId ?? current.CostCenterId,
            LocationId = change.LocationId ?? current.LocationId,
            WorkerType = current.WorkerType,
            Fte = change.Fte ?? current.Fte,
            EffectiveFrom = instance.EffectiveDate,
            ReasonCode = change.ReasonCode,
            BpInstanceId = instance.Id,
        };

        db.Assignments.Add(EffectiveDating.Apply(history, next));
    }

    public Task OnDeniedAsync(BpInstance instance, CancellationToken ct) => Talent.RecruitingRules.RevertHireAsync(db, instance.Id, ct);

    public Task OnCancelledAsync(BpInstance instance, CancellationToken ct) => Talent.RecruitingRules.RevertHireAsync(db, instance.Id, ct);

    public Task OnSentBackAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;
}

/// <summary>Termination: closes the assignment on the last day and blocks the login once the date has passed.</summary>
public sealed class TerminateHandler(PeopleHubDbContext db, TimeProvider clock) : IBusinessProcessHandler
{
    public string DefinitionKey => BpDefinitions.Terminate;

    public async Task OnCompletedAsync(BpInstance instance, CancellationToken ct)
    {
        var payload = JsonSerializer.Deserialize<TerminatePayload>(instance.PayloadJson, BpJson.Options)!;
        var date = payload.TerminationDate;
        var employee = await db.Employees.SingleAsync(e => e.Id == instance.SubjectEmployeeId, ct);
        var history = await db.Assignments.Where(a => a.EmployeeId == employee.Id).ToListAsync(ct);

        if (history.Any(a => a.EffectiveFrom > date))
        {
            throw DomainException.Conflict("effective_dating.later_row_exists");
        }

        var current = history.AsQueryable().AsOf(date).SingleOrDefault()
            ?? throw DomainException.Conflict("hcm.no_assignment_on_date");
        current.EffectiveTo = date;
        employee.TerminationDate = date;

        var today = DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        if (date < today)
        {
            employee.Status = EmployeeStatus.Terminated;
            await db.Users.Where(u => u.EmployeeId == employee.Id).ForEachAsync(u => u.IsActive = false, ct);
        }
    }

    public Task OnDeniedAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;

    public Task OnCancelledAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;

    public Task OnSentBackAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;
}
