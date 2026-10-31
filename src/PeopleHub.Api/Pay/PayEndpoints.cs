using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Hcm;
using PeopleHub.Api.Security;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Admin;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Pay;
using PeopleHub.Core.Security;
using PeopleHub.Data;
using PeopleHub.Data.Pay;

namespace PeopleHub.Api.Pay;

/// <summary>
/// Compensation and payroll views. Own data with comp.self / pay.self; others only for HR in scope (comp.view /
/// pay.view), and every such read writes an access_log row. Managers and Admin HRIS never reach others' pay (D3).
/// </summary>
public static class PayEndpoints
{
    public static void MapPayEndpoints(this WebApplication app)
    {
        var comp = app.MapGroup("/api/v1/compensation").WithTags("Compensation");
        comp.MapGet("/me", MySummary).RequirePermission(Permissions.CompSelf)
            .WithName("GetMyCompensation").WithSummary("My salary, upcoming change, bonuses and Total Rewards sum");
        comp.MapGet("/me/history", MyHistory).RequirePermission(Permissions.CompSelf)
            .WithName("GetMyCompensationHistory").WithSummary("My salary history (effective-dated rows)");
        comp.MapGet("/me/rewards", MyRewards).RequirePermission(Permissions.CompSelf)
            .WithName("GetMyRewards").WithSummary("My Total Rewards lines for a year");
        comp.MapGet("/{employeeId:int}", EmployeeComp).RequirePermission(Permissions.CompView)
            .WithName("GetEmployeeCompensation").WithSummary("Pay data of a person in HR scope (logged)");
        comp.MapPost("/{employeeId:int}/change", Change).RequirePermission(Permissions.CompChange)
            .WithName("StartCompensationChange").WithSummary("Propose a new salary from a date; another HR person approves");

        var pay = app.MapGroup("/api/v1").WithTags("Payroll");
        pay.MapGet("/payslips", Payslips).RequirePermission(Permissions.PaySelf)
            .WithName("ListPayslips").WithSummary("Payslips of a year (own, or HR in scope with employeeId; logged)");
        pay.MapGet("/payslips/{id:int}/pdf", Pdf).RequirePermission(Permissions.PaySelf)
            .WithName("GetPayslipPdf").WithSummary("Payslip PDF in the reader's language (download=true to save; HR reads logged)");
        pay.MapGet("/payroll/bank-account", Bank).RequirePermission(Permissions.PaySelf)
            .WithName("GetBankAccount").WithSummary("Active and pending salary account and history (own, or HR in scope; logged)");
        pay.MapPost("/payroll/bank-account/change", BankChange).RequirePermission(Permissions.PaySelf)
            .WithName("RequestBankAccountChange").WithSummary("Request a new salary account (HR approval)");
    }

    private static async Task<Ok<CompensationSummaryResponse>> MySummary(HttpContext http, PeopleHubDbContext db, PayService pay, CancellationToken ct) =>
        TypedResults.Ok(await SummaryAsync(db, http.Access().EmployeeId, pay.Today, ct));

    private static async Task<Ok<List<CompensationRowResponse>>> MyHistory(HttpContext http, PeopleHubDbContext db, CancellationToken ct) =>
        TypedResults.Ok(await HistoryAsync(db, http.Access().EmployeeId, ct));

    private static async Task<Ok<List<RewardItemResponse>>> MyRewards(HttpContext http, PeopleHubDbContext db, PayService pay, int? year, CancellationToken ct) =>
        TypedResults.Ok(await RewardsAsync(db, http.Access().EmployeeId, year ?? pay.Today.Year, ct));

    private static async Task<Ok<EmployeeCompensationResponse>> EmployeeComp(
        int employeeId, HttpContext http, PeopleHubDbContext db, AccessService access, PayService pay, TimeProvider clock, CancellationToken ct)
    {
        await EnsureScopeAsync(http, access, Permissions.CompView, employeeId, ct);
        await LogAsync(http, db, clock, employeeId, "compensation", ct);
        return TypedResults.Ok(new EmployeeCompensationResponse(
            await SummaryAsync(db, employeeId, pay.Today, ct),
            await HistoryAsync(db, employeeId, ct),
            await RewardsAsync(db, employeeId, pay.Today.Year, ct)));
    }

    private static async Task<Created<ProcessResponse>> Change(
        int employeeId, CompChangeRequest r, HttpContext http, PeopleHubDbContext db, AccessService access, PayService pay, WorkflowQueries q, CancellationToken ct)
    {
        if (employeeId == http.Access().EmployeeId)
        {
            throw DomainException.Forbidden("comp.self_change");
        }

        await EnsureScopeAsync(http, access, Permissions.CompChange, employeeId, ct);
        var instance = await HcmProcessEndpoints.InTransactionAsync(db,
            () => pay.StartCompChangeAsync(employeeId, http.Access().EmployeeId, r.EffectiveDate, r.BaseSalary, r.Grade, r.ReasonCode, ct), ct);
        var dto = await q.ProjectProcesses(db.BpInstances.Where(i => i.Id == instance.Id)).SingleAsync(ct);
        return TypedResults.Created($"/api/v1/processes/{instance.Id}", dto);
    }

    private static async Task<Ok<List<PayslipResponse>>> Payslips(
        HttpContext http, PeopleHubDbContext db, AccessService access, PayService pay, TimeProvider clock, int? year, int? employeeId, CancellationToken ct)
    {
        var target = await TargetAsync(http, db, access, clock, employeeId, "payslips", ct);
        var y = year ?? pay.Today.Year;
        var rows = await db.Payslips.AsNoTracking().Where(p => p.EmployeeId == target && p.PeriodYear == y)
            .OrderByDescending(p => p.PeriodMonth).ToListAsync(ct);
        return TypedResults.Ok(rows.Select(p => new PayslipResponse(p.Id, p.PeriodYear, p.PeriodMonth, p.Gross, p.IncomeTax, p.SocialSecurity,
            p.Net, p.Currency, new DateTimeOffset(p.IssuedAt, TimeSpan.Zero), PayslipPdf.FileName(p))).ToList());
    }

    private static async Task<IResult> Pdf(
        int id, HttpContext http, PeopleHubDbContext db, AccessService access, PayService pay, TimeProvider clock, bool? download, string? lang, CancellationToken ct)
    {
        var slip = await db.Payslips.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, ct)
            ?? throw DomainException.NotFound("pay.payslip_not_found");
        var me = http.Access().EmployeeId;
        if (slip.EmployeeId != me)
        {
            if (!await access.CanAccessAsync(http.Access(), Permissions.PayView, slip.EmployeeId, ct))
            {
                throw DomainException.NotFound("pay.payslip_not_found");
            }

            await LogAsync(http, db, clock, slip.EmployeeId, $"payslip:{id}", ct);
        }

        var lastDay = new DateOnly(slip.PeriodYear, slip.PeriodMonth, 1).AddMonths(1).AddDays(-1);
        var person = await db.Employees.AsNoTracking().Where(e => e.Id == slip.EmployeeId)
            .Select(e => new
            {
                Name = e.LegalFirstName + " " + e.LegalLastName,
                e.EmployeeNumber,
                Job = e.Assignments.AsQueryable().Where(a => a.EffectiveFrom <= lastDay).OrderByDescending(a => a.EffectiveFrom)
                    .Select(a => new { a.JobProfile!.Title, OrgName = a.SupervisoryOrg!.Name }).FirstOrDefault(),
            })
            .SingleAsync(ct);
        var iban = await db.BankAccounts.AsNoTracking()
            .Where(b => b.EmployeeId == slip.EmployeeId && b.ValidFrom <= lastDay && (b.ValidTo == null || b.ValidTo >= lastDay))
            .Select(b => b.Iban).FirstOrDefaultAsync(ct);
        var locale = lang ?? await db.Users.Where(u => u.EmployeeId == me).Select(u => u.PreferredLocale).SingleAsync(ct);

        var bytes = PayslipPdf.Render(slip,
            new PayslipPerson(person.Name, person.EmployeeNumber, person.Job?.Title, person.Job?.OrgName, iban is null ? null : BankAccount.Mask(iban)),
            locale);
        http.Response.Headers.CacheControl = "no-store";
        if (download == true)
        {
            return TypedResults.File(bytes, "application/pdf", PayslipPdf.FileName(slip));
        }

        http.Response.Headers.ContentDisposition = $"inline; filename=\"{PayslipPdf.FileName(slip)}\"";
        return TypedResults.File(bytes, "application/pdf");
    }

    private static async Task<Ok<BankAccountsResponse>> Bank(
        HttpContext http, PeopleHubDbContext db, AccessService access, TimeProvider clock, int? employeeId, CancellationToken ct)
    {
        var target = await TargetAsync(http, db, access, clock, employeeId, "bank_account", ct);
        var rows = (await db.BankAccounts.AsNoTracking().Where(b => b.EmployeeId == target).OrderByDescending(b => b.Id).ToListAsync(ct))
            .Select(b => new BankAccountResponse(b.Id, b.BankName, b.AccountHolder, b.Iban, BankAccount.Mask(b.Iban), b.Status, b.ValidFrom, b.ValidTo, b.BpInstanceId))
            .ToList();
        return TypedResults.Ok(new BankAccountsResponse(
            rows.FirstOrDefault(b => b.Status == BankAccountStatus.Active),
            rows.FirstOrDefault(b => b.Status == BankAccountStatus.PendingApproval),
            rows));
    }

    private static async Task<Created<BankAccountResponse>> BankChange(BankChangeRequest r, HttpContext http, PeopleHubDbContext db, PayService pay, CancellationToken ct)
    {
        var account = await HcmProcessEndpoints.InTransactionAsync(db,
            () => pay.RequestBankChangeAsync(http.Access().EmployeeId, r.BankName, r.AccountHolder, r.Iban, ct), ct);
        return TypedResults.Created("/api/v1/payroll/bank-account", new BankAccountResponse(account.Id, account.BankName, account.AccountHolder,
            account.Iban, BankAccount.Mask(account.Iban), account.Status, account.ValidFrom, account.ValidTo, account.BpInstanceId));
    }

    private static async Task<CompensationSummaryResponse> SummaryAsync(PeopleHubDbContext db, int employeeId, DateOnly today, CancellationToken ct)
    {
        var name = await db.Employees.Where(e => e.Id == employeeId).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).SingleAsync(ct);
        var history = await HistoryAsync(db, employeeId, ct);
        var current = history.FirstOrDefault(c => c.EffectiveFrom <= today && (c.EffectiveTo == null || c.EffectiveTo >= today));
        var upcoming = history.Where(c => c.EffectiveFrom > today).MinBy(c => c.EffectiveFrom);
        var bonuses = await db.BonusAwards.AsNoTracking().Where(b => b.EmployeeId == employeeId && b.Year >= today.Year - 1)
            .OrderByDescending(b => b.Year)
            .Select(b => new BonusResponse(b.Id, b.BonusPlan!.Code, b.BonusPlan.Name, b.Year, b.TargetAmount, b.AwardedAmount, b.Status, b.PaidDate))
            .ToListAsync(ct);
        var total = await db.RewardItems.Where(r => r.EmployeeId == employeeId && r.Year == today.Year).SumAsync(r => r.AnnualValue, ct);
        return new CompensationSummaryResponse(employeeId, name, current, upcoming, bonuses, total, current?.Currency ?? "EUR");
    }

    private static Task<List<CompensationRowResponse>> HistoryAsync(PeopleHubDbContext db, int employeeId, CancellationToken ct) =>
        db.Compensations.AsNoTracking().Where(c => c.EmployeeId == employeeId).OrderByDescending(c => c.EffectiveFrom)
            .Select(c => new CompensationRowResponse(c.Id, c.BaseSalary, c.Currency, c.PayFrequency, c.Grade, c.EffectiveFrom, c.EffectiveTo, c.ReasonCode))
            .ToListAsync(ct);

    private static Task<List<RewardItemResponse>> RewardsAsync(PeopleHubDbContext db, int employeeId, int year, CancellationToken ct) =>
        db.RewardItems.AsNoTracking().Where(r => r.EmployeeId == employeeId && r.Year == year).OrderBy(r => r.Category)
            .Select(r => new RewardItemResponse(r.Category, r.NameEn, r.NameEs, r.AnnualValue, r.Currency, r.IsEmployerCost))
            .ToListAsync(ct);

    /// <summary>Own data, or HR with pay.view in scope; the HR read is logged. Out of scope looks like not found.</summary>
    private static async Task<int> TargetAsync(
        HttpContext http, PeopleHubDbContext db, AccessService access, TimeProvider clock, int? employeeId, string resource, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        if (employeeId is null || employeeId == me)
        {
            return me;
        }

        await EnsureScopeAsync(http, access, Permissions.PayView, employeeId.Value, ct);
        await LogAsync(http, db, clock, employeeId.Value, resource, ct);
        return employeeId.Value;
    }

    private static async Task EnsureScopeAsync(HttpContext http, AccessService access, string permission, int employeeId, CancellationToken ct)
    {
        if (!await access.CanAccessAsync(http.Access(), permission, employeeId, ct))
        {
            throw DomainException.NotFound("hcm.employee_not_found");
        }
    }

    private static async Task LogAsync(HttpContext http, PeopleHubDbContext db, TimeProvider clock, int targetEmployeeId, string resource, CancellationToken ct)
    {
        db.AccessLogs.Add(new AccessLog { ActorId = http.Access().EmployeeId, TargetEmployeeId = targetEmployeeId, Resource = resource, At = clock.GetUtcNow().UtcDateTime });
        await db.SaveChangesAsync(ct);
    }
}
