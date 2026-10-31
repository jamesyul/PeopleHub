using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PeopleHub.Api.Pay;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Pay;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;

namespace PeopleHub.Tests;

[Trait("Category", "Database")]
[Collection("Database")]
public class PayTests(ApiFactory api)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.Now);

    private async Task<T> WithDbAsync<T>(Func<PeopleHubDbContext, Task<T>> work)
    {
        using var scope = api.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<PeopleHubDbContext>());
    }

    private Task<int> IdOf(string username) =>
        WithDbAsync(db => db.Users.Where(u => u.Username == username).Select(u => u.EmployeeId).SingleAsync());

    private Task<int> PendingTaskOf(int instanceId) =>
        WithDbAsync(db => db.BpTasks.Where(t => t.InstanceId == instanceId && t.Status == BpTaskStatus.Pending).Select(t => t.Id).SingleAsync());

    private static async Task<string?> CodeOf(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString();

    private static async Task<T> Read<T>(HttpResponseMessage r)
    {
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode}: {await r.Content.ReadAsStringAsync()}");
        return (await r.Content.ReadFromJsonAsync<T>(Json))!;
    }

    [Fact]
    public async Task Employee_sees_own_pay_and_hr_reads_of_others_are_logged()
    {
        var ana = await api.ClientAsAsync("emp.ana");
        var mine = await Read<CompensationSummaryResponse>(await ana.GetAsync("/api/v1/compensation/me"));
        Assert.NotNull(mine.Current);
        Assert.True(mine.TotalRewards > mine.Current!.BaseSalary);
        Assert.NotEmpty(await Read<List<CompensationRowResponse>>(await ana.GetAsync("/api/v1/compensation/me/history")));

        var anaId = await IdOf("emp.ana");
        var sofiaId = await IdOf("hr.sofia");
        var sofia = await api.ClientAsAsync("hr.sofia");
        var view = await Read<EmployeeCompensationResponse>(await sofia.GetAsync($"/api/v1/compensation/{anaId}"));
        Assert.Equal(mine.Current.BaseSalary, view.Summary.Current!.BaseSalary);
        await Read<List<PayslipResponse>>(await sofia.GetAsync($"/api/v1/payslips?employeeId={anaId}"));
        await Read<BankAccountsResponse>(await sofia.GetAsync($"/api/v1/payroll/bank-account?employeeId={anaId}"));

        var logged = await WithDbAsync(db => db.AccessLogs.Where(a => a.ActorId == sofiaId && a.TargetEmployeeId == anaId).Select(a => a.Resource).ToListAsync());
        Assert.Contains("compensation", logged);
        Assert.Contains("payslips", logged);
        Assert.Contains("bank_account", logged);
    }

    [Fact]
    public async Task Payslip_pdf_opens_inline_downloads_with_a_file_name_and_only_for_owner_or_hr()
    {
        var ana = await api.ClientAsAsync("emp.ana");
        var slips = await Read<List<PayslipResponse>>(await ana.GetAsync("/api/v1/payslips"));
        Assert.NotEmpty(slips);
        var slip = slips[0];
        Assert.Equal(slip.Gross - slip.IncomeTax - slip.SocialSecurity, slip.Net);

        var inline = await ana.GetAsync($"/api/v1/payslips/{slip.Id}/pdf?lang=es");
        Assert.Equal(HttpStatusCode.OK, inline.StatusCode);
        Assert.Equal("application/pdf", inline.Content.Headers.ContentType?.MediaType);
        Assert.StartsWith("%PDF", Encoding.ASCII.GetString(await inline.Content.ReadAsByteArrayAsync())[..4]);
        Assert.Equal("inline", inline.Content.Headers.ContentDisposition?.DispositionType ?? inline.Headers.GetValues("Content-Disposition").First().Split(';')[0]);

        var download = await ana.GetAsync($"/api/v1/payslips/{slip.Id}/pdf?download=true");
        Assert.Equal(slip.FileName, download.Content.Headers.ContentDisposition?.FileNameStar ?? download.Content.Headers.ContentDisposition?.FileName?.Trim('"'));

        foreach (var user in new[] { "mgr.marta", "admin.hris", "emp.luis" })
        {
            var r = await (await api.ClientAsAsync(user)).GetAsync($"/api/v1/payslips/{slip.Id}/pdf");
            Assert.True(r.StatusCode == HttpStatusCode.NotFound, $"{user} must not open Ana's payslip, got {(int)r.StatusCode}");
        }

        var sofiaId = await IdOf("hr.sofia");
        Assert.Equal(HttpStatusCode.OK, (await (await api.ClientAsAsync("hr.sofia")).GetAsync($"/api/v1/payslips/{slip.Id}/pdf")).StatusCode);
        Assert.True(await WithDbAsync(db => db.AccessLogs.AnyAsync(a => a.ActorId == sofiaId && a.Resource == $"payslip:{slip.Id}")));
    }

    [Fact]
    public async Task Bank_change_keeps_the_old_account_until_hr_approves_and_admin_never_sees_it()
    {
        var ana = await api.ClientAsAsync("emp.ana");
        var before = await Read<BankAccountsResponse>(await ana.GetAsync("/api/v1/payroll/bank-account"));
        Assert.NotNull(before.Active);
        Assert.NotNull(before.Pending);

        var second = await ana.PostAsJsonAsync("/api/v1/payroll/bank-account/change", new { bankName = "X", accountHolder = "Ana", iban = "ES00 9999 9999 99 0000000001" });
        Assert.Equal("pay.bank_change_pending", await CodeOf(second));

        var processId = before.Pending!.ProcessId!.Value;
        var admin = await api.ClientAsAsync("admin.hris");
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/v1/processes/{processId}")).StatusCode);
        var monitored = await Read<List<ProcessResponse>>(await admin.GetAsync("/api/v1/processes?mine=false"));
        Assert.DoesNotContain(monitored, p => p.Id == processId);

        var sofia = await api.ClientAsAsync("hr.sofia");
        Assert.Equal(HttpStatusCode.NoContent, (await sofia.PostAsJsonAsync($"/api/v1/tasks/{await PendingTaskOf(processId)}/approve", new { })).StatusCode);

        var after = await Read<BankAccountsResponse>(await ana.GetAsync("/api/v1/payroll/bank-account"));
        Assert.Equal(before.Pending.Id, after.Active!.Id);
        Assert.Null(after.Pending);
        var old = after.History.Single(h => h.Id == before.Active!.Id);
        Assert.Equal(BankAccountStatus.Replaced, old.Status);
        Assert.Equal(Today.AddDays(-1), old.ValidTo);
        Assert.EndsWith(after.Active.Iban[^4..], after.Active.MaskedIban);
        Assert.DoesNotContain(after.Active.Iban[4..12], after.Active.MaskedIban);

        var bad = await ana.PostAsJsonAsync("/api/v1/payroll/bank-account/change", new { bankName = "X", accountHolder = "Ana", iban = "not an iban" });
        Assert.Equal("pay.invalid_iban", await CodeOf(bad));
    }

    [Fact]
    public async Task Compensation_change_needs_a_second_hr_person_and_values_stay_out_of_the_audit_log()
    {
        var hr = await api.ClientAsAsync("hr.global");
        var hrId = await IdOf("hr.global");
        var self = await hr.PostAsJsonAsync($"/api/v1/compensation/{hrId}/change", new { effectiveDate = Today.AddDays(30), baseSalary = 99000, reasonCode = "Merit" });
        Assert.Equal(HttpStatusCode.Forbidden, self.StatusCode);

        var luisId = await IdOf("emp.luis");
        var effective = new DateOnly(Today.Year, Today.Month, 1).AddMonths(2);
        var process = await Read<ProcessResponse>(await hr.PostAsJsonAsync($"/api/v1/compensation/{luisId}/change",
            new { effectiveDate = effective, baseSalary = 41234, reasonCode = "Merit" }));
        var task = await PendingTaskOf(process.Id);

        Assert.Equal("bp.self_approval", await CodeOf(await hr.PostAsJsonAsync($"/api/v1/tasks/{task}/approve", new { })));
        Assert.Equal(HttpStatusCode.Forbidden, (await (await api.ClientAsAsync("mgr.marta")).PostAsJsonAsync($"/api/v1/tasks/{task}/approve", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await (await api.ClientAsAsync("hrmgr.carla")).PostAsJsonAsync($"/api/v1/tasks/{task}/approve", new { })).StatusCode);

        var view = await Read<EmployeeCompensationResponse>(await hr.GetAsync($"/api/v1/compensation/{luisId}"));
        Assert.Equal(41234m, view.Summary.Upcoming?.BaseSalary);
        Assert.Equal(effective, view.Summary.Upcoming?.EffectiveFrom);
        Assert.Equal(effective.AddDays(-1), view.History.Single(h => h.EffectiveFrom < effective && h.EffectiveTo == effective.AddDays(-1)).EffectiveTo);

        var audit = await WithDbAsync(db => db.AuditLogs.Where(a => a.Entity == nameof(Compensation)).Select(a => a.ChangesJson).ToListAsync());
        Assert.NotEmpty(audit);
        Assert.All(audit, json => Assert.DoesNotContain("41234", json));
        var payloads = await WithDbAsync(db => db.AuditLogs.Where(a => a.Entity == nameof(BpInstance)).Select(a => a.ChangesJson).ToListAsync());
        Assert.All(payloads, json => Assert.DoesNotContain("41234", json));
    }
}
