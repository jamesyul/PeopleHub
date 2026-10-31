using System.ComponentModel.DataAnnotations;
using PeopleHub.Core.Talent;

namespace PeopleHub.Api.Talent;

/// <summary>A course of the catalog.</summary>
public sealed record CourseResponse(
    int Id, string Code, string TitleEn, string TitleEs, string? DescriptionEn, string? DescriptionEs,
    int DurationMinutes, bool IsMandatoryDefault, string? ContentUrl, bool IsActive);

/// <summary>Create or edit a course (HR).</summary>
public sealed record CourseBody
{
    [Required, MaxLength(40)] public required string Code { get; init; }
    [Required, MaxLength(200)] public required string TitleEn { get; init; }
    [Required, MaxLength(200)] public required string TitleEs { get; init; }
    [MaxLength(1000)] public string? DescriptionEn { get; init; }
    [MaxLength(1000)] public string? DescriptionEs { get; init; }
    [Range(5, 2400)] public int DurationMinutes { get; init; } = 30;
    public bool IsMandatoryDefault { get; init; }
    [Url, MaxLength(200)] public string? ContentUrl { get; init; }
    public bool IsActive { get; init; } = true;
}

/// <summary>A course assigned to a person. Overdue: due date passed and not completed.</summary>
public sealed record CourseAssignmentResponse(
    int Id, int EmployeeId, int CourseId, string CourseCode, string TitleEn, string TitleEs, int DurationMinutes, bool Mandatory,
    string? ContentUrl, DateOnly AssignedOn, DateOnly? DueDate, CourseAssignmentStatus Status, bool Overdue, DateOnly? CompletedOn, int? Score);

/// <summary>Finish a course (simulated); optional score.</summary>
public sealed record CompleteCourseBody
{
    [Range(0, 100)] public int? Score { get; init; }
}

/// <summary>Assign a course to people and/or everyone in an org subtree (only people in the HR scope).</summary>
public sealed record AssignCoursesBody
{
    public required int CourseId { get; init; }
    [MaxLength(500)] public IReadOnlyList<int>? EmployeeIds { get; init; }
    public int? OrgId { get; init; }
    public DateOnly? DueDate { get; init; }
}

/// <summary>Result of a bulk assignment.</summary>
public sealed record AssignResultResponse(int Created, int Skipped);

/// <summary>Learning status of one team member.</summary>
public sealed record TeamLearningRowResponse(
    int EmployeeId, string Name, int Assigned, int InProgress, int Completed, int Overdue, IReadOnlyList<CourseAssignmentResponse> Open);

/// <summary>A review cycle.</summary>
public sealed record ReviewCycleResponse(int Id, string Name, int Year, DateOnly StartDate, DateOnly SelfDue, DateOnly ManagerDue, ReviewCycleStatus Status);

/// <summary>Open a review cycle (HR): one review per employee with a manager.</summary>
public sealed record CycleBody
{
    [Required, MaxLength(100)] public required string Name { get; init; }
    [Range(2000, 2100)] public required int Year { get; init; }
    public required DateOnly StartDate { get; init; }
    public required DateOnly SelfDue { get; init; }
    public required DateOnly ManagerDue { get; init; }
}

/// <summary>A goal of a review. Manager rating is hidden from the employee until the review is shared.</summary>
public sealed record ReviewGoalResponse(int Id, string Title, string? Description, int WeightPct, int? SelfRating, int? ManagerRating);

/// <summary>A review as the caller may see it.</summary>
public sealed record ReviewResponse(
    int Id, int CycleId, string CycleName, ReviewCycleStatus CycleStatus, DateOnly SelfDue, DateOnly ManagerDue,
    int EmployeeId, string EmployeeName, int ReviewerId, string ReviewerName, ReviewStatus Status,
    string? SelfComments, string? ManagerComments, int? OverallRating, DateTimeOffset? SharedAt, IReadOnlyList<ReviewGoalResponse> Goals,
    bool CanEditSelf, bool CanEditManager, bool CanShare);

/// <summary>A goal in the self review (no id = new goal; goals left out are removed).</summary>
public sealed record GoalBody
{
    public int? Id { get; init; }
    [Required, MaxLength(200)] public required string Title { get; init; }
    [MaxLength(1000)] public string? Description { get; init; }
    [Range(0, 100)] public int WeightPct { get; init; }
    [Range(1, 5)] public int? Rating { get; init; }
}

/// <summary>Save (or submit) my self review. Submitting needs goal weights that add up to 100.</summary>
public sealed record SelfReviewBody
{
    [MaxLength(4000)] public string? Comments { get; init; }
    [MaxLength(20)] public IReadOnlyList<GoalBody> Goals { get; init; } = [];
    public bool Submit { get; init; }
}

/// <summary>Manager rating of one goal.</summary>
public sealed record GoalRatingBody
{
    public required int Id { get; init; }
    [Range(1, 5)] public int? Rating { get; init; }
}

/// <summary>Save (or submit) the manager part. Submitting needs an overall rating.</summary>
public sealed record ManagerReviewBody
{
    [MaxLength(4000)] public string? Comments { get; init; }
    [Range(1, 5)] public int? OverallRating { get; init; }
    [MaxLength(20)] public IReadOnlyList<GoalRatingBody> Goals { get; init; } = [];
    public bool Submit { get; init; }
}

/// <summary>An internal job posting.</summary>
public sealed record JobPostingResponse(
    int Id, string Title, string OrgName, string? Description, DateOnly? PostedOn, DateOnly? ClosingDate, int Openings, bool Applied, bool IsMine);

/// <summary>Apply to an internal posting with an optional note.</summary>
public sealed record ApplyBody
{
    [MaxLength(2000)] public string? Note { get; init; }
}

/// <summary>A job requisition.</summary>
public sealed record RequisitionResponse(
    int Id, int PositionId, string PositionTitle, int OrgId, string OrgName, int HiringManagerId, string HiringManagerName, int Openings,
    RequisitionStatus Status, bool IsInternalPosting, DateOnly? PostedOn, DateOnly? ClosingDate, string? Description, int? ProcessId, int Applications);

/// <summary>Create or edit a draft requisition. HR names the hiring manager; a manager is the hiring manager.</summary>
public sealed record RequisitionBody
{
    public required int PositionId { get; init; }
    [Range(1, 20)] public int Openings { get; init; } = 1;
    public bool IsInternalPosting { get; init; }
    public DateOnly? ClosingDate { get; init; }
    [MaxLength(4000)] public string? Description { get; init; }
    public int? HiringManagerId { get; init; }
}

/// <summary>An application in a requisition pipeline.</summary>
public sealed record ApplicationResponse(
    int Id, int RequisitionId, int CandidateId, string CandidateName, string Email, CandidateSource Source, bool Internal,
    ApplicationStage Stage, DateOnly AppliedOn, int? Rating, string? Notes, int? HireProcessId);

/// <summary>Move an application to another stage (Hired only through the hire action).</summary>
public sealed record StageBody
{
    public required ApplicationStage Stage { get; init; }
    [Range(1, 5)] public int? Rating { get; init; }
    [MaxLength(1000)] public string? Note { get; init; }
}

/// <summary>Add an external candidate to a requisition (HR).</summary>
public sealed record CandidateBody
{
    public required int RequisitionId { get; init; }
    [Required, MaxLength(100)] public required string FirstName { get; init; }
    [Required, MaxLength(100)] public required string LastName { get; init; }
    [Required, EmailAddress, MaxLength(200)] public required string Email { get; init; }
    [MaxLength(40)] public string? Phone { get; init; }
    public CandidateSource Source { get; init; } = CandidateSource.Web;
}

/// <summary>Hire the candidate at Offer: external = hcm.hire, internal = hcm.change_job into the position.</summary>
public sealed record HireCandidateBody
{
    public required DateOnly StartDate { get; init; }
    public DateOnly? BirthDate { get; init; }
    public required int CostCenterId { get; init; }
    public required int LocationId { get; init; }
}
