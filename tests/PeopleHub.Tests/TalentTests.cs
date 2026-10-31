using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PeopleHub.Api.Talent;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Talent;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;

namespace PeopleHub.Tests;

[Trait("Category", "Database")]
[Collection("Database")]
public class TalentTests(ApiFactory api)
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
    public async Task Overdue_mandatory_courses_show_for_the_employee_the_manager_and_in_insights_and_hr_assigns_only_in_scope()
    {
        var anaId = await IdOf("emp.ana");
        var mine = await Read<List<CourseAssignmentResponse>>(await (await api.ClientAsAsync("emp.ana")).GetAsync("/api/v1/learning/assignments"));
        Assert.Contains(mine, a => a.CourseCode == "SEC-AWARE" && a.Overdue);

        var marta = await api.ClientAsAsync("mgr.marta");
        var team = await Read<List<TeamLearningRowResponse>>(await marta.GetAsync("/api/v1/learning/team"));
        Assert.True(team.Single(r => r.EmployeeId == anaId).Overdue >= 1);
        var insights = await Read<InsightsResponse>(await marta.GetAsync("/api/v1/insights"));
        Assert.Contains(insights.OverdueMandatoryByCourse, c => c.Key == "SEC-AWARE" && c.Value >= 1);

        var sofia = await api.ClientAsAsync("hr.sofia");
        var gdpr = await WithDbAsync(db => db.Courses.Where(c => c.Code == "GDPR-BASICS").Select(c => c.Id).SingleAsync());
        var org = await WithDbAsync(async db => (Eng: await db.Orgs.Where(o => o.Code == "ENG").Select(o => o.Id).SingleAsync(), Sal: await db.Orgs.Where(o => o.Code == "SAL").Select(o => o.Id).SingleAsync()));
        var eng = await Read<AssignResultResponse>(await sofia.PostAsJsonAsync("/api/v1/learning/assignments", new { courseId = gdpr, orgId = org.Eng, dueDate = Today.AddDays(30) }));
        Assert.True(eng.Created > 0);
        var sales = await Read<AssignResultResponse>(await sofia.PostAsJsonAsync("/api/v1/learning/assignments", new { courseId = gdpr, orgId = org.Sal, dueDate = Today.AddDays(30) }));
        Assert.Equal(0, sales.Created);
        Assert.Equal(HttpStatusCode.Forbidden, (await marta.PostAsJsonAsync("/api/v1/learning/assignments", new { courseId = gdpr, orgId = org.Eng })).StatusCode);
    }

    [Fact]
    public async Task Review_goes_self_then_manager_then_shared_and_the_employee_sees_the_result_only_after_sharing()
    {
        var ana = await api.ClientAsAsync("emp.ana");
        var review = await Read<ReviewResponse>(await ana.GetAsync("/api/v1/performance/reviews/me"));
        Assert.Equal(ReviewStatus.NotStarted, review.Status);
        Assert.True(review.CanEditSelf);

        object Goals(int a, int b) => new[] { new { id = (int?)review.Goals[0].Id, title = review.Goals[0].Title, weightPct = a, rating = 4 }, new { id = (int?)review.Goals[1].Id, title = review.Goals[1].Title, weightPct = b, rating = 3 } };
        var bad = await ana.PutAsJsonAsync($"/api/v1/performance/reviews/{review.Id}/self", new { comments = "x", goals = Goals(50, 40), submit = true });
        Assert.Equal("performance.weights_not_100", await CodeOf(bad));
        var self = await Read<ReviewResponse>(await ana.PutAsJsonAsync($"/api/v1/performance/reviews/{review.Id}/self", new { comments = "Delivered the API", goals = Goals(60, 40), submit = true }));
        Assert.Equal(ReviewStatus.SelfSubmitted, self.Status);

        var marta = await api.ClientAsAsync("mgr.marta");
        var team = await Read<List<ReviewResponse>>(await marta.GetAsync("/api/v1/performance/team"));
        Assert.True(team.Single(r => r.Id == review.Id).CanEditManager);
        var goals = self.Goals.Select(g => new { id = g.Id, rating = 4 }).ToArray();
        var submitted = await Read<ReviewResponse>(await marta.PutAsJsonAsync($"/api/v1/performance/reviews/{review.Id}/manager", new { comments = "Great half year", overallRating = 4, goals, submit = true }));
        Assert.Equal(ReviewStatus.ManagerSubmitted, submitted.Status);

        var before = await Read<ReviewResponse>(await ana.GetAsync("/api/v1/performance/reviews/me"));
        Assert.Null(before.ManagerComments);
        Assert.Null(before.OverallRating);
        Assert.All(before.Goals, g => Assert.Null(g.ManagerRating));

        await Read<ReviewResponse>(await marta.PostAsync($"/api/v1/performance/reviews/{review.Id}/share", null));
        var after = await Read<ReviewResponse>(await ana.GetAsync("/api/v1/performance/reviews/me"));
        Assert.Equal("Great half year", after.ManagerComments);
        Assert.Equal(4, after.OverallRating);

        Assert.Equal(HttpStatusCode.NotFound, (await (await api.ClientAsAsync("emp.luis")).GetAsync($"/api/v1/performance/reviews/{review.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await (await api.ClientAsAsync("hr.sofia")).GetAsync($"/api/v1/performance/reviews/{review.Id}")).StatusCode);
    }

    [Fact]
    public async Task Internal_application_is_seen_by_the_hiring_manager_only_and_hire_starts_the_normal_hire_process()
    {
        var ana = await api.ClientAsAsync("emp.ana");
        var postings = await Read<List<JobPostingResponse>>(await ana.GetAsync("/api/v1/jobs"));
        var qa = postings.Single(p => p.Title == "QA Engineer");
        Assert.Equal(HttpStatusCode.Created, (await ana.PostAsJsonAsync($"/api/v1/jobs/{qa.Id}/apply", new { note = "I would like to move to QA" })).StatusCode);
        Assert.Equal("recruiting.already_applied", await CodeOf(await ana.PostAsJsonAsync($"/api/v1/jobs/{qa.Id}/apply", new { })));

        var leadFe = await api.ClientAsAsync(await WithDbAsync(db => db.Users.Where(u => u.Employee!.LegalFirstName == "Daniel" && u.Employee.LegalLastName == "Castro").Select(u => u.Username).SingleAsync()));
        var pipeline = await Read<List<ApplicationResponse>>(await leadFe.GetAsync($"/api/v1/requisitions/{qa.Id}/applications"));
        Assert.Contains(pipeline, a => a.Internal && a.Email.StartsWith("ana."));

        var marta = await api.ClientAsAsync("mgr.marta");
        Assert.Equal(HttpStatusCode.NotFound, (await marta.GetAsync($"/api/v1/requisitions/{qa.Id}/applications")).StatusCode);
        var mine = await Read<List<RequisitionResponse>>(await marta.GetAsync("/api/v1/requisitions"));
        var martaId = await IdOf("mgr.marta");
        Assert.All(mine, r => Assert.Equal(martaId, r.HiringManagerId));

        var swe = mine.Single(r => r.Status == RequisitionStatus.Open && r.PositionTitle == "Senior Software Engineer");
        var offer = (await Read<List<ApplicationResponse>>(await marta.GetAsync($"/api/v1/requisitions/{swe.Id}/applications"))).Single(a => a.Stage == ApplicationStage.Offer);
        var refs = await WithDbAsync(async db => (Cc: await db.CostCenters.Select(c => c.Id).FirstAsync(), Loc: await db.Locations.Select(l => l.Id).FirstAsync()));
        var body = new { startDate = Today.AddDays(20), birthDate = new DateOnly(1992, 4, 2), costCenterId = refs.Cc, locationId = refs.Loc };
        Assert.Equal(HttpStatusCode.Forbidden, (await marta.PostAsJsonAsync($"/api/v1/applications/{offer.Id}/hire", body)).StatusCode);

        var process = await Read<ProcessResponse>(await (await api.ClientAsAsync("hr.global")).PostAsJsonAsync($"/api/v1/applications/{offer.Id}/hire", body));
        Assert.Equal(BpDefinitions.Hire, process.DefinitionKey);
        Assert.Equal(EmployeeStatus.PendingHire, await WithDbAsync(db => db.Employees.Where(e => e.Id == process.SubjectEmployeeId).Select(e => e.Status).SingleAsync()));
        Assert.Equal(ApplicationStage.Hired, await WithDbAsync(db => db.Applications.Where(a => a.Id == offer.Id).Select(a => a.Stage).SingleAsync()));
    }

    [Fact]
    public async Task Requisition_needs_the_hiring_managers_manager_then_hr_and_managers_stay_in_their_orgs()
    {
        var marta = await api.ClientAsAsync("mgr.marta");
        var positions = await WithDbAsync(async db => (
            Eng: await db.Positions.Where(p => p.Status == PositionStatus.Open && p.SupervisoryOrg!.Code == "ENG-BE" && !db.Requisitions.Any(r => r.PositionId == p.Id)).Select(p => p.Id).FirstAsync(),
            Ops: await db.Positions.Where(p => p.Status == PositionStatus.Open && p.SupervisoryOrg!.Code == "OPS").Select(p => p.Id).FirstAsync()));

        Assert.Equal(HttpStatusCode.Forbidden, (await marta.PostAsJsonAsync("/api/v1/requisitions", new { positionId = positions.Ops })).StatusCode);
        var req = await Read<RequisitionResponse>(await marta.PostAsJsonAsync("/api/v1/requisitions", new { positionId = positions.Eng, isInternalPosting = true, description = "Backend engineer" }));
        var process = await Read<ProcessResponse>(await marta.PostAsync($"/api/v1/requisitions/{req.Id}/submit", null));

        var first = await WithDbAsync(db => db.BpTasks.Where(t => t.InstanceId == process.Id && t.Status == BpTaskStatus.Pending).Select(t => t.AssignedToEmployeeId).SingleAsync());
        Assert.Equal(await IdOf("dir.pablo"), first);
        Assert.Equal(HttpStatusCode.NoContent, (await (await api.ClientAsAsync("dir.pablo")).PostAsJsonAsync($"/api/v1/tasks/{await PendingTaskOf(process.Id)}/approve", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await (await api.ClientAsAsync("hr.sofia")).PostAsJsonAsync($"/api/v1/tasks/{await PendingTaskOf(process.Id)}/approve", new { })).StatusCode);

        var opened = (await Read<List<RequisitionResponse>>(await marta.GetAsync("/api/v1/requisitions"))).Single(r => r.Id == req.Id);
        Assert.Equal(RequisitionStatus.Open, opened.Status);
        Assert.Contains(await Read<List<JobPostingResponse>>(await (await api.ClientAsAsync("emp.luis")).GetAsync("/api/v1/jobs")), j => j.Id == req.Id);
    }

    [Fact]
    public async Task Insights_follow_the_scope_and_admin_sees_only_usage()
    {
        var marta = await Read<InsightsResponse>(await (await api.ClientAsAsync("mgr.marta")).GetAsync("/api/v1/insights"));
        var hr = await Read<InsightsResponse>(await (await api.ClientAsAsync("hr.global")).GetAsync("/api/v1/insights"));
        Assert.InRange(marta.People, 1, 12);
        Assert.True(hr.People > marta.People);

        var admin = await api.ClientAsAsync("admin.hris");
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync("/api/v1/insights")).StatusCode);
        var usage = await Read<UsageResponse>(await admin.GetAsync("/api/v1/insights/usage"));
        Assert.Contains(usage.Processes, p => p.Key == BpDefinitions.TimeOff);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await api.ClientAsAsync("mgr.marta")).GetAsync("/api/v1/insights/usage")).StatusCode);
    }
}
