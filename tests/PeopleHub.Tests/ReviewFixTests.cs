using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PeopleHub.Api.Hcm;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;
using PeopleHub.Data.Seed;

namespace PeopleHub.Tests;

/// <summary>Regression tests for the findings of the independent review (2026-10-31).</summary>
[Trait("Category", "Database")]
[Collection("Database")]
public class ReviewFixTests(ApiFactory api)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.Now);

    private async Task<T> WithDb<T>(Func<PeopleHubDbContext, Task<T>> work)
    {
        using var scope = api.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<PeopleHubDbContext>());
    }

    private Task<int> IdOf(string username) =>
        WithDb(db => db.Users.Where(u => u.Username == username).Select(u => u.EmployeeId).SingleAsync());

    private static async Task<string?> CodeOf(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString();

    private async Task<object> HireBody(string orgCode, int? managerId = null, DateOnly? hireDate = null)
    {
        var refs = await WithDb(async db => new
        {
            Position = await db.Positions.Where(p => p.Status == PositionStatus.Open && p.SupervisoryOrg!.Code == orgCode)
                .Select(p => new { p.Id, p.SupervisoryOrgId }).FirstAsync(),
            Cc = await db.CostCenters.Select(c => c.Id).FirstAsync(),
            Loc = await db.Locations.Select(l => l.Id).FirstAsync(),
        });
        return new
        {
            legalFirstName = "Review",
            legalLastName = "Fix" + Guid.NewGuid().ToString("N")[..6],
            birthDate = "1992-02-02",
            hireDate = (hireDate ?? Today).ToString("yyyy-MM-dd"),
            positionId = refs.Position.Id,
            supervisoryOrgId = refs.Position.SupervisoryOrgId,
            managerId = managerId ?? await IdOf("mgr.marta"),
            costCenterId = refs.Cc,
            locationId = refs.Loc,
        };
    }

    [Fact]
    public async Task Scoped_hr_sees_and_approves_a_future_hire_in_their_orgs()
    {
        var r = await (await api.ClientAsAsync("hr.global")).PostAsJsonAsync("/api/v1/employees/hire", await HireBody("ENG-BE", hireDate: Today.AddDays(7)));
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        var process = (await r.Content.ReadFromJsonAsync<ProcessResponse>(Json))!;

        var sofia = await api.ClientAsAsync("hr.sofia");
        var tasks = (await sofia.GetFromJsonAsync<List<TaskResponse>>("/api/v1/tasks", Json))!;
        var task = Assert.Single(tasks, t => t.InstanceId == process.Id);
        Assert.Equal(HttpStatusCode.NoContent, (await sofia.PostAsJsonAsync($"/api/v1/tasks/{task.Id}/approve", new { })).StatusCode);
    }

    [Fact]
    public async Task A_delegation_never_routes_a_task_to_its_own_subject()
    {
        var marta = await api.ClientAsAsync("mgr.marta");
        var ana = await IdOf("emp.ana");
        var created = await marta.PostAsJsonAsync("/api/v1/delegations",
            new { delegateId = ana, fromDate = Today.ToString("yyyy-MM-dd"), toDate = Today.AddDays(3).ToString("yyyy-MM-dd") });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var hrGlobal = await api.ClientAsAsync("hr.global");
        ProcessResponse? process = null;
        try
        {
            var r = await hrGlobal.PostAsJsonAsync($"/api/v1/employees/{ana}/change-job",
                new { effectiveDate = Today.AddDays(90).ToString("yyyy-MM-dd"), fte = 0.7, reasonCode = "WorkingTimeChange" });
            Assert.Equal(HttpStatusCode.Created, r.StatusCode);
            process = (await r.Content.ReadFromJsonAsync<ProcessResponse>(Json))!;
            var assignee = await WithDb(db => db.BpTasks.Where(t => t.InstanceId == process.Id && t.Status == BpTaskStatus.Pending)
                .Select(t => t.AssignedToEmployeeId).SingleAsync());
            Assert.Equal(await IdOf("mgr.marta"), assignee);

            // The subject cannot open the process either.
            var anaClient = await api.ClientAsAsync("emp.ana");
            Assert.Equal(HttpStatusCode.NotFound, (await anaClient.GetAsync($"/api/v1/processes/{process.Id}")).StatusCode);
        }
        finally
        {
            await marta.DeleteAsync(created.Headers.Location);

            // One open HR process per employee: leave Ana free for the other tests.
            if (process is not null)
            {
                await hrGlobal.PostAsync($"/api/v1/processes/{process.Id}/cancel", null);
            }
        }
    }

    [Fact]
    public async Task A_past_termination_date_blocks_sign_in()
    {
        var user = await WithDb(db => db.Users.Where(u => u.IsActive && u.Employee!.Status == EmployeeStatus.Active
                && u.Employee.TerminationDate == null && u.Username.Contains("."))
            .OrderByDescending(u => u.Id).Select(u => new { u.Username, u.EmployeeId }).FirstAsync());
        await WithDb(db => db.Employees.Where(e => e.Id == user.EmployeeId).ExecuteUpdateAsync(s => s.SetProperty(e => e.TerminationDate, Today.AddDays(-1))));
        try
        {
            var r = await api.CreateClient().PostAsJsonAsync("/api/v1/auth/login", new { username = user.Username, password = DevSeeder.DevPassword });
            Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        }
        finally
        {
            await WithDb(db => db.Employees.Where(e => e.Id == user.EmployeeId).ExecuteUpdateAsync(s => s.SetProperty(e => e.TerminationDate, (DateOnly?)null)));
        }
    }

    [Fact]
    public async Task Employees_without_job_access_cannot_look_into_future_dates()
    {
        // Seed: one Operations employee has a future-dated manager change.
        var future = await WithDb(db => db.Assignments.Where(a => a.EffectiveFrom > Today && a.ReasonCode == "ManagerChange" && a.BpInstanceId == null)
            .Select(a => new { a.EmployeeId, a.EffectiveFrom, a.ManagerId }).FirstAsync());
        var url = $"/api/v1/employees/{future.EmployeeId}?asOf={future.EffectiveFrom.AddDays(1):yyyy-MM-dd}";

        var asAna = await (await api.ClientAsAsync("emp.ana")).GetFromJsonAsync<EmployeeDetailResponse>(url, Json);
        Assert.Equal(Today, asAna!.AsOf);
        Assert.NotEqual(future.ManagerId, asAna.Card.ManagerId);

        var asHr = await (await api.ClientAsAsync("hr.global")).GetFromJsonAsync<EmployeeDetailResponse>(url, Json);
        Assert.Equal(future.ManagerId, asHr!.Card.ManagerId);
    }

    [Fact]
    public async Task Password_hashes_never_reach_the_audit_log()
    {
        var admin = await api.ClientAsAsync("admin.hris");
        var userId = await WithDb(db => db.Users.Where(u => u.Username == "emp.luis").Select(u => u.Id).SingleAsync());
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/api/v1/admin/users/{userId}/reset-password", null)).StatusCode);
        await api.CreateClient().PostAsJsonAsync("/api/v1/auth/login", new { username = "emp.luis", password = "wrong" });
        await api.CreateClient().PostAsJsonAsync("/api/v1/auth/login", new { username = "emp.luis", password = DevSeeder.DevPassword });

        Assert.False(await WithDb(db => db.AuditLogs.AnyAsync(a => a.ChangesJson.Contains("PasswordHash") || a.ChangesJson.Contains("FailedCount"))));
    }

    [Fact]
    public async Task Unknown_reference_ids_are_a_400_not_a_500()
    {
        var r = await (await api.ClientAsAsync("hr.global")).PostAsJsonAsync("/api/v1/employees/hire", await HireBody("PEO", managerId: 99_999_999));
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal("db.reference_not_found", await CodeOf(r));
    }

    [Fact]
    public async Task Scoped_hr_audit_only_shows_people_in_scope()
    {
        var luis = await IdOf("emp.luis");
        var luisAssignments = await WithDb(db => db.Assignments.Where(a => a.EmployeeId == luis).Select(a => a.Id.ToString()).ToListAsync());
        var page = await (await api.ClientAsAsync("hr.sofia")).GetFromJsonAsync<PageResponse<Api.Admin.AuditEntryResponse>>("/api/v1/admin/audit?pageSize=200", Json);
        Assert.DoesNotContain(page!.Items, a => (a.Entity == nameof(Employee) && a.EntityId == luis.ToString())
            || (a.Entity == nameof(EmployeeAssignment) && luisAssignments.Contains(a.EntityId)));
    }
}
