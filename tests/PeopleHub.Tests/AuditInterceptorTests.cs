using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Hcm;
using PeopleHub.Data;

namespace PeopleHub.Tests;

[Trait("Category", "Database")]
[Collection("Database")]
public class AuditInterceptorTests
{
    [Fact]
    public async Task Insert_and_update_write_audit_rows_with_actor_and_stamps()
    {
        var audit = new AuditInterceptor(TimeProvider.System, new TestDb.FixedUser(42));
        await using var db = TestDb.Create(audit);
        await using var tx = await db.Database.BeginTransactionAsync();

        var code = "T-" + Guid.NewGuid().ToString("N")[..8];
        var cc = new CostCenter { Code = code, Name = "Audit test" };
        db.CostCenters.Add(cc);
        await db.SaveChangesAsync();

        cc.Name = "Audit test renamed";
        await db.SaveChangesAsync();

        var rows = await db.AuditLogs
            .Where(a => a.Entity == nameof(CostCenter) && a.EntityId == cc.Id.ToString())
            .OrderBy(a => a.Id)
            .ToListAsync();

        Assert.Equal(["Added", "Modified"], rows.Select(r => r.Action));
        Assert.All(rows, r => Assert.Equal(42, r.ActorId));
        Assert.Contains("Audit test renamed", rows[1].ChangesJson);
        Assert.Equal(42, cc.CreatedBy);
        Assert.NotNull(cc.UpdatedAt);

        await tx.RollbackAsync();
    }

    [Fact]
    public async Task Disabled_interceptor_still_stamps_but_writes_no_audit()
    {
        var audit = new AuditInterceptor(TimeProvider.System, new TestDb.FixedUser(null)) { Enabled = false };
        await using var db = TestDb.Create(audit);
        await using var tx = await db.Database.BeginTransactionAsync();

        var cc = new CostCenter { Code = "T-" + Guid.NewGuid().ToString("N")[..8], Name = "Seed" };
        db.CostCenters.Add(cc);
        await db.SaveChangesAsync();

        Assert.NotEqual(default, cc.CreatedAt);
        Assert.False(await db.AuditLogs.AnyAsync(a => a.Entity == nameof(CostCenter) && a.EntityId == cc.Id.ToString()));

        await tx.RollbackAsync();
    }
}
