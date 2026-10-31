using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using PeopleHub.Core.Admin;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Workflow;

namespace PeopleHub.Data;

/// <summary>
/// Stamps created/updated columns and writes one <see cref="AuditLog"/> row per inserted, updated or deleted entity.
/// Audit rows are written after the save so generated ids are known.
/// </summary>
public sealed class AuditInterceptor(TimeProvider clock, ICurrentUser currentUser) : SaveChangesInterceptor
{
    /// <summary>Never copied into the audit log (password hashes, lockout counters).</summary>
    private static readonly HashSet<string> SensitiveUserColumns =
        [nameof(AppUser.PasswordHash), nameof(AppUser.FailedCount), nameof(AppUser.LockedUntil)];

    private static readonly HashSet<string> PayValueColumns =
    [
        "BaseSalary", "Grade", "TargetAmount", "AwardedAmount", "AnnualValue", "Gross", "IncomeTax", "SocialSecurity", "Net",
        "Iban", "BankName", "AccountHolder",
        "SelfComments", "ManagerComments", "OverallRating", "SelfRating", "ManagerRating", "Rating", "Notes",
        "Reason", "Comment", "FileName", "LoaTypeId", "AbsenceTypeId",
    ];

    private static readonly HashSet<string?> RedactedNamespaces = [typeof(Core.Pay.Payslip).Namespace, typeof(Core.Talent.Review).Namespace, typeof(Core.Absence.LeaveOfAbsence).Namespace];

    private List<(EntityEntry Entry, string Action, Dictionary<string, object?[]> Changes)> _pending = [];
    private bool _writingAudit;

    /// <summary>Off while seeding: audit starts after the seed.</summary>
    public bool Enabled { get; set; } = true;

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Capture(eventData.Context);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Capture(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public override int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        if (WriteAudit(eventData.Context))
        {
            eventData.Context!.SaveChanges();
            _writingAudit = false;
        }

        return result;
    }

    public override async ValueTask<int> SavedChangesAsync(
        SaveChangesCompletedEventData eventData, int result, CancellationToken cancellationToken = default)
    {
        if (WriteAudit(eventData.Context))
        {
            await eventData.Context!.SaveChangesAsync(cancellationToken);
            _writingAudit = false;
        }

        return result;
    }

    public override void SaveChangesFailed(DbContextErrorEventData eventData) => _pending = [];

    public override Task SaveChangesFailedAsync(DbContextErrorEventData eventData, CancellationToken cancellationToken = default)
    {
        _pending = [];
        return Task.CompletedTask;
    }

    private void Capture(DbContext? context)
    {
        if (context is null || _writingAudit)
        {
            return;
        }

        var now = clock.GetUtcNow().UtcDateTime;
        var actor = currentUser.EmployeeId;
        _pending = [];

        foreach (var entry in context.ChangeTracker.Entries())
        {
            if (entry.Entity is BaseEntity entity)
            {
                if (entry.State == EntityState.Added)
                {
                    entity.CreatedAt = now;
                    entity.CreatedBy ??= actor;
                }
                else if (entry.State == EntityState.Modified)
                {
                    entity.UpdatedAt = now;
                    entity.UpdatedBy = actor;
                }
            }

            if (!Enabled || entry.Entity is AuditLog or AccessLog or BpEvent or Core.Talent.ApplicationStageEvent
                || entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted))
            {
                continue;
            }

            var changes = new Dictionary<string, object?[]>();
            foreach (var p in entry.Properties)
            {
                var name = p.Metadata.Name;
                if (name is nameof(BaseEntity.RowVersion) or nameof(BaseEntity.UpdatedAt) or nameof(BaseEntity.UpdatedBy)
                    || (entry.Entity is AppUser && SensitiveUserColumns.Contains(name))
                    || (entry.Entity is Core.Absence.Attachment && name == nameof(Core.Absence.Attachment.Content)))
                {
                    continue;
                }

                // Pay amounts, account numbers, review content and absence reasons/types (health data): the audit says what changed, not the value (Admin reads the audit log).
                // Process payloads can carry salaries or IBANs; they stay readable in the process itself, by its own rules.
                var redact = (PayValueColumns.Contains(name) && RedactedNamespaces.Contains(entry.Entity.GetType().Namespace))
                    || (entry.Entity is BpInstance && name == nameof(BpInstance.PayloadJson));
                object? Shown(object? v) => redact && v is not null ? "[redacted]" : v;

                if (entry.State == EntityState.Added && p.CurrentValue is not null && !p.Metadata.IsPrimaryKey())
                {
                    changes[name] = [null, Shown(p.CurrentValue)];
                }
                else if (entry.State == EntityState.Modified && p.IsModified && !Equals(p.OriginalValue, p.CurrentValue))
                {
                    changes[name] = [Shown(p.OriginalValue), Shown(p.CurrentValue)];
                }
                else if (entry.State == EntityState.Deleted && p.OriginalValue is not null && !p.Metadata.IsPrimaryKey())
                {
                    changes[name] = [Shown(p.OriginalValue), null];
                }
            }

            // A login attempt or password change alone is not an HR data change.
            if (entry.State == EntityState.Modified && changes.Count == 0)
            {
                continue;
            }

            _pending.Add((entry, entry.State.ToString(), changes));
        }
    }

    /// <summary>Adds the audit rows; returns true when a second save is needed.</summary>
    private bool WriteAudit(DbContext? context)
    {
        if (context is null || _writingAudit || _pending.Count == 0)
        {
            return false;
        }

        var now = clock.GetUtcNow().UtcDateTime;
        foreach (var (entry, action, changes) in _pending)
        {
            var key = entry.Metadata.FindPrimaryKey()!.Properties
                .Select(p => entry.Property(p.Name).CurrentValue?.ToString());
            context.Set<AuditLog>().Add(new AuditLog
            {
                Entity = entry.Metadata.ClrType.Name,
                EntityId = string.Join(",", key),
                Action = action,
                ChangesJson = JsonSerializer.Serialize(changes),
                ActorId = currentUser.EmployeeId,
                At = now,
            });
        }

        _pending = [];
        _writingAudit = true;
        return true;
    }
}
