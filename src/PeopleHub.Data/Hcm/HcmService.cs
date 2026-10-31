using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Seed;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Data.Hcm;

/// <summary>Starts HR processes. Callers check permissions and scope, and wrap the call in a transaction.</summary>
public sealed class HcmService(PeopleHubDbContext db, BpEngine engine, TimeProvider clock)
{
    private DateOnly Today => DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

    public async Task<BpInstance> StartHireAsync(HirePayload p, int initiatorId, CancellationToken ct)
    {
        var position = await db.Positions.SingleOrDefaultAsync(x => x.Id == p.PositionId, ct)
            ?? throw DomainException.NotFound("hcm.position_not_found");
        if (position.Status != PositionStatus.Open)
        {
            throw DomainException.Conflict("hcm.position_not_open");
        }

        if (p.HireDate < Today.AddDays(-30))
        {
            throw new DomainException("hcm.hire_date_too_old");
        }

        var number = await db.Employees.CountAsync(ct) + 1001;
        while (await db.Employees.AnyAsync(e => e.EmployeeNumber == $"E{number}", ct))
        {
            number++;
        }

        var emailBase = $"{HireHandler.Slug(p.LegalFirstName)}.{HireHandler.Slug(p.LegalLastName)}";
        var email = $"{emailBase}@{DevSeeder.EmailDomain}";
        for (var n = 2; await db.Employees.AnyAsync(e => e.WorkEmail == email, ct); n++)
        {
            email = $"{emailBase}{n}@{DevSeeder.EmailDomain}";
        }

        var employee = new Employee
        {
            EmployeeNumber = $"E{number}",
            LegalFirstName = p.LegalFirstName,
            LegalLastName = p.LegalLastName,
            PreferredName = p.PreferredName,
            WorkEmail = email,
            BirthDate = p.BirthDate,
            HireDate = p.HireDate,
            Status = EmployeeStatus.PendingHire,
        };
        employee.Assignments.Add(new EmployeeAssignment
        {
            Employee = employee,
            PositionId = position.Id,
            JobProfileId = position.JobProfileId,
            SupervisoryOrgId = p.SupervisoryOrgId,
            ManagerId = p.ManagerId,
            CostCenterId = p.CostCenterId,
            LocationId = p.LocationId,
            WorkerType = p.WorkerType,
            Fte = p.Fte,
            EffectiveFrom = p.HireDate,
            ReasonCode = "Hire",
        });
        db.Employees.Add(employee);
        await db.SaveChangesAsync(ct);

        return await engine.StartAsync(BpDefinitions.Hire, nameof(Employee), employee.Id, employee.Id, initiatorId, p.HireDate, p, ct);
    }

    public async Task<BpInstance> StartChangeJobAsync(int employeeId, DateOnly effectiveDate, ChangeJobPayload p, int initiatorId, CancellationToken ct)
    {
        await EnsureActiveAsync(employeeId, ct);
        if (p.PositionId is { } pid && !await db.Positions.AnyAsync(x => x.Id == pid && x.Status == PositionStatus.Open, ct))
        {
            throw DomainException.Conflict("hcm.position_not_open");
        }

        if (await db.Assignments.AnyAsync(a => a.EmployeeId == employeeId && a.EffectiveFrom >= effectiveDate, ct))
        {
            throw DomainException.Conflict("effective_dating.later_row_exists");
        }

        await EnsureNoOpenProcessAsync(employeeId, ct);
        return await engine.StartAsync(BpDefinitions.ChangeJob, nameof(Employee), employeeId, employeeId, initiatorId, effectiveDate, p, ct);
    }

    public async Task<BpInstance> StartTerminateAsync(int employeeId, TerminatePayload p, int initiatorId, CancellationToken ct)
    {
        await EnsureActiveAsync(employeeId, ct);
        if (employeeId == initiatorId)
        {
            throw new DomainException("hcm.cannot_terminate_self");
        }

        await EnsureNoOpenProcessAsync(employeeId, ct);
        return await engine.StartAsync(BpDefinitions.Terminate, nameof(Employee), employeeId, employeeId, initiatorId, p.TerminationDate, p, ct);
    }

    private async Task EnsureActiveAsync(int employeeId, CancellationToken ct)
    {
        var status = await db.Employees.Where(e => e.Id == employeeId).Select(e => (EmployeeStatus?)e.Status).SingleOrDefaultAsync(ct)
            ?? throw DomainException.NotFound("hcm.employee_not_found");
        if (status is not (EmployeeStatus.Active or EmployeeStatus.OnLeave))
        {
            throw DomainException.Conflict("hcm.employee_not_active");
        }
    }

    // One open HCM process per employee keeps effective-dated changes in a predictable order.
    private async Task EnsureNoOpenProcessAsync(int employeeId, CancellationToken ct)
    {
        string[] keys = [BpDefinitions.ChangeJob, BpDefinitions.Terminate];
        if (await db.BpInstances.AnyAsync(i => i.SubjectEmployeeId == employeeId && i.Status == InstanceStatus.InProgress
                && keys.Contains(i.Definition!.Key), ct))
        {
            throw DomainException.Conflict("hcm.process_already_open");
        }
    }
}
