using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Pay;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Data.Pay;

/// <summary>Proposed salary of a compensation change (kept in the process payload until approved).</summary>
public sealed record CompChangePayload(decimal CurrentBaseSalary, decimal BaseSalary, string Currency, string? CurrentGrade, string? Grade, string ReasonCode);

/// <summary>Requested bank account (the row exists as PendingApproval; the payload shows it to the approver).</summary>
public sealed record BankChangePayload(int BankAccountId, string BankName, string AccountHolder, string Iban);

/// <summary>
/// Compensation changes and bank account changes. Nothing here calculates pay: payslips are issued data.
/// Callers check permissions and scope, and wrap the calls in a transaction.
/// </summary>
public sealed partial class PayService(PeopleHubDbContext db, BpEngine engine, TimeProvider clock)
{
    public DateOnly Today => DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

    [GeneratedRegex("^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$")]
    private static partial Regex IbanShape();

    public static string NormalizeIban(string iban) => iban.Replace(" ", string.Empty).ToUpperInvariant();

    public async Task<BankAccount> RequestBankChangeAsync(int employeeId, string bankName, string holder, string iban, CancellationToken ct)
    {
        var compact = NormalizeIban(iban);
        if (!IbanShape().IsMatch(compact))
        {
            throw new DomainException("pay.invalid_iban");
        }

        if (await db.BankAccounts.AnyAsync(b => b.EmployeeId == employeeId && b.Status == BankAccountStatus.PendingApproval, ct))
        {
            throw DomainException.Conflict("pay.bank_change_pending");
        }

        var account = new BankAccount
        {
            EmployeeId = employeeId,
            BankName = bankName.Trim(),
            AccountHolder = holder.Trim(),
            Iban = compact,
            Status = BankAccountStatus.PendingApproval,
        };
        db.BankAccounts.Add(account);
        await db.SaveChangesAsync(ct);

        var instance = await engine.StartAsync(BpDefinitions.BankAccount, nameof(BankAccount), account.Id, employeeId, employeeId, Today,
            new BankChangePayload(account.Id, account.BankName, account.AccountHolder, account.Iban), ct);
        account.BpInstanceId = instance.Id;
        await db.SaveChangesAsync(ct);
        return account;
    }

    public async Task<BpInstance> StartCompChangeAsync(
        int employeeId, int initiatorId, DateOnly effectiveDate, decimal baseSalary, string? grade, string reasonCode, CancellationToken ct)
    {
        if (employeeId == initiatorId)
        {
            throw DomainException.Forbidden("comp.self_change");
        }

        var status = await db.Employees.Where(e => e.Id == employeeId).Select(e => (EmployeeStatus?)e.Status).SingleOrDefaultAsync(ct)
            ?? throw DomainException.NotFound("hcm.employee_not_found");
        if (status is not (EmployeeStatus.Active or EmployeeStatus.OnLeave))
        {
            throw DomainException.Conflict("hcm.employee_not_active");
        }

        var history = await db.Compensations.AsNoTracking().Where(c => c.EmployeeId == employeeId).ToListAsync(ct);
        if (history.Any(c => c.EffectiveFrom >= effectiveDate))
        {
            throw DomainException.Conflict("effective_dating.later_row_exists");
        }

        var current = history.AsQueryable().AsOf(effectiveDate).SingleOrDefault()
            ?? throw DomainException.Conflict("comp.no_current_salary");
        if (await db.BpInstances.AnyAsync(i => i.SubjectEmployeeId == employeeId && i.Status == InstanceStatus.InProgress
                && i.Definition!.Key == BpDefinitions.CompChange, ct))
        {
            throw DomainException.Conflict("comp.change_pending");
        }

        return await engine.StartAsync(BpDefinitions.CompChange, nameof(Compensation), employeeId, employeeId, initiatorId, effectiveDate,
            new CompChangePayload(current.BaseSalary, baseSalary, current.Currency, current.Grade, grade ?? current.Grade, reasonCode), ct);
    }
}

/// <summary>Approved: the new account becomes Active from today and the previous one Replaced. Otherwise Rejected.</summary>
public sealed class BankAccountHandler(PeopleHubDbContext db, TimeProvider clock) : IBusinessProcessHandler
{
    public string DefinitionKey => BpDefinitions.BankAccount;

    public async Task OnCompletedAsync(BpInstance instance, CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        var account = await db.BankAccounts.SingleAsync(b => b.Id == instance.SubjectId, ct);
        await db.BankAccounts.Where(b => b.EmployeeId == account.EmployeeId && b.Status == BankAccountStatus.Active)
            .ForEachAsync(b =>
            {
                b.Status = BankAccountStatus.Replaced;
                b.ValidTo = today.AddDays(-1);
            }, ct);
        account.Status = BankAccountStatus.Active;
        account.ValidFrom = today;
    }

    public Task OnDeniedAsync(BpInstance instance, CancellationToken ct) => RejectAsync(instance, ct);

    public Task OnCancelledAsync(BpInstance instance, CancellationToken ct) => RejectAsync(instance, ct);

    public Task OnSentBackAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;

    private async Task RejectAsync(BpInstance instance, CancellationToken ct)
    {
        var account = await db.BankAccounts.SingleAsync(b => b.Id == instance.SubjectId, ct);
        account.Status = BankAccountStatus.Rejected;
    }
}

/// <summary>Approved by a second HR person: a new effective-dated salary row starts on the effective date.</summary>
public sealed class CompChangeHandler(PeopleHubDbContext db) : IBusinessProcessHandler
{
    public string DefinitionKey => BpDefinitions.CompChange;

    public async Task OnCompletedAsync(BpInstance instance, CancellationToken ct)
    {
        var change = JsonSerializer.Deserialize<CompChangePayload>(instance.PayloadJson, BpJson.Options)!;
        var history = await db.Compensations.Where(c => c.EmployeeId == instance.SubjectEmployeeId).ToListAsync(ct);
        var current = history.AsQueryable().AsOf(instance.EffectiveDate).Single();
        db.Compensations.Add(EffectiveDating.Apply(history, new Compensation
        {
            EmployeeId = instance.SubjectEmployeeId,
            BaseSalary = change.BaseSalary,
            Currency = current.Currency,
            PayFrequency = current.PayFrequency,
            Grade = change.Grade,
            EffectiveFrom = instance.EffectiveDate,
            ReasonCode = change.ReasonCode,
            BpInstanceId = instance.Id,
        }));
    }

    public Task OnDeniedAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;

    public Task OnCancelledAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;

    public Task OnSentBackAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;
}
