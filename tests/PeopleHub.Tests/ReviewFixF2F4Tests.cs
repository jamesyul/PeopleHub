using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PeopleHub.Api.Absence;
using PeopleHub.Api.Talent;
using PeopleHub.Api.Time;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Absence;
using PeopleHub.Core.Time;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;

namespace PeopleHub.Tests;

/// <summary>Regressions for the F2-F4 backend review findings.</summary>
[Trait("Category", "Database")]
[Collection("Database")]
public class ReviewFixF2F4Tests(ApiFactory api)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.Now);

    private async Task<T> WithDbAsync<T>(Func<PeopleHubDbContext, Task<T>> work)
    {
        using var scope = api.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<PeopleHubDbContext>());
    }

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
    public async Task Leave_needing_a_justification_is_not_approved_without_a_file_and_its_reason_stays_out_of_admin_reach()
    {
        var ana = await api.ClientAsAsync("emp.ana");
        var types = await Read<AbsenceTypesResponse>(await ana.GetAsync("/api/v1/absence/types"));
        var medical = types.LoaTypes.Single(t => t.Code == "MEDICAL");
        var loa = await Read<LoaResponse>(await ana.PostAsJsonAsync("/api/v1/absence/loa",
            new { loaTypeId = medical.Id, startDate = Today.AddDays(90), expectedEndDate = Today.AddDays(100), reason = "Knee operation test" }));

        var sofia = await api.ClientAsAsync("hr.sofia");
        var task = await PendingTaskOf(loa.ProcessId!.Value);
        Assert.Equal("absence.attachment_required", await CodeOf(await sofia.PostAsJsonAsync($"/api/v1/tasks/{task}/approve", new { })));

        var admin = await api.ClientAsAsync("admin.hris");
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/v1/processes/{loa.ProcessId}")).StatusCode);
        Assert.DoesNotContain(await Read<List<ProcessResponse>>(await admin.GetAsync("/api/v1/processes?mine=false")), p => p.DefinitionKey == BpDefinitions.Loa);
        var audit = await admin.GetStringAsync("/api/v1/admin/audit?pageSize=200");
        Assert.DoesNotContain("Knee", audit);

        using var pdf = new MultipartFormDataContent { { new ByteArrayContent("%PDF-1.4 test"u8.ToArray()), "file", "note.pdf" } };
        Assert.Equal(HttpStatusCode.Created, (await ana.PostAsync($"/api/v1/absence/loa/{loa.Id}/attachments", pdf)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await sofia.PostAsJsonAsync($"/api/v1/tasks/{task}/approve", new { })).StatusCode);
    }

    [Fact]
    public async Task Sent_back_week_is_resubmitted_from_the_inbox_not_submitted_twice()
    {
        var lastWeek = TimePeriods.WeekStartOf(Today).AddDays(-7);
        var sheet = await WithDbAsync(db => db.Timesheets
            .Where(t => t.WeekStart == lastWeek && t.Status == TimesheetStatus.Submitted
                && db.BpTasks.Any(k => k.InstanceId == t.BpInstanceId && k.Status == BpTaskStatus.Pending && k.AssignedToEmployeeId == db.Users.Where(u => u.Username == "mgr.marta").Select(u => u.EmployeeId).First()))
            .Select(t => new { t.EmployeeId, Instance = t.BpInstanceId!.Value, Username = db.Users.Where(u => u.EmployeeId == t.EmployeeId).Select(u => u.Username).First() })
            .FirstAsync());
        var marta = await api.ClientAsAsync("mgr.marta");
        var employee = await api.ClientAsAsync(sheet.Username);

        Assert.Equal(HttpStatusCode.NoContent, (await marta.PostAsJsonAsync($"/api/v1/tasks/{await PendingTaskOf(sheet.Instance)}/send-back", new { comment = "Fix Tuesday" })).StatusCode);
        var week = await Read<TimesheetResponse>(await employee.GetAsync($"/api/v1/time/timesheets?week={lastWeek:yyyy-MM-dd}"));
        Assert.Equal(TimesheetStatus.Draft, week.Status);
        Assert.False(week.CanSubmit);
        Assert.Equal("time.resubmit_in_inbox", await CodeOf(await employee.PostAsync($"/api/v1/time/timesheets/{lastWeek:yyyy-MM-dd}/submit", null)));

        Assert.Equal(HttpStatusCode.NoContent, (await employee.PostAsJsonAsync($"/api/v1/tasks/{await PendingTaskOf(sheet.Instance)}/done", new { })).StatusCode);
        Assert.Equal(TimesheetStatus.Submitted, (await Read<TimesheetResponse>(await employee.GetAsync($"/api/v1/time/timesheets?week={lastWeek:yyyy-MM-dd}"))).Status);
        Assert.Equal(HttpStatusCode.NoContent, (await marta.PostAsJsonAsync($"/api/v1/tasks/{await PendingTaskOf(sheet.Instance)}/approve", new { })).StatusCode);
        Assert.Equal(TimesheetStatus.Approved, (await Read<TimesheetResponse>(await employee.GetAsync($"/api/v1/time/timesheets?week={lastWeek:yyyy-MM-dd}"))).Status);
        Assert.Equal(1, await WithDbAsync(db => db.Timesheets.CountAsync(t => t.EmployeeId == sheet.EmployeeId && t.WeekStart == lastWeek)));
    }

    [Fact]
    public async Task Requisition_created_by_hr_goes_first_to_the_hiring_managers_manager()
    {
        var refs = await WithDbAsync(async db => new
        {
            Position = await db.Positions.Where(p => p.Status == Core.Hcm.PositionStatus.Open && p.SupervisoryOrg!.Code == "OPS").Select(p => p.Id).FirstAsync(),
            HiringManager = await db.Users.Where(u => u.Username == "admin.mgr").Select(u => u.EmployeeId).SingleAsync(),
            Director = await db.Employees.Where(e => e.LegalFirstName == "Lucía" && e.LegalLastName == "Romero").Select(e => e.Id).SingleAsync(),
        });
        var hr = await api.ClientAsAsync("hr.global");
        var req = await Read<RequisitionResponse>(await hr.PostAsJsonAsync("/api/v1/requisitions", new { positionId = refs.Position, hiringManagerId = refs.HiringManager }));
        Assert.Equal(refs.HiringManager, req.HiringManagerId);
        var edited = await Read<RequisitionResponse>(await hr.PutAsJsonAsync($"/api/v1/requisitions/{req.Id}", new { positionId = refs.Position, openings = 2 }));
        Assert.Equal(refs.HiringManager, edited.HiringManagerId);
        var process = await Read<ProcessResponse>(await hr.PostAsync($"/api/v1/requisitions/{req.Id}/submit", null));
        var assignee = await WithDbAsync(db => db.BpTasks.Where(t => t.InstanceId == process.Id && t.Status == BpTaskStatus.Pending).Select(t => t.AssignedToEmployeeId).SingleAsync());
        Assert.Equal(refs.Director, assignee);
    }
}
