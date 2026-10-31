using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;
using PeopleHub.Data.Seed;

namespace PeopleHub.Tests;

[Trait("Category", "Database")]
[Collection("Database")]
public class ProcessTests(ApiFactory api)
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

    private Task<int> IdOfGenerated(string orgCode, int skip) =>
        WithDbAsync(db => db.Assignments.AsOf(Today)
            .Where(a => a.SupervisoryOrg!.Code == orgCode && a.Employee!.Status == EmployeeStatus.Active
                && !db.BpInstances.Any(i => i.SubjectEmployeeId == a.EmployeeId && i.Status == InstanceStatus.InProgress && i.Definition!.Module == "hcm")
                && !db.Users.Any(u => u.EmployeeId == a.EmployeeId && u.Username.Contains(".") && (u.Username.StartsWith("emp.") || u.Username.StartsWith("mgr."))))
            .OrderBy(a => a.EmployeeId).Skip(skip).Select(a => a.EmployeeId).FirstAsync());

    private Task<int> PendingTaskOf(int instanceId) =>
        WithDbAsync(db => db.BpTasks.Where(t => t.InstanceId == instanceId && t.Status == BpTaskStatus.Pending).Select(t => t.Id).SingleAsync());

    private static async Task<string?> CodeOf(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString();

    private static async Task<ProcessResponse> Started(HttpResponseMessage r)
    {
        Assert.True(r.StatusCode == HttpStatusCode.Created, await r.Content.ReadAsStringAsync());
        return (await r.Content.ReadFromJsonAsync<ProcessResponse>(Json))!;
    }

    [Fact]
    public async Task Hire_is_approved_by_another_hr_then_onboarded_and_the_new_person_can_sign_in()
    {
        var hrGlobal = await api.ClientAsAsync("hr.global");
        var refs = await WithDbAsync(async db => new
        {
            Position = await db.Positions.Where(p => p.Status == PositionStatus.Open && p.SupervisoryOrg!.Code == "PEO").Select(p => new { p.Id, p.SupervisoryOrgId }).FirstAsync(),
            Cc = await db.CostCenters.Select(c => c.Id).FirstAsync(),
            Loc = await db.Locations.Select(l => l.Id).FirstAsync(),
        });
        var carlaId = await IdOf("hrmgr.carla");

        var process = await Started(await hrGlobal.PostAsJsonAsync("/api/v1/employees/hire", new
        {
            legalFirstName = "Test",
            legalLastName = "Hire" + Guid.NewGuid().ToString("N")[..6],
            birthDate = "1990-05-01",
            hireDate = Today.ToString("yyyy-MM-dd"),
            positionId = refs.Position.Id,
            supervisoryOrgId = refs.Position.SupervisoryOrgId,
            managerId = carlaId,
            costCenterId = refs.Cc,
            locationId = refs.Loc,
        }));

        // The initiator cannot approve their own request.
        var task = await PendingTaskOf(process.Id);
        var self = await hrGlobal.PostAsJsonAsync($"/api/v1/tasks/{task}/approve", new { });
        Assert.Equal(HttpStatusCode.Forbidden, self.StatusCode);
        Assert.Equal("bp.self_approval", await CodeOf(self));

        // hr.sofia's scope (Engineering, Operations) does not cover People: she does not see the task.
        var sofiaTasks = await (await api.ClientAsAsync("hr.sofia")).GetFromJsonAsync<List<TaskResponse>>("/api/v1/tasks", Json);
        Assert.DoesNotContain(sofiaTasks!, t => t.Id == task);

        var carla = await api.ClientAsAsync("hrmgr.carla");
        Assert.Equal(HttpStatusCode.NoContent, (await carla.PostAsJsonAsync($"/api/v1/tasks/{task}/approve", new { comment = "ok" })).StatusCode);
        var onboarding = await PendingTaskOf(process.Id);
        Assert.Equal(HttpStatusCode.NoContent, (await carla.PostAsJsonAsync($"/api/v1/tasks/{onboarding}/done", new { })).StatusCode);

        var detail = await carla.GetFromJsonAsync<ProcessDetailResponse>($"/api/v1/processes/{process.Id}", Json);
        Assert.Equal(InstanceStatus.Completed, detail!.Process.Status);
        Assert.Equal("Employee", detail.Payload.GetProperty("workerType").GetString());
        Assert.Contains(detail.Events, e => e.Type == BpEventType.Completed);

        var username = await WithDbAsync(db => db.Users.Where(u => u.EmployeeId == process.SubjectEmployeeId).Select(u => u.Username).SingleAsync());
        var login = await api.CreateClient().PostAsJsonAsync("/api/v1/auth/login", new { username, password = DevSeeder.DevPassword });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
    }

    [Fact]
    public async Task Future_dated_job_change_shows_old_values_today_and_new_values_after_the_date()
    {
        var ana = await IdOf("emp.ana");
        var effective = Today.AddDays(60);
        var process = await Started(await (await api.ClientAsAsync("hr.global")).PostAsJsonAsync($"/api/v1/employees/{ana}/change-job",
            new { effectiveDate = effective.ToString("yyyy-MM-dd"), fte = 0.9, reasonCode = "WorkingTimeChange" }));

        await AssertAct("mgr.marta", await PendingTaskOf(process.Id), "approve", HttpStatusCode.NoContent);
        await AssertAct("hrmgr.carla", await PendingTaskOf(process.Id), "approve", HttpStatusCode.NoContent);

        var (now, later, rows) = await WithDbAsync(async db => (
            await db.Assignments.AsOf(Today).Where(a => a.EmployeeId == ana).Select(a => a.Fte).SingleAsync(),
            await db.Assignments.AsOf(effective).Where(a => a.EmployeeId == ana).Select(a => a.Fte).SingleAsync(),
            await db.Assignments.Where(a => a.EmployeeId == ana).ToListAsync()));
        Assert.Equal(1.0m, now);
        Assert.Equal(0.9m, later);
        Assert.False(EffectiveDating.HasOverlap(rows));
        Assert.True(await WithDbAsync(db => db.AuditLogs.AnyAsync(a => a.Entity == nameof(EmployeeAssignment))), "change is audited");
    }

    [Fact]
    public async Task Denial_needs_a_comment_and_leaves_no_change()
    {
        var subject = await IdOfGenerated("ENG-BE", 0);
        var before = await WithDbAsync(db => db.Assignments.CountAsync(a => a.EmployeeId == subject));
        var process = await Started(await (await api.ClientAsAsync("hr.global")).PostAsJsonAsync($"/api/v1/employees/{subject}/change-job",
            new { effectiveDate = Today.AddDays(40).ToString("yyyy-MM-dd"), fte = 0.5, reasonCode = "WorkingTimeChange" }));
        var task = await PendingTaskOf(process.Id);

        var marta = await api.ClientAsAsync("mgr.marta");
        var noComment = await marta.PostAsJsonAsync($"/api/v1/tasks/{task}/deny", new { });
        Assert.Equal(HttpStatusCode.BadRequest, noComment.StatusCode);
        Assert.Equal("bp.comment_required", await CodeOf(noComment));

        Assert.Equal(HttpStatusCode.NoContent, (await marta.PostAsJsonAsync($"/api/v1/tasks/{task}/deny", new { comment = "Not now" })).StatusCode);
        Assert.Equal(before, await WithDbAsync(db => db.Assignments.CountAsync(a => a.EmployeeId == subject)));
        Assert.Equal(InstanceStatus.Denied, await WithDbAsync(db => db.BpInstances.Where(i => i.Id == process.Id).Select(i => i.Status).SingleAsync()));
    }

    [Fact]
    public async Task Send_back_returns_to_the_initiator_who_resubmits_to_the_same_approver()
    {
        var subject = await IdOfGenerated("ENG-BE", 0);
        var hrGlobal = await api.ClientAsAsync("hr.global");
        var process = await Started(await hrGlobal.PostAsJsonAsync($"/api/v1/employees/{subject}/change-job",
            new { effectiveDate = Today.AddDays(50).ToString("yyyy-MM-dd"), fte = 0.6, reasonCode = "WorkingTimeChange" }));

        await AssertAct("mgr.marta", await PendingTaskOf(process.Id), "send-back", HttpStatusCode.NoContent, "Check dates");
        var fix = await PendingTaskOf(process.Id);
        var fixTask = (await hrGlobal.GetFromJsonAsync<List<TaskResponse>>("/api/v1/tasks", Json))!.Single(t => t.Id == fix);
        Assert.Equal(0, fixTask.StepOrder);

        Assert.Equal(HttpStatusCode.NoContent, (await hrGlobal.PostAsJsonAsync($"/api/v1/tasks/{fix}/done", new { })).StatusCode);
        var again = await WithDbAsync(db => db.BpTasks.Where(t => t.InstanceId == process.Id && t.Status == BpTaskStatus.Pending)
            .Select(t => new { t.StepOrder, t.AssignedToEmployeeId }).SingleAsync());
        Assert.Equal(1, again.StepOrder);
        Assert.Equal(await IdOf("mgr.marta"), again.AssignedToEmployeeId);
    }

    [Fact]
    public async Task Delegated_task_goes_to_the_delegate_and_a_double_approval_conflicts()
    {
        // Seed: dir.pablo delegates to mgr.marta for 14 days. A change for Pablo's report (Daniel) goes to Marta.
        var daniel = await WithDbAsync(db => db.Users.Where(u => u.Employee!.LegalFirstName == "Daniel" && u.Employee.LegalLastName == "Castro")
            .Select(u => u.EmployeeId).SingleAsync());
        var process = await Started(await (await api.ClientAsAsync("hr.global")).PostAsJsonAsync($"/api/v1/employees/{daniel}/change-job",
            new { effectiveDate = Today.AddDays(70).ToString("yyyy-MM-dd"), fte = 0.8, reasonCode = "WorkingTimeChange" }));

        var task = await WithDbAsync(db => db.BpTasks.SingleAsync(t => t.InstanceId == process.Id && t.Status == BpTaskStatus.Pending));
        Assert.Equal(await IdOf("mgr.marta"), task.AssignedToEmployeeId);
        Assert.Equal(await IdOf("dir.pablo"), task.DelegatedFromEmployeeId);

        var marta = await api.ClientAsAsync("mgr.marta");
        var results = await Task.WhenAll(
            marta.PostAsJsonAsync($"/api/v1/tasks/{task.Id}/approve", new { }),
            marta.PostAsJsonAsync($"/api/v1/tasks/{task.Id}/approve", new { }));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.NoContent);
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Batch_reports_partial_success()
    {
        var marta = await api.ClientAsAsync("mgr.marta");
        var pending = (await marta.GetFromJsonAsync<List<TaskResponse>>("/api/v1/tasks", Json))!
            .Where(t => t.DefinitionKey == BpDefinitions.ChangeJob).Select(t => t.Id).Take(1).ToList();
        Assert.NotEmpty(pending);

        var r = await marta.PostAsJsonAsync("/api/v1/tasks/batch", new { taskIds = pending.Append(999999).ToArray(), action = "Approve" }, Json);
        var items = (await r.Content.ReadFromJsonAsync<List<BatchItemResponse>>(Json))!;
        Assert.True(items.Single(i => i.TaskId == pending[0]).Ok);
        Assert.Equal("bp.task_not_found", items.Single(i => i.TaskId == 999999).Code);
    }

    [Fact]
    public async Task Out_of_scope_and_missing_permission_are_refused()
    {
        var luis = await IdOf("emp.luis");
        var body = new { effectiveDate = Today.AddDays(30).ToString("yyyy-MM-dd"), fte = 0.5, reasonCode = "X" };

        var sofia = await (await api.ClientAsAsync("hr.sofia")).PostAsJsonAsync($"/api/v1/employees/{luis}/change-job", body);
        Assert.Equal(HttpStatusCode.NotFound, sofia.StatusCode);

        var marta = await (await api.ClientAsAsync("mgr.marta")).PostAsJsonAsync($"/api/v1/employees/{luis}/change-job", body);
        Assert.Equal(HttpStatusCode.NotFound, marta.StatusCode);

        var ana = await (await api.ClientAsAsync("emp.ana")).PostAsJsonAsync($"/api/v1/employees/{luis}/change-job", body);
        Assert.Equal(HttpStatusCode.Forbidden, ana.StatusCode);

        var admin = await (await api.ClientAsAsync("admin.hris")).PostAsJsonAsync("/api/v1/employees/hire", new { });
        Assert.Equal(HttpStatusCode.Forbidden, admin.StatusCode);
    }

    private async Task AssertAct(string username, int taskId, string action, HttpStatusCode expected, string? comment = null)
    {
        var r = await (await api.ClientAsAsync(username)).PostAsJsonAsync($"/api/v1/tasks/{taskId}/{action}", new { comment });
        Assert.True(r.StatusCode == expected, $"{username} {action} task {taskId}: {(int)r.StatusCode} {await r.Content.ReadAsStringAsync()}");
    }
}
