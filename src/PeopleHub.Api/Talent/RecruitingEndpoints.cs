using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Api.Hcm;
using PeopleHub.Api.Security;
using PeopleHub.Api.Workflow;
using PeopleHub.Core.Common;
using PeopleHub.Core.Security;
using PeopleHub.Core.Talent;
using PeopleHub.Data;
using PeopleHub.Data.Talent;

namespace PeopleHub.Api.Talent;

/// <summary>
/// Internal postings for everyone; requisitions and candidates for their hiring manager (own requisitions only)
/// and for HR in scope (org of the position). An internal applicant's own manager sees nothing unless it is their requisition.
/// </summary>
public static class RecruitingEndpoints
{
    public static void MapRecruitingEndpoints(this WebApplication app)
    {
        var jobs = app.MapGroup("/api/v1/jobs").WithTags("Recruiting");
        jobs.MapGet("/", Postings).RequirePermission(Permissions.JobsView)
            .WithName("ListJobPostings").WithSummary("Open internal job postings");
        jobs.MapGet("/{id:int}", Posting).RequirePermission(Permissions.JobsView)
            .WithName("GetJobPosting").WithSummary("One open internal posting");
        jobs.MapPost("/{id:int}/apply", Apply).RequirePermission(Permissions.JobsView)
            .WithName("ApplyToJob").WithSummary("Apply to an internal posting (creates an internal candidate)");

        var reqs = app.MapGroup("/api/v1/requisitions").WithTags("Recruiting");
        reqs.MapGet("/", List).RequirePermission(Permissions.RecruitingUse)
            .WithName("ListRequisitions").WithSummary("My requisitions (Manager) or requisitions in scope (HR)");
        reqs.MapPost("/", Create).RequirePermission(Permissions.RecruitingUse)
            .WithName("CreateRequisition").WithSummary("Create a draft requisition for an open position");
        reqs.MapPut("/{id:int}", Update).RequirePermission(Permissions.RecruitingUse)
            .WithName("UpdateRequisition").WithSummary("Edit a draft requisition");
        reqs.MapPost("/{id:int}/submit", Submit).RequirePermission(Permissions.RecruitingUse)
            .WithName("SubmitRequisition").WithSummary("Send for approval: hiring manager's manager, then HR");
        reqs.MapGet("/{id:int}/applications", Applications).RequirePermission(Permissions.RecruitingUse)
            .WithName("ListApplications").WithSummary("Candidates of a requisition (pipeline)");

        var apps = app.MapGroup("/api/v1/applications").WithTags("Recruiting");
        apps.MapPost("/{id:int}/stage", Stage).RequirePermission(Permissions.RecruitingUse)
            .WithName("MoveApplication").WithSummary("Move a candidate to another stage");
        apps.MapPost("/{id:int}/hire", Hire).RequirePermission(Permissions.RecruitingManage)
            .WithName("HireCandidate").WithSummary("Hire the candidate at Offer through hcm.hire (external) or hcm.change_job (internal)");

        app.MapPost("/api/v1/candidates", AddCandidate).WithTags("Recruiting").RequirePermission(Permissions.RecruitingManage)
            .WithName("AddCandidate").WithSummary("Add an external candidate to a requisition (HR)");
    }

    private static IQueryable<RequisitionResponse> Project(PeopleHubDbContext db, IQueryable<JobRequisition> q) =>
        q.Select(r => new RequisitionResponse(r.Id, r.PositionId, r.Position!.Title, r.Position.SupervisoryOrgId, r.Position.SupervisoryOrg!.Name,
            r.HiringManagerId,
            db.Employees.Where(e => e.Id == r.HiringManagerId).Select(e => (e.PreferredName ?? e.LegalFirstName) + " " + e.LegalLastName).First(),
            r.Openings, r.Status, r.IsInternalPosting, r.PostedOn, r.ClosingDate, r.Description, r.BpInstanceId,
            db.Applications.Count(a => a.RequisitionId == r.Id)));

    private static IQueryable<JobRequisition> OpenPostings(PeopleHubDbContext db, DateOnly today) =>
        db.Requisitions.AsNoTracking().Where(r => r.Status == RequisitionStatus.Open && r.IsInternalPosting && (r.ClosingDate == null || r.ClosingDate >= today));

    private static async Task<Ok<List<JobPostingResponse>>> Postings(HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        return TypedResults.Ok(await OpenPostings(db, talent.Today).OrderByDescending(r => r.PostedOn)
            .Select(r => new JobPostingResponse(r.Id, r.Position!.Title, r.Position.SupervisoryOrg!.Name, r.Description, r.PostedOn, r.ClosingDate, r.Openings,
                db.Applications.Any(a => a.RequisitionId == r.Id && a.Candidate!.EmployeeId == me), r.HiringManagerId == me))
            .ToListAsync(ct));
    }

    private static async Task<Ok<JobPostingResponse>> Posting(int id, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        var me = http.Access().EmployeeId;
        return TypedResults.Ok(await OpenPostings(db, talent.Today).Where(r => r.Id == id)
            .Select(r => new JobPostingResponse(r.Id, r.Position!.Title, r.Position.SupervisoryOrg!.Name, r.Description, r.PostedOn, r.ClosingDate, r.Openings,
                db.Applications.Any(a => a.RequisitionId == r.Id && a.Candidate!.EmployeeId == me), r.HiringManagerId == me))
            .SingleOrDefaultAsync(ct) ?? throw DomainException.NotFound("recruiting.requisition_not_found"));
    }

    private static async Task<Created> Apply(int id, ApplyBody b, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        await HcmProcessEndpoints.InTransactionAsync(db, () => talent.ApplyInternalAsync(http.Access().EmployeeId, id, b.Note, ct), ct);
        return TypedResults.Created($"/api/v1/jobs/{id}");
    }

    private static async Task<Ok<List<RequisitionResponse>>> List(HttpContext http, PeopleHubDbContext db, RequisitionStatus? status, CancellationToken ct)
    {
        var q = Visible(http, db);
        if (status is not null)
        {
            q = q.Where(r => r.Status == status);
        }

        return TypedResults.Ok(await Project(db, q.OrderByDescending(r => r.Id)).ToListAsync(ct));
    }

    private static async Task<Created<RequisitionResponse>> Create(
        RequisitionBody b, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        var hiringManager = await HiringManagerForAsync(http, db, talent, b, ct);
        var req = await talent.CreateRequisitionAsync(hiringManager,
            new RequisitionInput(b.PositionId, b.Openings, b.IsInternalPosting, b.ClosingDate, b.Description), ct);
        return TypedResults.Created($"/api/v1/requisitions/{req.Id}", await Project(db, db.Requisitions.Where(r => r.Id == req.Id)).SingleAsync(ct));
    }

    private static async Task<Ok<RequisitionResponse>> Update(
        int id, RequisitionBody b, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        await EnsureVisibleAsync(http, db, id, ct);

        // An edit without a hiring manager keeps the current one (it must not move the requisition to the editor).
        var current = await db.Requisitions.Where(r => r.Id == id).Select(r => r.HiringManagerId).SingleAsync(ct);
        var hiringManager = await HiringManagerForAsync(http, db, talent, b with { HiringManagerId = b.HiringManagerId ?? current }, ct);
        await talent.UpdateRequisitionAsync(id, hiringManager, new RequisitionInput(b.PositionId, b.Openings, b.IsInternalPosting, b.ClosingDate, b.Description), ct);
        return TypedResults.Ok(await Project(db, db.Requisitions.Where(r => r.Id == id)).SingleAsync(ct));
    }

    private static async Task<Created<ProcessResponse>> Submit(int id, HttpContext http, PeopleHubDbContext db, TalentService talent, WorkflowQueries q, CancellationToken ct)
    {
        await EnsureVisibleAsync(http, db, id, ct);
        var instance = await HcmProcessEndpoints.InTransactionAsync(db, () => talent.SubmitRequisitionAsync(id, http.Access().EmployeeId, ct), ct);
        return TypedResults.Created($"/api/v1/processes/{instance.Id}", await q.ProjectProcesses(db.BpInstances.Where(i => i.Id == instance.Id)).SingleAsync(ct));
    }

    private static async Task<Ok<List<ApplicationResponse>>> Applications(int id, HttpContext http, PeopleHubDbContext db, CancellationToken ct)
    {
        await EnsureVisibleAsync(http, db, id, ct);
        var rows = await ProjectApplications(db.Applications.AsNoTracking().Where(a => a.RequisitionId == id)).ToListAsync(ct);
        return TypedResults.Ok(rows.OrderBy(a => a.Stage).ThenBy(a => a.CandidateName).ToList());
    }

    private static async Task<Ok<ApplicationResponse>> Stage(int id, StageBody b, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        await EnsureApplicationVisibleAsync(http, db, id, ct);
        await talent.MoveAsync(id, b.Stage, b.Rating, b.Note, http.Access().EmployeeId, ct);
        return TypedResults.Ok(await ProjectApplications(db.Applications.Where(a => a.Id == id)).SingleAsync(ct));
    }

    private static async Task<Created<ProcessResponse>> Hire(
        int id, HireCandidateBody b, HttpContext http, PeopleHubDbContext db, TalentService talent, WorkflowQueries q, CancellationToken ct)
    {
        await EnsureApplicationVisibleAsync(http, db, id, ct);
        if (!http.Access().Has(Permissions.HcmHire))
        {
            throw DomainException.Forbidden();
        }

        var instance = await HcmProcessEndpoints.InTransactionAsync(db,
            () => talent.HireAsync(id, new HireCandidateInput(b.StartDate, b.BirthDate, b.CostCenterId, b.LocationId), http.Access().EmployeeId, ct), ct);
        return TypedResults.Created($"/api/v1/processes/{instance.Id}", await q.ProjectProcesses(db.BpInstances.Where(i => i.Id == instance.Id)).SingleAsync(ct));
    }

    private static async Task<Created<ApplicationResponse>> AddCandidate(CandidateBody b, HttpContext http, PeopleHubDbContext db, TalentService talent, CancellationToken ct)
    {
        await EnsureVisibleAsync(http, db, b.RequisitionId, ct);
        if (b.Source == CandidateSource.Internal)
        {
            throw new DomainException("recruiting.internal_applies_itself");
        }

        var application = await HcmProcessEndpoints.InTransactionAsync(db, async () =>
        {
            var candidate = new Candidate { FirstName = b.FirstName, LastName = b.LastName, Email = b.Email, Phone = b.Phone, Source = b.Source };
            db.Candidates.Add(candidate);
            await db.SaveChangesAsync(ct);
            return await talent.AddApplicationAsync(b.RequisitionId, candidate.Id, null, http.Access().EmployeeId, ct);
        }, ct);
        return TypedResults.Created($"/api/v1/requisitions/{b.RequisitionId}/applications",
            await ProjectApplications(db.Applications.Where(a => a.Id == application.Id)).SingleAsync(ct));
    }

    private static IQueryable<ApplicationResponse> ProjectApplications(IQueryable<JobApplication> q) =>
        q.Select(a => new ApplicationResponse(a.Id, a.RequisitionId, a.CandidateId, a.Candidate!.FirstName + " " + a.Candidate.LastName, a.Candidate.Email,
            a.Candidate.Source, a.Candidate.EmployeeId != null, a.Stage, a.AppliedOn, a.Rating, a.Notes, a.HireInstanceId));

    /// <summary>Own requisitions, plus (HR) requisitions whose position is in an org of the HR scope.</summary>
    private static IQueryable<JobRequisition> Visible(HttpContext http, PeopleHubDbContext db)
    {
        var access = http.Access();
        var me = access.EmployeeId;
        var hr = access.Has(Permissions.RecruitingManage);
        var orgs = access.HrOrgIds?.ToList();
        return db.Requisitions.AsNoTracking().Where(r => r.HiringManagerId == me || (hr && (orgs == null || orgs.Contains(r.Position!.SupervisoryOrgId))));
    }

    private static async Task EnsureVisibleAsync(HttpContext http, PeopleHubDbContext db, int requisitionId, CancellationToken ct)
    {
        if (!await Visible(http, db).AnyAsync(r => r.Id == requisitionId, ct))
        {
            throw DomainException.NotFound("recruiting.requisition_not_found");
        }
    }

    private static async Task EnsureApplicationVisibleAsync(HttpContext http, PeopleHubDbContext db, int applicationId, CancellationToken ct)
    {
        var req = await db.Applications.Where(a => a.Id == applicationId).Select(a => (int?)a.RequisitionId).SingleOrDefaultAsync(ct)
            ?? throw DomainException.NotFound("recruiting.application_not_found");
        await EnsureVisibleAsync(http, db, req, ct);
    }

    /// <summary>
    /// HR names a hiring manager and the position must be in the HR scope; a manager is the hiring manager and the
    /// position must be in their own org or an org of one of their reports.
    /// </summary>
    private static async Task<int> HiringManagerForAsync(
        HttpContext http, PeopleHubDbContext db, TalentService talent, RequisitionBody b, CancellationToken ct)
    {
        var ctx = http.Access();
        var positionOrg = await db.Positions.Where(p => p.Id == b.PositionId).Select(p => (int?)p.SupervisoryOrgId).SingleOrDefaultAsync(ct)
            ?? throw DomainException.NotFound("hcm.position_not_found");

        if (ctx.Has(Permissions.RecruitingManage) && (ctx.HrOrgIds is null || ctx.HrOrgIds.Contains(positionOrg)))
        {
            var hm = b.HiringManagerId ?? ctx.EmployeeId;
            if (!await db.Users.AnyAsync(u => u.EmployeeId == hm && u.IsActive, ct))
            {
                throw new DomainException("recruiting.hiring_manager_invalid");
            }

            return hm;
        }

        var team = ctx.TeamEmployeeIds.Append(ctx.EmployeeId).ToList();
        var orgs = await db.Assignments.AsNoTracking().AsOf(talent.Today).Where(a => team.Contains(a.EmployeeId)).Select(a => a.SupervisoryOrgId).Distinct().ToListAsync(ct);
        if (!orgs.Contains(positionOrg) || (b.HiringManagerId is { } other && other != ctx.EmployeeId))
        {
            throw DomainException.Forbidden("hcm.org_out_of_scope");
        }

        return ctx.EmployeeId;
    }
}
