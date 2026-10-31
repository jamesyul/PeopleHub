using PeopleHub.Core.Common;

namespace PeopleHub.Core.Talent;

public enum CourseAssignmentStatus { Assigned, InProgress, Completed }
public enum ReviewCycleStatus { Draft, Open, Closed }
public enum ReviewStatus { NotStarted, SelfSubmitted, ManagerSubmitted, Shared }
public enum RequisitionStatus { Draft, PendingApproval, Open, OnHold, Filled, Closed }
public enum CandidateSource { Internal, Referral, Agency, Web }
public enum ApplicationStage { Applied, Screening, Interview, Offer, Hired, Rejected }

public class Course : BaseEntity
{
    public required string Code { get; set; }
    public required string TitleEn { get; set; }
    public required string TitleEs { get; set; }
    public string? DescriptionEn { get; set; }
    public string? DescriptionEs { get; set; }
    public int DurationMinutes { get; set; }
    public bool IsMandatoryDefault { get; set; }

    /// <summary>Fake link; learning content is simulated.</summary>
    public string? ContentUrl { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>A course assigned to a person. Overdue is computed (due date passed and not completed), never stored.</summary>
public class CourseAssignment : BaseEntity
{
    public int EmployeeId { get; set; }
    public int CourseId { get; set; }
    public Course? Course { get; set; }
    public int? AssignedBy { get; set; }
    public DateOnly AssignedOn { get; set; }
    public DateOnly? DueDate { get; set; }
    public CourseAssignmentStatus Status { get; set; }
    public DateOnly? CompletedOn { get; set; }
    public int? Score { get; set; }
}

public class ReviewCycle : BaseEntity
{
    public required string Name { get; set; }
    public int Year { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly SelfDue { get; set; }
    public DateOnly ManagerDue { get; set; }
    public ReviewCycleStatus Status { get; set; }
}

/// <summary>One person's review in a cycle. The manager part is shown to the employee only once Shared.</summary>
public class Review : BaseEntity
{
    public int CycleId { get; set; }
    public ReviewCycle? Cycle { get; set; }
    public int EmployeeId { get; set; }

    /// <summary>The manager when the cycle opened.</summary>
    public int ReviewerId { get; set; }
    public ReviewStatus Status { get; set; }
    public string? SelfComments { get; set; }
    public string? ManagerComments { get; set; }
    public int? OverallRating { get; set; }
    public DateTime? SharedAt { get; set; }
    public List<ReviewGoal> Goals { get; set; } = [];
}

public class ReviewGoal : BaseEntity
{
    public int ReviewId { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public int WeightPct { get; set; }
    public int? SelfRating { get; set; }
    public int? ManagerRating { get; set; }
}

public class JobRequisition : BaseEntity
{
    public int PositionId { get; set; }
    public Hcm.Position? Position { get; set; }
    public int HiringManagerId { get; set; }
    public int? RecruiterId { get; set; }
    public int Openings { get; set; } = 1;
    public RequisitionStatus Status { get; set; }
    public bool IsInternalPosting { get; set; }
    public DateOnly? PostedOn { get; set; }
    public DateOnly? ClosingDate { get; set; }
    public string? Description { get; set; }
    public int? BpInstanceId { get; set; }
}

public class Candidate : BaseEntity
{
    public required string FirstName { get; set; }
    public required string LastName { get; set; }
    public required string Email { get; set; }
    public string? Phone { get; set; }
    public CandidateSource Source { get; set; }

    /// <summary>Set for internal applicants.</summary>
    public int? EmployeeId { get; set; }
}

public class JobApplication : BaseEntity
{
    public int RequisitionId { get; set; }
    public JobRequisition? Requisition { get; set; }
    public int CandidateId { get; set; }
    public Candidate? Candidate { get; set; }
    public ApplicationStage Stage { get; set; }
    public DateOnly AppliedOn { get; set; }
    public int? Rating { get; set; }
    public string? Notes { get; set; }

    /// <summary>The hire (or internal job change) process started from this application.</summary>
    public int? HireInstanceId { get; set; }
}

/// <summary>Append-only stage history of an application.</summary>
public class ApplicationStageEvent
{
    public long Id { get; set; }
    public int ApplicationId { get; set; }
    public ApplicationStage? FromStage { get; set; }
    public ApplicationStage ToStage { get; set; }
    public int? ById { get; set; }
    public DateTime At { get; set; }
    public string? Note { get; set; }
}
