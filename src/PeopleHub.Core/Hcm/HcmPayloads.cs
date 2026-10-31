namespace PeopleHub.Core.Hcm;

/// <summary>Proposed values of a hire, stored in the process payload.</summary>
public sealed record HirePayload(
    string LegalFirstName, string LegalLastName, string? PreferredName, DateOnly BirthDate, DateOnly HireDate,
    int PositionId, int SupervisoryOrgId, int? ManagerId, int CostCenterId, int LocationId, WorkerType WorkerType, decimal Fte);

/// <summary>Proposed job change; null fields keep the current value.</summary>
public sealed record ChangeJobPayload(
    int? PositionId, int? SupervisoryOrgId, int? ManagerId, int? CostCenterId, int? LocationId, decimal? Fte, string ReasonCode);

/// <summary>Termination date (last working day) and reason.</summary>
public sealed record TerminatePayload(DateOnly TerminationDate, string ReasonCode);

/// <summary>Hashes passwords for accounts created by processes (implemented by the API).</summary>
public interface IPasswordHashing
{
    string Hash(string password);
}
