using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Hcm;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Data.Seed;

public sealed partial class DevSeeder
{
    private Func<string, string> _hash = p => p;

    private sealed class SeedPasswords(Func<string, string> hash) : IPasswordHashing
    {
        public string Hash(string password) => hash(password);
    }

    /// <summary>The seeder acts for the demo people; scope rules are tested in the API.</summary>
    private sealed class AnyPool : IPoolMembership
    {
        public Task<bool> CanActAsync(int actorId, string roleKey, int subjectEmployeeId, CancellationToken ct) => Task.FromResult(true);
    }

    /// <summary>Demo processes in several states, two delegations and the notifications they create.</summary>
    private async Task SeedDemoProcessesAsync(SeedPeople people, CancellationToken ct)
    {
        IBusinessProcessHandler[] handlers =
        [
            new HireHandler(db, new SeedPasswords(_hash)),
            new ChangeJobHandler(db),
            new TerminateHandler(db, clock),
        ];
        var engine = new BpEngine(db, handlers, new AnyPool(), clock);
        var hcm = new HcmService(db, engine, clock);
        int Id(string key) => people.ByKey[key].Id;

        async Task Act(BpInstance instance, string actor, BpAction action, string? comment = null)
        {
            var taskId = await db.BpTasks.Where(t => t.InstanceId == instance.Id && t.Status == BpTaskStatus.Pending)
                .Select(t => t.Id).SingleAsync(ct);
            await engine.ActAsync(taskId, Id(actor), action, comment, ct);
        }

        db.BpDelegations.AddRange(
            new BpDelegation { DelegatorId = Id("dir.pablo"), DelegateId = Id("mgr.marta"), FromDate = _today, ToDate = _today.AddDays(14) },
            new BpDelegation { DelegatorId = Id("lead.sales"), DelegateId = Id("emp.luis"), FromDate = _today.AddDays(-60), ToDate = _today.AddDays(-50), IsActive = false });
        await db.SaveChangesAsync(ct);

        var open = await db.Positions.Include(p => p.JobProfile).Where(p => p.Status == PositionStatus.Open).ToListAsync(ct);
        Position OpenOf(string profile) => open.First(p => p.JobProfile!.Code == profile);
        var refs = (
            Mad: await db.Locations.Where(l => l.Code == "MAD").Select(l => l.Id).SingleAsync(ct),
            Eng: await db.CostCenters.Where(c => c.Code == "CC-ENG").Select(c => c.Id).SingleAsync(ct),
            Ga: await db.CostCenters.Where(c => c.Code == "CC-GA").Select(c => c.Id).SingleAsync(ct));

        HirePayload Hire(string first, string last, Position position, string manager, int cc, int inDays) => new(
            first, last, null, new DateOnly(1995, 3, 14), _today.AddDays(inDays), position.Id, position.SupervisoryOrgId,
            Id(manager), cc, refs.Mad, WorkerType.Employee, 1m);

        // 1. Hire waiting for HR approval (pool).
        await hcm.StartHireAsync(Hire("Irene", "Pastor", OpenOf("SWE"), "mgr.marta", refs.Eng, 14), Id("hr.global"), ct);

        // 2. Hire approved by HR, onboarding to-do pending (pool).
        var hired = await hcm.StartHireAsync(Hire("Hugo", "Serrano", OpenOf("SALES-REP"), "dir.sales", refs.Ga, 7), Id("hr.sofia"), ct);
        await Act(hired, "hr.global", BpAction.Approve, "Budget confirmed");

        // 3. Hire denied.
        var denied = await hcm.StartHireAsync(Hire("Alba", "Rubio", OpenOf("HR-SPEC"), "hrmgr.carla", refs.Ga, 21), Id("hr.sofia"), ct);
        await Act(denied, "hr.global", BpAction.Deny, "Position on hold until next quarter");

        // 4. Manager-initiated promotion: manager step skipped (same person), HR pool pending.
        await hcm.StartChangeJobAsync(Id("gen01"), _today.AddDays(30),
            new ChangeJobPayload(null, null, null, null, null, null, "Promotion"), Id("mgr.marta"), ct);

        // 5. HR-initiated changes waiting for Marta (one of them sent back to the initiator).
        await hcm.StartChangeJobAsync(Id("gen02"), _today.AddDays(15),
            new ChangeJobPayload(null, null, null, null, null, 0.8m, "WorkingTimeChange"), Id("hr.global"), ct);
        var sentBack = await hcm.StartChangeJobAsync(Id("gen04"), _today.AddDays(20),
            new ChangeJobPayload(null, null, null, null, null, 0.5m, "WorkingTimeChange"), Id("hr.sofia"), ct);
        await Act(sentBack, "mgr.marta", BpAction.SendBack, "Please confirm the new schedule with the employee first");

        // 6. Completed manager change (future-dated, visible in history with as-of).
        var done = await hcm.StartChangeJobAsync(Id("gen06"), _today.AddDays(10),
            new ChangeJobPayload(null, null, Id("dir.pablo"), null, null, null, "ManagerChange"), Id("hr.global"), ct);
        await Act(done, "mgr.marta", BpAction.Approve);
        await Act(done, "hrmgr.carla", BpAction.Approve);

        // 7. Termination waiting for HR.
        await hcm.StartTerminateAsync(Id("gen15"), new TerminatePayload(_today.AddDays(45), "Resignation"), Id("hr.sofia"), ct);

        // 8. Change for a Sales person waiting for their manager.
        await hcm.StartChangeJobAsync(Id("gen25"), _today.AddDays(5),
            new ChangeJobPayload(null, null, null, null, null, 0.9m, "WorkingTimeChange"), Id("hr.global"), ct);
    }
}
