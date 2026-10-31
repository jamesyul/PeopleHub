using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Hcm;
using PeopleHub.Api.Security;
using PeopleHub.Core.Common;
using PeopleHub.Core.Security;
using PeopleHub.Core.Talent;
using PeopleHub.Data;
using PeopleHub.Data.Talent;

namespace PeopleHub.Api.Talent;

public static class LearningEndpoints
{
    public static void MapLearningEndpoints(this WebApplication app)
    {
        var learning = app.MapGroup("/api/v1/learning").WithTags("Learning");
        learning.MapGet("/assignments", Mine).RequirePermission(Permissions.LearningSelf)
            .WithName("ListMyCourses").WithSummary("My assigned courses and history (overdue computed)");
        learning.MapPost("/assignments/{id:int}/start", Start).RequirePermission(Permissions.LearningSelf)
            .WithName("StartCourse").WithSummary("Start a course (simulated)");
        learning.MapPost("/assignments/{id:int}/complete", Complete).RequirePermission(Permissions.LearningSelf)
            .WithName("CompleteCourse").WithSummary("Complete a course (simulated)");
        learning.MapGet("/team", Team).RequirePermission(Permissions.LearningViewTeam)
            .WithName("ListTeamLearning").WithSummary("Learning status of the team (Manager) or org (HR)");
        learning.MapGet("/courses", Courses).RequirePermission(Permissions.LearningSelf)
            .WithName("ListCourses").WithSummary("Course catalog (inactive courses only for HR)");
        learning.MapPost("/courses", CreateCourse).RequirePermission(Permissions.LearningManage)
            .WithName("CreateCourse").WithSummary("Add a course (HR)");
        learning.MapPut("/courses/{id:int}", UpdateCourse).RequirePermission(Permissions.LearningManage)
            .WithName("UpdateCourse").WithSummary("Edit a course (HR)");
        learning.MapPost("/assignments", Assign).RequirePermission(Permissions.LearningManage)
            .WithName("AssignCourse").WithSummary("Assign a course to people or an org subtree in HR scope");
    }

    internal static IQueryable<CourseAssignmentResponse> Project(IQueryable<CourseAssignment> q, DateOnly today) =>
        q.Select(a => new CourseAssignmentResponse(a.Id, a.EmployeeId, a.CourseId, a.Course!.Code, a.Course.TitleEn, a.Course.TitleEs,
            a.Course.DurationMinutes, a.Course.IsMandatoryDefault, a.Course.ContentUrl, a.AssignedOn, a.DueDate, a.Status,
            a.Status != CourseAssignmentStatus.Completed && a.DueDate < today, a.CompletedOn, a.Score));

    private static async Task<Ok<List<CourseAssignmentResponse>>> Mine(HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        var rows = await Project(db.CourseAssignments.AsNoTracking().Where(a => a.EmployeeId == me), talent.Today).ToListAsync(ct);
        return TypedResults.Ok(rows.OrderBy(a => a.Status == CourseAssignmentStatus.Completed).ThenBy(a => a.DueDate).ToList());
    }

    private static async Task<Ok<CourseAssignmentResponse>> Start(int id, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        await talent.AdvanceCourseAsync(http.Access().EmployeeId, id, complete: false, null, ct);
        return TypedResults.Ok(await Project(db.CourseAssignments.Where(a => a.Id == id), talent.Today).SingleAsync(ct));
    }

    private static async Task<Ok<CourseAssignmentResponse>> Complete(int id, CompleteCourseBody body, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        await talent.AdvanceCourseAsync(http.Access().EmployeeId, id, complete: true, body.Score, ct);
        return TypedResults.Ok(await Project(db.CourseAssignments.Where(a => a.Id == id), talent.Today).SingleAsync(ct));
    }

    private static async Task<Ok<List<TeamLearningRowResponse>>> Team(
        HttpContext http, PeopleHubDbContext db, AccessService access, TalentService talent, CancellationToken ct)
    {
        var scope = (await access.EmployeeIdsInScopeAsync(http.Access(), Permissions.LearningViewTeam, ct))?.ToList();
        var me = http.Access().EmployeeId;
        var people = await TalentQueries.WorkingPeople(db, scope, me).ToListAsync(ct);
        var ids = people.Select(p => p.Id).ToList();
        var rows = await Project(db.CourseAssignments.AsNoTracking().Where(a => ids.Contains(a.EmployeeId)), talent.Today).ToListAsync(ct);
        return TypedResults.Ok(people.Select(p =>
        {
            var mine = rows.Where(r => r.EmployeeId == p.Id).ToList();
            return new TeamLearningRowResponse(p.Id, p.Name,
                mine.Count(r => r.Status == CourseAssignmentStatus.Assigned), mine.Count(r => r.Status == CourseAssignmentStatus.InProgress),
                mine.Count(r => r.Status == CourseAssignmentStatus.Completed), mine.Count(r => r.Overdue),
                mine.Where(r => r.Status != CourseAssignmentStatus.Completed).OrderBy(r => r.DueDate).ToList());
        }).ToList());
    }

    private static async Task<Ok<List<CourseResponse>>> Courses(HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        var all = http.Access().Has(Permissions.LearningManage);
        return TypedResults.Ok(await db.Courses.AsNoTracking().Where(c => all || c.IsActive).OrderByDescending(c => c.IsMandatoryDefault).ThenBy(c => c.Code)
            .Select(c => new CourseResponse(c.Id, c.Code, c.TitleEn, c.TitleEs, c.DescriptionEn, c.DescriptionEs, c.DurationMinutes, c.IsMandatoryDefault, c.ContentUrl, c.IsActive))
            .ToListAsync(ct));
    }

    private static async Task<Created<CourseResponse>> CreateCourse(CourseBody b, PeopleHubDbContext db, CancellationToken ct)
    {
        if (await db.Courses.AnyAsync(c => c.Code == b.Code, ct))
        {
            throw DomainException.Conflict("admin.code_exists");
        }

        var course = new Course { Code = b.Code, TitleEn = b.TitleEn, TitleEs = b.TitleEs };
        Apply(course, b);
        db.Courses.Add(course);
        await db.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/v1/learning/courses/{course.Id}", ToResponse(course));
    }

    private static async Task<Ok<CourseResponse>> UpdateCourse(int id, CourseBody b, PeopleHubDbContext db, CancellationToken ct)
    {
        var course = await db.Courses.SingleOrDefaultAsync(c => c.Id == id, ct) ?? throw DomainException.NotFound("learning.course_not_found");
        if (course.Code != b.Code && await db.Courses.AnyAsync(c => c.Code == b.Code, ct))
        {
            throw DomainException.Conflict("admin.code_exists");
        }

        course.Code = b.Code;
        Apply(course, b);
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(ToResponse(course));
    }

    private static async Task<Ok<AssignResultResponse>> Assign(
        AssignCoursesBody b, HttpContext http, PeopleHubDbContext db, AccessService access, TalentService talent, CancellationToken ct)
    {
        var scope = await access.EmployeeIdsInScopeAsync(http.Access(), Permissions.LearningManage, ct);
        var targets = new HashSet<int>(b.EmployeeIds ?? []);
        if (b.OrgId is { } orgId)
        {
            var orgs = await TalentQueries.SubtreeAsync(db, orgId, ct);
            targets.UnionWith(await db.Assignments.AsNoTracking().AsOf(talent.Today).Where(a => orgs.Contains(a.SupervisoryOrgId)).Select(a => a.EmployeeId).ToListAsync(ct));
        }

        if (targets.Count == 0)
        {
            throw new DomainException("learning.no_targets");
        }

        // People outside the HR scope are skipped silently (the count says how many).
        var allowed = targets.Where(id => scope is null || scope.Contains(id)).ToList();
        var (created, skipped) = await talent.AssignAsync(b.CourseId, allowed, b.DueDate, http.Access().EmployeeId, ct);
        return TypedResults.Ok(new AssignResultResponse(created, skipped + targets.Count - allowed.Count));
    }

    private static void Apply(Course c, CourseBody b)
    {
        c.TitleEn = b.TitleEn;
        c.TitleEs = b.TitleEs;
        c.DescriptionEn = b.DescriptionEn;
        c.DescriptionEs = b.DescriptionEs;
        c.DurationMinutes = b.DurationMinutes;
        c.IsMandatoryDefault = b.IsMandatoryDefault;
        c.ContentUrl = b.ContentUrl;
        c.IsActive = b.IsActive;
    }

    private static CourseResponse ToResponse(Course c) =>
        new(c.Id, c.Code, c.TitleEn, c.TitleEs, c.DescriptionEn, c.DescriptionEs, c.DurationMinutes, c.IsMandatoryDefault, c.ContentUrl, c.IsActive);
}

/// <summary>Small shared queries of the talent modules.</summary>
internal static class TalentQueries
{
    private static readonly Core.Hcm.EmployeeStatus[] Working = [Core.Hcm.EmployeeStatus.Active, Core.Hcm.EmployeeStatus.OnLeave];

    /// <summary>Working people in a scope (null = everyone), without the caller, ordered by name.</summary>
    public static IQueryable<PersonRow> WorkingPeople(PeopleHubDbContext db, List<int>? scope, int me) =>
        db.Employees.AsNoTracking()
            .Where(e => (scope == null || scope.Contains(e.Id)) && e.Id != me && Working.Contains(e.Status))
            .OrderBy(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName)
            .Select(e => new PersonRow(e.Id, (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName));

    public static async Task<HashSet<int>> SubtreeAsync(PeopleHubDbContext db, int orgId, CancellationToken ct)
    {
        var tree = await db.Orgs.AsNoTracking().Select(o => new { o.Id, o.ParentOrgId }).ToListAsync(ct);
        var set = new HashSet<int> { orgId };
        var frontier = new Queue<int>([orgId]);
        while (frontier.TryDequeue(out var parent))
        {
            foreach (var child in tree.Where(o => o.ParentOrgId == parent && set.Add(o.Id)))
            {
                frontier.Enqueue(child.Id);
            }
        }

        return set;
    }
}

internal sealed record PersonRow(int Id, string Name);
