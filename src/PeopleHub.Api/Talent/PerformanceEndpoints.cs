using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Security;
using PeopleHub.Core.Common;
using PeopleHub.Core.Security;
using PeopleHub.Core.Talent;
using PeopleHub.Data;
using PeopleHub.Data.Talent;

namespace PeopleHub.Api.Talent;

public static class PerformanceEndpoints
{
    public static void MapPerformanceEndpoints(this WebApplication app)
    {
        var perf = app.MapGroup("/api/v1/performance").WithTags("Performance");
        perf.MapGet("/cycles", Cycles).RequirePermission(Permissions.PerformanceSelf)
            .WithName("ListReviewCycles").WithSummary("Review cycles");
        perf.MapPost("/cycles", OpenCycle).RequirePermission(Permissions.PerformanceManage)
            .WithName("OpenReviewCycle").WithSummary("Open a cycle: one review per employee with a manager (HR)");
        perf.MapPost("/cycles/{id:int}/close", CloseCycle).RequirePermission(Permissions.PerformanceManage)
            .WithName("CloseReviewCycle").WithSummary("Close a cycle (HR)");
        perf.MapGet("/reviews/me", MyReview).RequirePermission(Permissions.PerformanceSelf)
            .WithName("GetMyReview").WithSummary("My review in the latest cycle (manager part only once shared)");
        perf.MapGet("/reviews/{id:int}", Get).RequirePermission(Permissions.PerformanceSelf)
            .WithName("GetReview").WithSummary("A review: the employee, the reviewer, or HR in scope");
        perf.MapPut("/reviews/{id:int}/self", Self).RequirePermission(Permissions.PerformanceSelf)
            .WithName("SaveSelfReview").WithSummary("Save or submit my self review and goals");
        perf.MapGet("/team", Team).RequirePermission(Permissions.PerformanceTeam)
            .WithName("ListTeamReviews").WithSummary("Reviews I write (Manager) or reviews in scope (HR) for a cycle");
        perf.MapPut("/reviews/{id:int}/manager", Manager).RequirePermission(Permissions.PerformanceTeam)
            .WithName("SaveManagerReview").WithSummary("Save or submit the manager part (the reviewer only)");
        perf.MapPost("/reviews/{id:int}/share", Share).RequirePermission(Permissions.PerformanceTeam)
            .WithName("ShareReview").WithSummary("Share the finished review with the employee");
    }

    private static async Task<Ok<List<ReviewCycleResponse>>> Cycles(PeopleHubDbContext db, CancellationToken ct) =>
        TypedResults.Ok(await db.ReviewCycles.AsNoTracking().OrderByDescending(c => c.StartDate)
            .Select(c => new ReviewCycleResponse(c.Id, c.Name, c.Year, c.StartDate, c.SelfDue, c.ManagerDue, c.Status)).ToListAsync(ct));

    private static async Task<Created<ReviewCycleResponse>> OpenCycle(CycleBody b, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        var c = await Hcm.HcmProcessEndpoints.InTransactionAsync(db, () => talent.OpenCycleAsync(b.Name, b.Year, b.StartDate, b.SelfDue, b.ManagerDue, ct), ct);
        return TypedResults.Created($"/api/v1/performance/cycles/{c.Id}", new ReviewCycleResponse(c.Id, c.Name, c.Year, c.StartDate, c.SelfDue, c.ManagerDue, c.Status));
    }

    private static async Task<NoContent> CloseCycle(int id, PeopleHubDbContext db, CancellationToken ct)
    {
        var cycle = await db.ReviewCycles.SingleOrDefaultAsync(c => c.Id == id, ct) ?? throw DomainException.NotFound("performance.cycle_not_found");
        cycle.Status = ReviewCycleStatus.Closed;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<ReviewResponse>, NoContent>> MyReview(HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var id = await db.Reviews.Where(r => r.EmployeeId == me).OrderByDescending(r => r.Cycle!.StartDate).Select(r => (int?)r.Id).FirstOrDefaultAsync(ct);
        return id is null ? TypedResults.NoContent() : TypedResults.Ok(await LoadAsync(db, id.Value, me, ct));
    }

    private static async Task<Ok<ReviewResponse>> Get(int id, HttpContext http, PeopleHubDbContext db, AccessService access, CancellationToken ct)
    {
        await EnsureCanSeeAsync(http, db, access, id, ct);
        return TypedResults.Ok(await LoadAsync(db, id, http.Access().EmployeeId, ct));
    }

    private static async Task<Ok<ReviewResponse>> Self(int id, SelfReviewBody b, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        await talent.SaveSelfAsync(me, id, b.Comments,
            b.Goals.Select(g => new GoalInput(g.Id, g.Title, g.Description, g.WeightPct, g.Rating)).ToList(), b.Submit, ct);
        return TypedResults.Ok(await LoadAsync(db, id, me, ct));
    }

    private static async Task<Ok<List<ReviewResponse>>> Team(
        HttpContext http, PeopleHubDbContext db, AccessService access, int? cycleId, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var cycle = cycleId ?? await db.ReviewCycles.OrderByDescending(c => c.StartDate).Select(c => (int?)c.Id).FirstOrDefaultAsync(ct);
        if (cycle is null)
        {
            return TypedResults.Ok(new List<ReviewResponse>());
        }

        // Managers: the reviews they write. HR: also every review of people in scope (read only).
        var scope = http.Access().Roles.Contains(Roles.Hr)
            ? (await access.EmployeeIdsInScopeAsync(http.Access(), Permissions.PerformanceTeam, ct))?.ToList()
            : [];
        var ids = await db.Reviews.AsNoTracking()
            .Where(r => r.CycleId == cycle && r.EmployeeId != me && (r.ReviewerId == me || scope == null || scope.Contains(r.EmployeeId)))
            .Select(r => r.Id).ToListAsync(ct);
        var list = new List<ReviewResponse>();
        foreach (var id in ids)
        {
            list.Add(await LoadAsync(db, id, me, ct));
        }

        return TypedResults.Ok(list.OrderBy(r => r.EmployeeName).ToList());
    }

    private static async Task<Ok<ReviewResponse>> Manager(int id, ManagerReviewBody b, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        await talent.SaveManagerAsync(me, id, b.Comments, b.OverallRating,
            b.Goals.Select(g => new GoalInput(g.Id, string.Empty, null, 0, g.Rating)).ToList(), b.Submit, ct);
        return TypedResults.Ok(await LoadAsync(db, id, me, ct));
    }

    private static async Task<Ok<ReviewResponse>> Share(int id, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        await talent.ShareAsync(me, id, ct);
        return TypedResults.Ok(await LoadAsync(db, id, me, ct));
    }

    private static async Task EnsureCanSeeAsync(HttpContext http, PeopleHubDbContext db, AccessService access, int id, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var r = await db.Reviews.AsNoTracking().Where(x => x.Id == id).Select(x => new { x.EmployeeId, x.ReviewerId }).SingleOrDefaultAsync(ct);
        if (r is null || (r.EmployeeId != me && r.ReviewerId != me
            && !(http.Access().Roles.Contains(Roles.Hr) && await access.CanAccessAsync(http.Access(), Permissions.PerformanceTeam, r.EmployeeId, ct))))
        {
            throw DomainException.NotFound("performance.review_not_found");
        }
    }

    /// <summary>The review as <paramref name="viewer"/> may see it: the employee sees the manager part only once shared.</summary>
    private static async Task<ReviewResponse> LoadAsync(PeopleHubDbContext db, int id, int viewer, CancellationToken ct)
    {
        var r = await db.Reviews.AsNoTracking().Include(x => x.Goals).Include(x => x.Cycle).SingleAsync(x => x.Id == id, ct);
        var names = await db.Employees.Where(e => e.Id == r.EmployeeId || e.Id == r.ReviewerId)
            .Select(e => new { e.Id, Name = (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName }).ToListAsync(ct);
        var hideManager = viewer == r.EmployeeId && r.Status != ReviewStatus.Shared;
        var open = r.Cycle!.Status == ReviewCycleStatus.Open;
        return new ReviewResponse(r.Id, r.CycleId, r.Cycle.Name, r.Cycle.Status, r.Cycle.SelfDue, r.Cycle.ManagerDue,
            r.EmployeeId, names.Single(n => n.Id == r.EmployeeId).Name, r.ReviewerId, names.Single(n => n.Id == r.ReviewerId).Name, r.Status,
            r.SelfComments, hideManager ? null : r.ManagerComments, hideManager ? null : r.OverallRating,
            r.SharedAt is { } at ? new DateTimeOffset(at, TimeSpan.Zero) : null,
            r.Goals.OrderBy(g => g.Id).Select(g => new ReviewGoalResponse(g.Id, g.Title, g.Description, g.WeightPct, g.SelfRating, hideManager ? null : g.ManagerRating)).ToList(),
            open && viewer == r.EmployeeId && r.Status == ReviewStatus.NotStarted,
            open && viewer == r.ReviewerId && r.Status == ReviewStatus.SelfSubmitted,
            open && viewer == r.ReviewerId && r.Status == ReviewStatus.ManagerSubmitted);
    }
}
