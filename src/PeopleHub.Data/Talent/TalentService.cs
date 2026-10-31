using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Talent;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Hcm;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Data.Talent;

public sealed record GoalInput(int? Id, string Title, string? Description, int WeightPct, int? Rating);

public sealed record RequisitionInput(int PositionId, int Openings, bool IsInternalPosting, DateOnly? ClosingDate, string? Description);

/// <summary>Hire details the candidate record does not hold (birth date, cost center, location, start date).</summary>
public sealed record HireCandidateInput(DateOnly StartDate, DateOnly? BirthDate, int CostCenterId, int LocationId);

/// <summary>
/// Learning, performance and recruiting rules. Callers check permissions and scope, and wrap multi-save calls
/// in a transaction.
/// </summary>
public sealed class TalentService(PeopleHubDbContext db, BpEngine engine, HcmService hcm, TimeProvider clock)
{
    public DateOnly Today => DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

    private static readonly EmployeeStatus[] Working = [EmployeeStatus.Active, EmployeeStatus.OnLeave];

    // ---- Learning ----

    /// <summary>Assigns a course to people (skips those who already have it open). Returns (created, skipped).</summary>
    public async Task<(int Created, int Skipped)> AssignAsync(int courseId, IReadOnlyCollection<int> employeeIds, DateOnly? dueDate, int assignedBy, CancellationToken ct)
    {
        if (!await db.Courses.AnyAsync(c => c.Id == courseId && c.IsActive, ct))
        {
            throw DomainException.NotFound("learning.course_not_found");
        }

        if (dueDate < Today)
        {
            throw new DomainException("learning.due_in_past");
        }

        var working = await db.Employees.Where(e => employeeIds.Contains(e.Id) && Working.Contains(e.Status)).Select(e => e.Id).ToListAsync(ct);
        var open = await db.CourseAssignments
            .Where(a => a.CourseId == courseId && working.Contains(a.EmployeeId) && a.Status != CourseAssignmentStatus.Completed)
            .Select(a => a.EmployeeId).ToListAsync(ct);
        var targets = working.Except(open).ToList();
        db.CourseAssignments.AddRange(targets.Select(id => new CourseAssignment
        {
            EmployeeId = id,
            CourseId = courseId,
            AssignedBy = assignedBy,
            AssignedOn = Today,
            DueDate = dueDate,
            Status = CourseAssignmentStatus.Assigned,
        }));
        await db.SaveChangesAsync(ct);
        return (targets.Count, employeeIds.Count - targets.Count);
    }

    public async Task<CourseAssignment> AdvanceCourseAsync(int employeeId, int assignmentId, bool complete, int? score, CancellationToken ct)
    {
        var a = await db.CourseAssignments.SingleOrDefaultAsync(x => x.Id == assignmentId && x.EmployeeId == employeeId, ct)
            ?? throw DomainException.NotFound("learning.assignment_not_found");
        if (a.Status == CourseAssignmentStatus.Completed)
        {
            throw DomainException.Conflict("learning.already_completed");
        }

        if (complete)
        {
            a.Status = CourseAssignmentStatus.Completed;
            a.CompletedOn = Today;
            a.Score = score;
        }
        else
        {
            a.Status = CourseAssignmentStatus.InProgress;
        }

        await db.SaveChangesAsync(ct);
        return a;
    }

    // ---- Performance ----

    /// <summary>Opens a cycle with one review per working employee who has a manager (reviewer = that manager).</summary>
    public async Task<ReviewCycle> OpenCycleAsync(string name, int year, DateOnly start, DateOnly selfDue, DateOnly managerDue, CancellationToken ct)
    {
        if (selfDue < start || managerDue < selfDue)
        {
            throw new DomainException("performance.invalid_dates");
        }

        if (await db.ReviewCycles.AnyAsync(c => c.Status == ReviewCycleStatus.Open, ct))
        {
            throw DomainException.Conflict("performance.cycle_open");
        }

        var cycle = new ReviewCycle { Name = name, Year = year, StartDate = start, SelfDue = selfDue, ManagerDue = managerDue, Status = ReviewCycleStatus.Open };
        db.ReviewCycles.Add(cycle);
        await db.SaveChangesAsync(ct);

        var today = Today;
        var people = await db.Assignments.AsNoTracking().AsOf(today)
            .Where(a => a.ManagerId != null && Working.Contains(a.Employee!.Status))
            .Select(a => new { a.EmployeeId, ManagerId = a.ManagerId!.Value })
            .ToListAsync(ct);
        db.Reviews.AddRange(people.Select(p => new Review { CycleId = cycle.Id, EmployeeId = p.EmployeeId, ReviewerId = p.ManagerId, Status = ReviewStatus.NotStarted }));
        await db.SaveChangesAsync(ct);
        return cycle;
    }

    public async Task<Review> SaveSelfAsync(int employeeId, int reviewId, string? comments, IReadOnlyList<GoalInput> goals, bool submit, CancellationToken ct)
    {
        var review = await OpenReviewAsync(reviewId, ct);
        if (review.EmployeeId != employeeId)
        {
            throw DomainException.NotFound("performance.review_not_found");
        }

        if (review.Status != ReviewStatus.NotStarted)
        {
            throw DomainException.Conflict("performance.self_submitted");
        }

        if (submit && (goals.Count == 0 || goals.Sum(g => g.WeightPct) != 100))
        {
            throw new DomainException("performance.weights_not_100");
        }

        review.SelfComments = comments;
        var keep = goals.Where(g => g.Id is not null).Select(g => g.Id!.Value).ToHashSet();
        db.ReviewGoals.RemoveRange(review.Goals.Where(g => !keep.Contains(g.Id)));
        foreach (var g in goals)
        {
            var goal = g.Id is { } id ? review.Goals.SingleOrDefault(x => x.Id == id) ?? throw new DomainException("performance.goal_not_found") : null;
            if (goal is null)
            {
                goal = new ReviewGoal { Title = g.Title };
                review.Goals.Add(goal);
            }

            goal.Title = g.Title;
            goal.Description = g.Description;
            goal.WeightPct = g.WeightPct;
            goal.SelfRating = g.Rating;
        }

        if (submit)
        {
            review.Status = ReviewStatus.SelfSubmitted;
        }

        await db.SaveChangesAsync(ct);
        return review;
    }

    public async Task<Review> SaveManagerAsync(int reviewerId, int reviewId, string? comments, int? overall, IReadOnlyList<GoalInput> ratings, bool submit, CancellationToken ct)
    {
        var review = await OpenReviewAsync(reviewId, ct);
        if (review.ReviewerId != reviewerId)
        {
            throw DomainException.NotFound("performance.review_not_found");
        }

        if (review.Status != ReviewStatus.SelfSubmitted)
        {
            throw DomainException.Conflict(review.Status == ReviewStatus.NotStarted ? "performance.self_not_submitted" : "performance.manager_submitted");
        }

        if (submit && overall is null)
        {
            throw new DomainException("performance.rating_required");
        }

        review.ManagerComments = comments;
        review.OverallRating = overall;
        foreach (var r in ratings)
        {
            var goal = review.Goals.SingleOrDefault(g => g.Id == r.Id) ?? throw new DomainException("performance.goal_not_found");
            goal.ManagerRating = r.Rating;
        }

        if (submit)
        {
            review.Status = ReviewStatus.ManagerSubmitted;
        }

        await db.SaveChangesAsync(ct);
        return review;
    }

    public async Task ShareAsync(int reviewerId, int reviewId, CancellationToken ct)
    {
        var review = await OpenReviewAsync(reviewId, ct);
        if (review.ReviewerId != reviewerId)
        {
            throw DomainException.NotFound("performance.review_not_found");
        }

        if (review.Status != ReviewStatus.ManagerSubmitted)
        {
            throw DomainException.Conflict("performance.not_ready_to_share");
        }

        review.Status = ReviewStatus.Shared;
        review.SharedAt = clock.GetUtcNow().UtcDateTime;
        await db.SaveChangesAsync(ct);
    }

    private async Task<Review> OpenReviewAsync(int reviewId, CancellationToken ct)
    {
        var review = await db.Reviews.Include(r => r.Goals).Include(r => r.Cycle).SingleOrDefaultAsync(r => r.Id == reviewId, ct)
            ?? throw DomainException.NotFound("performance.review_not_found");
        if (review.Cycle!.Status != ReviewCycleStatus.Open)
        {
            throw DomainException.Conflict("performance.cycle_closed");
        }

        return review;
    }

    // ---- Recruiting ----

    public async Task<JobRequisition> CreateRequisitionAsync(int hiringManagerId, RequisitionInput input, CancellationToken ct)
    {
        await EnsureOpenPositionAsync(input.PositionId, ct);
        var req = new JobRequisition
        {
            PositionId = input.PositionId,
            HiringManagerId = hiringManagerId,
            Openings = input.Openings,
            IsInternalPosting = input.IsInternalPosting,
            ClosingDate = input.ClosingDate,
            Description = input.Description,
            Status = RequisitionStatus.Draft,
        };
        db.Requisitions.Add(req);
        await db.SaveChangesAsync(ct);
        return req;
    }

    public async Task<JobRequisition> UpdateRequisitionAsync(int id, int hiringManagerId, RequisitionInput input, CancellationToken ct)
    {
        var req = await db.Requisitions.SingleOrDefaultAsync(r => r.Id == id, ct) ?? throw DomainException.NotFound("recruiting.requisition_not_found");
        if (req.Status != RequisitionStatus.Draft)
        {
            throw DomainException.Conflict("recruiting.not_draft");
        }

        if (input.PositionId != req.PositionId)
        {
            await EnsureOpenPositionAsync(input.PositionId, ct);
        }

        req.PositionId = input.PositionId;
        req.HiringManagerId = hiringManagerId;
        req.Openings = input.Openings;
        req.IsInternalPosting = input.IsInternalPosting;
        req.ClosingDate = input.ClosingDate;
        req.Description = input.Description;
        await db.SaveChangesAsync(ct);
        return req;
    }

    /// <summary>Starts approval: the hiring manager's manager, then HR.</summary>
    public async Task<BpInstance> SubmitRequisitionAsync(int id, int actorId, CancellationToken ct)
    {
        var req = await db.Requisitions.Include(r => r.Position).SingleOrDefaultAsync(r => r.Id == id, ct)
            ?? throw DomainException.NotFound("recruiting.requisition_not_found");
        if (req.Status != RequisitionStatus.Draft)
        {
            throw DomainException.Conflict("recruiting.not_draft");
        }

        req.Status = RequisitionStatus.PendingApproval;
        await db.SaveChangesAsync(ct);
        var instance = await engine.StartAsync(BpDefinitions.Requisition, nameof(JobRequisition), req.Id, req.HiringManagerId, actorId, Today,
            new { positionId = req.PositionId, positionTitle = req.Position!.Title, req.Openings, req.IsInternalPosting, req.ClosingDate, req.Description }, ct);
        req.BpInstanceId = instance.Id;
        await db.SaveChangesAsync(ct);
        return instance;
    }

    /// <summary>An employee applies to an internal posting: an internal candidate linked to them, stage Applied.</summary>
    public async Task<JobApplication> ApplyInternalAsync(int employeeId, int requisitionId, string? note, CancellationToken ct)
    {
        var req = await db.Requisitions.SingleOrDefaultAsync(r => r.Id == requisitionId && r.Status == RequisitionStatus.Open && r.IsInternalPosting, ct)
            ?? throw DomainException.NotFound("recruiting.requisition_not_found");
        if (req.HiringManagerId == employeeId)
        {
            throw DomainException.Conflict("recruiting.own_requisition");
        }

        if (req.ClosingDate < Today)
        {
            throw DomainException.Conflict("recruiting.posting_closed");
        }

        var candidate = await db.Candidates.SingleOrDefaultAsync(c => c.EmployeeId == employeeId, ct);
        if (candidate is null)
        {
            var e = await db.Employees.SingleAsync(x => x.Id == employeeId, ct);
            candidate = new Candidate
            {
                FirstName = e.PreferredName ?? e.LegalFirstName,
                LastName = e.LegalLastName,
                Email = e.WorkEmail,
                Source = CandidateSource.Internal,
                EmployeeId = employeeId,
            };
            db.Candidates.Add(candidate);
            await db.SaveChangesAsync(ct);
        }
        else if (await db.Applications.AnyAsync(a => a.CandidateId == candidate.Id && a.RequisitionId == requisitionId, ct))
        {
            throw DomainException.Conflict("recruiting.already_applied");
        }

        return await AddApplicationAsync(requisitionId, candidate.Id, note, employeeId, ct);
    }

    public async Task<JobApplication> AddApplicationAsync(int requisitionId, int candidateId, string? note, int? actorId, CancellationToken ct)
    {
        var application = new JobApplication { RequisitionId = requisitionId, CandidateId = candidateId, Stage = ApplicationStage.Applied, AppliedOn = Today, Notes = note };
        db.Applications.Add(application);
        await db.SaveChangesAsync(ct);
        db.ApplicationEvents.Add(new ApplicationStageEvent { ApplicationId = application.Id, ToStage = ApplicationStage.Applied, ById = actorId, At = clock.GetUtcNow().UtcDateTime, Note = note });
        await db.SaveChangesAsync(ct);
        return application;
    }

    /// <summary>Moves an application between stages; Hired only through <see cref="HireAsync"/>.</summary>
    public async Task<JobApplication> MoveAsync(int applicationId, ApplicationStage stage, int? rating, string? note, int actorId, CancellationToken ct)
    {
        var app = await db.Applications.SingleAsync(a => a.Id == applicationId, ct);
        if (stage == ApplicationStage.Hired || app.Stage is ApplicationStage.Hired or ApplicationStage.Rejected)
        {
            throw DomainException.Conflict("recruiting.invalid_stage");
        }

        db.ApplicationEvents.Add(new ApplicationStageEvent { ApplicationId = app.Id, FromStage = app.Stage, ToStage = stage, ById = actorId, At = clock.GetUtcNow().UtcDateTime, Note = note });
        app.Stage = stage;
        app.Rating = rating ?? app.Rating;
        await db.SaveChangesAsync(ct);
        return app;
    }

    /// <summary>
    /// Hands an offer to HCM: an external candidate starts the normal <c>hcm.hire</c>; an internal one starts a
    /// <c>hcm.change_job</c> into the position. The application becomes Hired and the requisition Filled when full.
    /// </summary>
    public async Task<BpInstance> HireAsync(int applicationId, HireCandidateInput input, int actorId, CancellationToken ct)
    {
        var app = await db.Applications.Include(a => a.Candidate).Include(a => a.Requisition!).ThenInclude(r => r.Position)
            .SingleAsync(a => a.Id == applicationId, ct);
        var req = app.Requisition!;
        if (app.Stage != ApplicationStage.Offer || req.Status != RequisitionStatus.Open)
        {
            throw DomainException.Conflict("recruiting.not_at_offer");
        }

        var position = req.Position!;
        BpInstance instance;
        if (app.Candidate!.EmployeeId is { } employeeId)
        {
            instance = await hcm.StartChangeJobAsync(employeeId, input.StartDate,
                new ChangeJobPayload(position.Id, position.SupervisoryOrgId, req.HiringManagerId, input.CostCenterId, input.LocationId, null, "InternalMove"), actorId, ct);
        }
        else
        {
            var birth = input.BirthDate ?? throw new DomainException("recruiting.birth_date_required");
            instance = await hcm.StartHireAsync(new HirePayload(app.Candidate.FirstName, app.Candidate.LastName, null, birth, input.StartDate,
                position.Id, position.SupervisoryOrgId, req.HiringManagerId, input.CostCenterId, input.LocationId, WorkerType.Employee, 1m), actorId, ct);
        }

        db.ApplicationEvents.Add(new ApplicationStageEvent { ApplicationId = app.Id, FromStage = app.Stage, ToStage = ApplicationStage.Hired, ById = actorId, At = clock.GetUtcNow().UtcDateTime });
        app.Stage = ApplicationStage.Hired;
        app.HireInstanceId = instance.Id;
        var hired = await db.Applications.CountAsync(a => a.RequisitionId == req.Id && a.Stage == ApplicationStage.Hired && a.Id != app.Id, ct) + 1;
        if (hired >= req.Openings)
        {
            req.Status = RequisitionStatus.Filled;
        }

        await db.SaveChangesAsync(ct);
        return instance;
    }

    private async Task EnsureOpenPositionAsync(int positionId, CancellationToken ct)
    {
        if (!await db.Positions.AnyAsync(p => p.Id == positionId && p.Status == PositionStatus.Open, ct))
        {
            throw DomainException.Conflict("hcm.position_not_open");
        }
    }
}

/// <summary>Shared with the HCM handlers: a hire or internal move started from an application was denied or cancelled.</summary>
public static class RecruitingRules
{
    /// <summary>The application goes back to Offer and a requisition filled by it opens again.</summary>
    public static async Task RevertHireAsync(PeopleHubDbContext db, int instanceId, CancellationToken ct)
    {
        var apps = await db.Applications.Include(a => a.Requisition).Where(a => a.HireInstanceId == instanceId).ToListAsync(ct);
        foreach (var app in apps)
        {
            app.Stage = ApplicationStage.Offer;
            app.HireInstanceId = null;
            if (app.Requisition!.Status == RequisitionStatus.Filled)
            {
                app.Requisition.Status = RequisitionStatus.Open;
            }
        }
    }
}

/// <summary>Approved: the requisition opens (posted today if internal). Denied or cancelled: back to Draft.</summary>
public sealed class RequisitionHandler(PeopleHubDbContext db, TimeProvider clock) : IBusinessProcessHandler
{
    public string DefinitionKey => BpDefinitions.Requisition;

    public async Task OnCompletedAsync(BpInstance instance, CancellationToken ct)
    {
        var req = await db.Requisitions.SingleAsync(r => r.Id == instance.SubjectId, ct);
        req.Status = RequisitionStatus.Open;
        req.PostedOn = DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
    }

    public Task OnDeniedAsync(BpInstance instance, CancellationToken ct) => DraftAsync(instance, ct);

    public Task OnCancelledAsync(BpInstance instance, CancellationToken ct) => DraftAsync(instance, ct);

    public Task OnSentBackAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;

    private async Task DraftAsync(BpInstance instance, CancellationToken ct)
    {
        var req = await db.Requisitions.SingleAsync(r => r.Id == instance.SubjectId, ct);
        req.Status = RequisitionStatus.Draft;
    }
}
