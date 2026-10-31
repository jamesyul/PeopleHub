using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PeopleHub.Api.Absence;
using PeopleHub.Api.Time;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Absence;
using PeopleHub.Core.Time;
using PeopleHub.Core.Workflow;
using PeopleHub.Data;

namespace PeopleHub.Tests;

[Trait("Category", "Database")]
[Collection("Database")]
public class TimeAbsenceTests(ApiFactory api)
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

    private Task<string> UsernameOfAsync(string employeeNumberOrName) =>
        WithDbAsync(db => db.Users.Where(u => u.Employee!.LegalFirstName + " " + u.Employee.LegalLastName == employeeNumberOrName).Select(u => u.Username).SingleAsync());

    private static async Task<string?> CodeOf(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString();

    private static async Task<T> Read<T>(HttpResponseMessage r)
    {
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode}: {await r.Content.ReadAsStringAsync()}");
        return (await r.Content.ReadFromJsonAsync<T>(Json))!;
    }

    [Fact]
    public async Task Check_in_then_check_out_and_a_second_open_entry_is_rejected()
    {
        var ana = await api.ClientAsAsync("emp.ana");
        var entry = await Read<TimeEntryResponse>(await ana.PostAsJsonAsync("/api/v1/time/check-in", new { source = "Mobile" }));
        try
        {
            Assert.Null(entry.CheckOutAt);
            Assert.Equal(TimeSource.Mobile, entry.Source);
            Assert.True(Math.Abs((entry.CheckInAt - DateTimeOffset.UtcNow).TotalMinutes) < 2, "stored instant is server UTC now");

            var again = await ana.PostAsJsonAsync("/api/v1/time/check-in", new { source = "Web" });
            Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
            Assert.Equal("time.already_checked_in", await CodeOf(again));

            var today = await Read<TimeTodayResponse>(await ana.GetAsync("/api/v1/time/today"));
            Assert.Equal(entry.Id, today.Open?.Id);

            var done = await Read<TimeEntryResponse>(await ana.PostAsync("/api/v1/time/check-out", null));
            Assert.NotNull(done.CheckOutAt);
            Assert.Equal(HttpStatusCode.Conflict, (await ana.PostAsync("/api/v1/time/check-out", null)).StatusCode);
        }
        finally
        {
            await ana.DeleteAsync($"/api/v1/time/entries/{entry.Id}");
        }
    }

    [Fact]
    public async Task Manual_entries_need_a_reason_do_not_overlap_and_respect_the_month_lock_until_hr_reopens()
    {
        var luis = await api.ClientAsAsync("emp.luis");
        var luisId = await IdOf("emp.luis");

        // Saturday of a past week in a locked month; its sheet is set back to Draft so only the lock blocks the entry.
        var lockedMonth = new DateOnly(Today.Year, Today.Month, 1).AddMonths(Today.Day >= TimePeriods.LockDay ? -1 : -2);
        var saturday = TimePeriods.WeekStartOf(lockedMonth.AddDays(14)).AddDays(5);
        await WithDbAsync(db => db.Timesheets.Where(t => t.EmployeeId == luisId && t.WeekStart == TimePeriods.WeekStartOf(saturday))
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.Status, TimesheetStatus.Draft)));
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Madrid");
        DateTimeOffset At(DateOnly d, int hour) => new(TimeZoneInfo.ConvertTimeToUtc(d.ToDateTime(new TimeOnly(hour, 0)), zone), TimeSpan.Zero);
        object Body(DateOnly d, string? reason = "Forgot to check in") => new { checkInAt = At(d, 9), checkOutAt = At(d, 13), breakMinutes = 0, reason };

        var noReason = await luis.PostAsJsonAsync("/api/v1/time/entries", Body(saturday, null));
        Assert.Equal(HttpStatusCode.BadRequest, noReason.StatusCode);

        var locked = await luis.PostAsJsonAsync("/api/v1/time/entries", Body(saturday));
        Assert.Equal("time.period_locked", await CodeOf(locked));

        var hr = await api.ClientAsAsync("hr.global");
        var reopen = await hr.PostAsJsonAsync($"/api/v1/time/periods/{saturday.Year}/{saturday.Month}/reopen", new { until = Today, reason = "Late corrections" });
        Assert.Equal(HttpStatusCode.NoContent, reopen.StatusCode);
        try
        {
            var created = await Read<TimeEntryResponse>(await luis.PostAsJsonAsync("/api/v1/time/entries", Body(saturday)));
            Assert.Equal(TimeSource.Manual, created.Source);
            Assert.Equal(240, created.WorkedMinutes);

            var overlap = await luis.PostAsJsonAsync("/api/v1/time/entries",
                new { checkInAt = At(saturday, 12), checkOutAt = At(saturday, 14), breakMinutes = 0, reason = "Again" });
            Assert.Equal("time.overlap", await CodeOf(overlap));
            Assert.Equal(HttpStatusCode.NoContent, (await luis.DeleteAsync($"/api/v1/time/entries/{created.Id}")).StatusCode);
        }
        finally
        {
            await WithDbAsync(db => db.TimePeriodReopens.ExecuteDeleteAsync());
        }

        Assert.Equal(HttpStatusCode.Forbidden, (await luis.PostAsJsonAsync("/api/v1/time/periods/2026/1/reopen", new { until = Today, reason = "x" })).StatusCode);
    }

    [Fact]
    public async Task Submitted_week_is_approved_by_the_manager_and_its_entries_lock()
    {
        var luis = await api.ClientAsAsync("emp.luis");
        var week = TimePeriods.WeekStartOf(Today);
        var sheet = await Read<TimesheetResponse>(await luis.GetAsync($"/api/v1/time/timesheets?week={week:yyyy-MM-dd}"));
        Assert.Equal(TimesheetStatus.Draft, sheet.Status);
        Assert.True(sheet.CanSubmit);

        var submitted = await Read<TimesheetResponse>(await luis.PostAsync($"/api/v1/time/timesheets/{week:yyyy-MM-dd}/submit", null));
        Assert.Equal(TimesheetStatus.Submitted, submitted.Status);
        Assert.Equal(HttpStatusCode.Conflict, (await luis.PostAsync($"/api/v1/time/timesheets/{week:yyyy-MM-dd}/submit", null)).StatusCode);

        var lead = await api.ClientAsAsync(await UsernameOfAsync("Carmen Vega"));
        var team = await Read<List<TeamTimesheetResponse>>(await lead.GetAsync($"/api/v1/time/team/timesheets?week={week:yyyy-MM-dd}"));
        var row = team.Single(r => r.EmployeeId == submitted.Entries[0].EmployeeId);
        Assert.NotNull(row.TaskId);
        Assert.Equal(HttpStatusCode.NoContent, (await lead.PostAsJsonAsync($"/api/v1/tasks/{row.TaskId}/approve", new { })).StatusCode);

        var approved = await Read<TimesheetResponse>(await luis.GetAsync($"/api/v1/time/timesheets?week={week:yyyy-MM-dd}"));
        Assert.Equal(TimesheetStatus.Approved, approved.Status);
        Assert.All(approved.Entries, e => Assert.Equal(TimeEntryStatus.Approved, e.Status));
        Assert.All(approved.Entries, e => Assert.False(e.Editable));
        Assert.Equal("time.week_submitted", await CodeOf(await luis.DeleteAsync($"/api/v1/time/entries/{approved.Entries[0].Id}")));
    }

    [Fact]
    public async Task Request_over_the_balance_is_blocked_and_deny_or_cancel_restore_the_balance_exactly()
    {
        var ana = await api.ClientAsAsync("emp.ana");
        var types = await Read<AbsenceTypesResponse>(await ana.GetAsync("/api/v1/absence/types"));
        var personal = types.AbsenceTypes.Single(t => t.Code == "PERSONAL");
        var annual = types.AbsenceTypes.Single(t => t.Code == "ANNUAL");

        // Four weeks ahead (Wednesday-Thursday): free of the seeded requests.
        var start = TimePeriods.WeekStartOf(Today).AddDays(7 * 4 + 2);
        object Body(int typeId, DateOnly s, DateOnly e) => new { absenceTypeId = typeId, startDate = s, endDate = e };

        var preview = await Read<AbsencePreviewResponse>(await ana.PostAsJsonAsync("/api/v1/absence/preview", Body(personal.Id, start, start.AddDays(8))));
        Assert.True(preview.Exceeds);
        var over = await ana.PostAsJsonAsync("/api/v1/absence/requests", Body(personal.Id, start, start.AddDays(8)));
        Assert.Equal("absence.insufficient_balance", await CodeOf(over));

        async Task<decimal> Available() =>
            (await Read<List<BalanceResponse>>(await ana.GetAsync($"/api/v1/absence/balances?year={start.Year}"))).Single(b => b.Code == "ANNUAL").Available;
        var before = await Available();

        var request = await Read<AbsenceRequestResponse>(await ana.PostAsJsonAsync("/api/v1/absence/requests", Body(annual.Id, start, start.AddDays(1))));
        Assert.Equal(2m, request.Days);
        Assert.Equal(before - 2, await Available());

        var marta = await api.ClientAsAsync("mgr.marta");
        var task = await WithDbAsync(db => db.BpTasks.Where(t => t.InstanceId == request.ProcessId && t.Status == BpTaskStatus.Pending).Select(t => t.Id).SingleAsync());
        Assert.Equal(HttpStatusCode.NoContent, (await marta.PostAsJsonAsync($"/api/v1/tasks/{task}/deny", new { comment = "Release planned that week" })).StatusCode);
        Assert.Equal(before, await Available());

        var again = await Read<AbsenceRequestResponse>(await ana.PostAsJsonAsync("/api/v1/absence/requests", Body(annual.Id, start, start.AddDays(1))));
        Assert.Equal(HttpStatusCode.NoContent, (await ana.PostAsync($"/api/v1/absence/requests/{again.Id}/cancel", null)).StatusCode);
        Assert.Equal(before, await Available());

        var anaId = await IdOf("emp.ana");
        var ledgerSum = await WithDbAsync(db => db.AbsenceLedger.Where(l => l.EmployeeId == anaId && l.AbsenceTypeId == annual.Id && l.Year == start.Year).SumAsync(l => l.Amount));
        Assert.Equal(before, ledgerSum);
    }

    [Fact]
    public async Task Manager_batch_approves_five_time_off_requests_with_one_already_handled()
    {
        var marta = await api.ClientAsAsync("mgr.marta");
        var tasks = await Read<List<TaskResponse>>(await marta.GetAsync($"/api/v1/tasks?definition={BpDefinitions.TimeOff}"));
        Assert.True(tasks.Count >= 5, $"seed has pending requests in Marta's team, found {tasks.Count}");
        var five = tasks.Take(5).Select(t => t.Id).ToList();

        Assert.Equal(HttpStatusCode.NoContent, (await marta.PostAsJsonAsync($"/api/v1/tasks/{five[0]}/approve", new { })).StatusCode);
        var results = await Read<List<BatchItemResponse>>(await marta.PostAsJsonAsync("/api/v1/tasks/batch", new { taskIds = five, action = "Approve" }));

        Assert.Equal(4, results.Count(r => r.Ok));
        Assert.Equal("bp.task_not_pending", results.Single(r => !r.Ok).Code);

        var approved = await WithDbAsync(db => db.AbsenceRequests.CountAsync(r => r.Status == AbsenceRequestStatus.Approved
            && db.BpTasks.Any(t => five.Contains(t.Id) && t.InstanceId == r.BpInstanceId)));
        Assert.Equal(5, approved);
    }

    [Fact]
    public async Task Leave_justification_reaches_hr_in_scope_only_and_hr_reads_are_logged()
    {
        var loa = await WithDbAsync(db => db.Loas.Where(l => l.Status == LoaStatus.Pending).Select(l => new { l.Id, l.EmployeeId }).FirstAsync());
        var attachmentId = await WithDbAsync(db => db.Attachments.Where(a => a.OwnerType == AttachmentOwners.Loa && a.OwnerId == loa.Id).Select(a => a.Id).FirstAsync());

        var sofia = await api.ClientAsAsync("hr.sofia");
        var queue = await Read<List<LoaResponse>>(await sofia.GetAsync("/api/v1/absence/loa?all=true&status=Pending"));
        Assert.Contains(queue, l => l.Id == loa.Id && l.Attachments.Count > 0);

        var file = await sofia.GetAsync($"/api/v1/attachments/{attachmentId}");
        Assert.Equal(HttpStatusCode.OK, file.StatusCode);
        Assert.Equal("application/pdf", file.Content.Headers.ContentType?.MediaType);
        Assert.StartsWith("%PDF", System.Text.Encoding.ASCII.GetString(await file.Content.ReadAsByteArrayAsync())[..4]);
        var sofiaId = await IdOf("hr.sofia");
        Assert.True(await WithDbAsync(db => db.AccessLogs.AnyAsync(a => a.ActorId == sofiaId && a.Resource == $"attachment:{attachmentId}")));

        foreach (var user in new[] { "mgr.marta", "emp.ana", "emp.luis" })
        {
            var r = await (await api.ClientAsAsync(user)).GetAsync($"/api/v1/attachments/{attachmentId}");
            Assert.True(r.StatusCode == HttpStatusCode.NotFound, $"{user} must not download the justification");
        }

        // The owner can add files; content is checked, not the name.
        var owner = await api.ClientAsAsync(await WithDbAsync(db => db.Users.Where(u => u.EmployeeId == loa.EmployeeId).Select(u => u.Username).SingleAsync()));
        using var png = new MultipartFormDataContent { { new ByteArrayContent([0x89, 0x50, 0x4E, 0x47, 1, 2, 3]), "file", "scan.png" } };
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsync($"/api/v1/absence/loa/{loa.Id}/attachments", png)).StatusCode);
        using var text = new MultipartFormDataContent { { new ByteArrayContent("hello"u8.ToArray()), "file", "fake.pdf" } };
        var bad = await owner.PostAsync($"/api/v1/absence/loa/{loa.Id}/attachments", text);
        Assert.Equal("attachment.invalid_type", await CodeOf(bad));
    }
}
