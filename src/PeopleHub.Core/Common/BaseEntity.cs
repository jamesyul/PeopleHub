namespace PeopleHub.Core.Common;

/// <summary>Common columns for every table except the append-only logs.</summary>
public abstract class BaseEntity
{
    public int Id { get; set; }
    public DateTime CreatedAt { get; set; }
    public int? CreatedBy { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public int? UpdatedBy { get; set; }

    /// <summary>Optimistic concurrency token (SQL Server rowversion).</summary>
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>
/// A row valid from <see cref="EffectiveFrom"/> to <see cref="EffectiveTo"/> (inclusive, null = open-ended).
/// Rows are never updated in place: a change closes the current row and inserts a new one.
/// </summary>
public interface IEffectiveDated
{
    DateOnly EffectiveFrom { get; set; }
    DateOnly? EffectiveTo { get; set; }
    string? ReasonCode { get; set; }
    int? BpInstanceId { get; set; }
}

/// <summary>The signed-in user as seen by business logic. Nothing else reads the token.</summary>
public interface ICurrentUser
{
    int? EmployeeId { get; }
}
