using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Data;
using PeopleHub.Data.Seed;

namespace PeopleHub.Tests;

[Trait("Category", "Database")]
[Collection("Database")]
public class SeedTests
{
    private static readonly PasswordHasher<AppUser> Hasher = new();

    [Fact]
    public async Task Seed_is_idempotent_and_builds_a_consistent_organization()
    {
        var audit = new AuditInterceptor(TimeProvider.System, new TestDb.FixedUser(null));
        await using var db = TestDb.Create(audit);
        var seeder = new DevSeeder(db, audit, TimeProvider.System);

        await seeder.ResetAsync();
        Assert.True(await seeder.SeedAsync(p => Hasher.HashPassword(null!, p)));
        var counts = (await db.Employees.CountAsync(), await db.Assignments.CountAsync(), await db.Users.CountAsync());
        Assert.False(await seeder.SeedAsync(p => Hasher.HashPassword(null!, p)));
        Assert.Equal(counts, (await db.Employees.CountAsync(), await db.Assignments.CountAsync(), await db.Users.CountAsync()));

        // 52 people plus 3 demo hires (one pending, one in onboarding, one rejected).
        Assert.Equal(52, await db.Employees.CountAsync(e => e.Status != EmployeeStatus.PendingHire && e.Status != EmployeeStatus.Rejected));
        Assert.Equal(55, counts.Item1);
        Assert.True(await db.BpTasks.CountAsync(t => t.Status == Core.Workflow.BpTaskStatus.Pending) >= 7, "demo inbox tasks");
        Assert.False(await db.AuditLogs.AnyAsync(), "audit starts after the seed");
        Assert.All(await db.Employees.Select(e => e.WorkEmail).ToListAsync(), m => Assert.EndsWith("@" + DevSeeder.EmailDomain, m));

        // Effective dating: no overlaps per employee, and the future-dated change is not visible today.
        var all = await db.Assignments.AsNoTracking().ToListAsync();
        Assert.All(all.GroupBy(a => a.EmployeeId), g => Assert.False(EffectiveDating.HasOverlap(g), $"overlap for employee {g.Key}"));

        var today = DateOnly.FromDateTime(DateTime.Now);
        var ana = await db.Users.Where(u => u.Username == "emp.ana").Select(u => u.EmployeeId).SingleAsync();
        var marta = await db.Users.Where(u => u.Username == "mgr.marta").Select(u => u.EmployeeId).SingleAsync();
        Assert.Equal(marta, await db.Assignments.AsOf(today).Where(a => a.EmployeeId == ana).Select(a => a.ManagerId).SingleAsync());
        Assert.Equal(2, await db.Assignments.CountAsync(a => a.EmployeeId == ana));

        // Manager chain: Ana -> Marta -> Pablo -> CEO (no manager).
        var chain = new List<int?>();
        int? current = ana;
        while (current is not null && chain.Count < 10)
        {
            current = await db.Assignments.AsOf(today).Where(a => a.EmployeeId == current).Select(a => a.ManagerId).SingleOrDefaultAsync();
            chain.Add(current);
        }

        Assert.Equal(4, chain.Count);
        Assert.Null(chain[^1]);

        // Marta has 7 direct reports today.
        Assert.Equal(7, await db.Assignments.AsOf(today).CountAsync(a => a.ManagerId == marta));

        // The 11 test users exist; the terminated one cannot sign in.
        string[] testUsers = ["emp.ana", "emp.luis", "mgr.marta", "dir.pablo", "hr.sofia", "hr.global", "hrmgr.carla", "admin.hris", "admin.mgr", "new.joiner", "term.user"];
        Assert.Equal(testUsers.Length, await db.Users.CountAsync(u => testUsers.Contains(u.Username)));
        Assert.False(await db.Users.Where(u => u.Username == "term.user").Select(u => u.IsActive).SingleAsync());
    }
}
