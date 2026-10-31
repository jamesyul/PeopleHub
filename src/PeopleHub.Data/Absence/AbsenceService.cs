using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Absence;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Data.Absence;

public sealed record AbsenceInput(int AbsenceTypeId, DateOnly StartDate, DateOnly EndDate, bool StartHalf, bool EndHalf, string? Comment);

public sealed record AbsencePreview(decimal Days, decimal BalanceBefore, decimal BalanceAfter, bool AllowNegative, IReadOnlyList<DateOnly> Holidays);

/// <summary>Balance of one absence type in one year, read from the ledger.</summary>
public sealed record AbsenceBalance(int AbsenceTypeId, decimal Entitlement, decimal Taken, decimal Pending, decimal Available);

public sealed record LoaInput(int LoaTypeId, DateOnly StartDate, DateOnly ExpectedEndDate, string? Reason);

/// <summary>
/// Time off and leave of absence. Balances come only from the append-only ledger (see <see cref="AbsenceLedgerEntry"/>).
/// Callers check permissions and scope, and wrap the multi-save methods in a transaction.
/// </summary>
public sealed class AbsenceService(PeopleHubDbContext db, BpEngine engine, TimeProvider clock)
{
    public DateOnly Today => DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

    /// <summary>Holidays of the employee's location calendar in a range (value: half day).</summary>
    public async Task<Dictionary<DateOnly, bool>> HolidaysAsync(int employeeId, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var calendarId = await db.Assignments.AsNoTracking()
            .Where(a => a.EmployeeId == employeeId && (a.EffectiveTo == null || a.EffectiveTo >= from))
            .OrderBy(a => a.EffectiveFrom <= from ? 0 : 1).ThenBy(a => a.EffectiveFrom)
            .Select(a => a.Location!.HolidayCalendarId)
            .FirstOrDefaultAsync(ct);
        return await db.Holidays.AsNoTracking()
            .Where(h => h.CalendarId == calendarId && h.Date >= from && h.Date <= to)
            .ToDictionaryAsync(h => h.Date, h => h.IsHalfDay, ct);
    }

    public async Task<IReadOnlyList<AbsenceBalance>> BalancesAsync(int employeeId, int year, CancellationToken ct)
    {
        var rows = await db.AbsenceLedger.AsNoTracking()
            .Where(l => l.EmployeeId == employeeId && l.Year == year)
            .GroupBy(l => new { l.AbsenceTypeId, l.EntryType })
            .Select(g => new { g.Key.AbsenceTypeId, g.Key.EntryType, Sum = g.Sum(l => l.Amount) })
            .ToListAsync(ct);
        var types = await db.AbsenceTypes.AsNoTracking().Where(t => t.IsActive).OrderBy(t => t.Id).Select(t => t.Id).ToListAsync(ct);

        return types.Select(id =>
        {
            decimal Sum(params LedgerEntryType[] kinds) => rows.Where(r => r.AbsenceTypeId == id && kinds.Contains(r.EntryType)).Sum(r => r.Sum);
            return new AbsenceBalance(id,
                Sum(LedgerEntryType.Accrual, LedgerEntryType.CarryOver, LedgerEntryType.Adjustment),
                -Sum(LedgerEntryType.Taken),
                -Sum(LedgerEntryType.Pending, LedgerEntryType.Release),
                rows.Where(r => r.AbsenceTypeId == id).Sum(r => r.Sum));
        }).ToList();
    }

    public async Task<AbsencePreview> PreviewAsync(int employeeId, AbsenceInput input, CancellationToken ct)
    {
        var type = await db.AbsenceTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Id == input.AbsenceTypeId && t.IsActive, ct)
            ?? throw DomainException.NotFound("absence.type_not_found");
        if (input.EndDate < input.StartDate)
        {
            throw new DomainException("absence.invalid_range");
        }

        if (input.EndDate.Year != input.StartDate.Year)
        {
            throw new DomainException("absence.cross_year");
        }

        var holidays = await HolidaysAsync(employeeId, input.StartDate, input.EndDate, ct);
        var days = AbsenceDays.Count(input.StartDate, input.EndDate, input.StartHalf, input.EndHalf, type.CountsWorkingDaysOnly, holidays);
        var before = await db.AbsenceLedger
            .Where(l => l.EmployeeId == employeeId && l.AbsenceTypeId == type.Id && l.Year == input.StartDate.Year)
            .SumAsync(l => l.Amount, ct);
        return new AbsencePreview(days, before, before - days, type.AllowNegative, holidays.Keys.Order().ToList());
    }

    public async Task<AbsenceRequest> RequestAsync(int employeeId, AbsenceInput input, CancellationToken ct)
    {
        var preview = await PreviewAsync(employeeId, input, ct);
        if (preview.Days <= 0)
        {
            throw new DomainException("absence.no_working_days");
        }

        if (!preview.AllowNegative && preview.BalanceAfter < 0)
        {
            throw DomainException.Conflict("absence.insufficient_balance");
        }

        if (await db.AbsenceRequests.AnyAsync(r => r.EmployeeId == employeeId
                && (r.Status == AbsenceRequestStatus.Pending || r.Status == AbsenceRequestStatus.Approved)
                && r.StartDate <= input.EndDate && r.EndDate >= input.StartDate, ct))
        {
            throw DomainException.Conflict("absence.overlap");
        }

        var type = await db.AbsenceTypes.AsNoTracking().SingleAsync(t => t.Id == input.AbsenceTypeId, ct);
        var request = new AbsenceRequest
        {
            EmployeeId = employeeId,
            AbsenceTypeId = type.Id,
            StartDate = input.StartDate,
            EndDate = input.EndDate,
            StartHalf = input.StartHalf,
            EndHalf = input.EndHalf,
            Days = preview.Days,
            Comment = input.Comment,
            Status = type.RequiresApproval ? AbsenceRequestStatus.Pending : AbsenceRequestStatus.Approved,
        };
        db.AbsenceRequests.Add(request);
        await db.SaveChangesAsync(ct);

        var year = input.StartDate.Year;
        if (!type.RequiresApproval)
        {
            Ledger(request, LedgerEntryType.Taken, -request.Days);
            await db.SaveChangesAsync(ct);
            return request;
        }

        Ledger(request, LedgerEntryType.Pending, -request.Days);
        await db.SaveChangesAsync(ct);

        var instance = await engine.StartAsync(BpDefinitions.TimeOff, nameof(AbsenceRequest), request.Id, employeeId, employeeId,
            input.StartDate, new
            {
                type.Code,
                type.NameEn,
                type.NameEs,
                request.StartDate,
                request.EndDate,
                request.StartHalf,
                request.EndHalf,
                request.Days,
                request.Comment,
                balanceAfter = preview.BalanceAfter,
                year,
            }, ct);
        request.BpInstanceId = instance.Id;
        await db.SaveChangesAsync(ct);
        return request;
    }

    /// <summary>Pending: cancels the process (reservation released). Approved and not started yet: reverses the days.</summary>
    public async Task CancelAsync(int employeeId, int requestId, CancellationToken ct)
    {
        var request = await db.AbsenceRequests.SingleOrDefaultAsync(r => r.Id == requestId && r.EmployeeId == employeeId, ct)
            ?? throw DomainException.NotFound("absence.request_not_found");

        if (request is { Status: AbsenceRequestStatus.Pending, BpInstanceId: { } instanceId })
        {
            await engine.CancelAsync(instanceId, employeeId, isMonitor: false, ct);
            return;
        }

        if (request.Status == AbsenceRequestStatus.Approved && request.StartDate > Today)
        {
            request.Status = AbsenceRequestStatus.Cancelled;
            Ledger(request, LedgerEntryType.Taken, request.Days, "Cancelled after approval");
            await db.SaveChangesAsync(ct);
            return;
        }

        throw DomainException.Conflict("absence.cannot_cancel");
    }

    public async Task AdjustAsync(int employeeId, int absenceTypeId, int year, decimal amount, string note, CancellationToken ct)
    {
        if (!await db.AbsenceTypes.AnyAsync(t => t.Id == absenceTypeId, ct))
        {
            throw DomainException.NotFound("absence.type_not_found");
        }

        db.AbsenceLedger.Add(new AbsenceLedgerEntry
        {
            EmployeeId = employeeId,
            AbsenceTypeId = absenceTypeId,
            Year = year,
            EntryType = LedgerEntryType.Adjustment,
            Amount = amount,
            Note = note,
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task<LeaveOfAbsence> RequestLoaAsync(int employeeId, LoaInput input, CancellationToken ct)
    {
        var type = await db.LoaTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Id == input.LoaTypeId && t.IsActive, ct)
            ?? throw DomainException.NotFound("absence.type_not_found");
        if (input.ExpectedEndDate < input.StartDate)
        {
            throw new DomainException("absence.invalid_range");
        }

        LoaStatus[] open = [LoaStatus.Pending, LoaStatus.Approved, LoaStatus.Active];
        if (await db.Loas.AnyAsync(l => l.EmployeeId == employeeId && open.Contains(l.Status)
                && l.StartDate <= input.ExpectedEndDate && l.ExpectedEndDate >= input.StartDate, ct))
        {
            throw DomainException.Conflict("absence.overlap");
        }

        var loa = new LeaveOfAbsence
        {
            EmployeeId = employeeId,
            LoaTypeId = type.Id,
            StartDate = input.StartDate,
            ExpectedEndDate = input.ExpectedEndDate,
            Reason = input.Reason,
            Status = LoaStatus.Pending,
        };
        db.Loas.Add(loa);
        await db.SaveChangesAsync(ct);

        var instance = await engine.StartAsync(BpDefinitions.Loa, nameof(LeaveOfAbsence), loa.Id, employeeId, employeeId,
            input.StartDate, new { type.Code, type.NameEn, type.NameEs, loa.StartDate, loa.ExpectedEndDate, loa.Reason, type.RequiresAttachment }, ct);
        loa.BpInstanceId = instance.Id;
        await db.SaveChangesAsync(ct);
        return loa;
    }

    /// <summary>Approved leaves whose start date has come: the leave becomes Active and the employee OnLeave.</summary>
    public async Task<int> ActivateDueLeavesAsync(CancellationToken ct)
    {
        var today = Today;
        var due = await db.Loas.Where(l => l.Status == LoaStatus.Approved && l.StartDate <= today).ToListAsync(ct);
        foreach (var loa in due)
        {
            await StartLeaveAsync(loa, ct);
        }

        await db.SaveChangesAsync(ct);
        return due.Count;
    }

    public async Task ReturnFromLeaveAsync(int loaId, DateOnly returnDate, CancellationToken ct)
    {
        var loa = await db.Loas.SingleOrDefaultAsync(l => l.Id == loaId, ct)
            ?? throw DomainException.NotFound("absence.loa_not_found");
        if (loa.Status != LoaStatus.Active || returnDate < loa.StartDate)
        {
            throw DomainException.Conflict("absence.loa_not_active");
        }

        // The return is recorded when it happens; a planned date stays the expected end date.
        if (returnDate > Today)
        {
            throw new DomainException("absence.return_in_future");
        }

        loa.Status = LoaStatus.Returned;
        loa.ActualReturnDate = returnDate;
        await db.Employees.Where(e => e.Id == loa.EmployeeId && e.Status == EmployeeStatus.OnLeave)
            .ForEachAsync(e => e.Status = EmployeeStatus.Active, ct);
        await db.SaveChangesAsync(ct);
    }

    private Task StartLeaveAsync(LeaveOfAbsence loa, CancellationToken ct) => AbsenceRules.StartLeaveAsync(db, loa, ct);

    private void Ledger(AbsenceRequest request, LedgerEntryType type, decimal amount, string? note = null) =>
        AbsenceRules.Ledger(db, request, type, amount, note);
}

/// <summary>Shared by the service and the process handlers (handlers cannot depend on the engine's callers).</summary>
internal static class AbsenceRules
{
    /// <summary>Types that require a justification cannot be approved without a file (the employee uploads it first).</summary>
    public static async Task EnsureAttachmentAsync(PeopleHubDbContext db, string ownerType, int ownerId, CancellationToken ct)
    {
        if (!await db.Attachments.AnyAsync(a => a.OwnerType == ownerType && a.OwnerId == ownerId, ct))
        {
            throw DomainException.Conflict("absence.attachment_required");
        }
    }

    public static async Task StartLeaveAsync(PeopleHubDbContext db, LeaveOfAbsence loa, CancellationToken ct)
    {
        loa.Status = LoaStatus.Active;
        await db.Employees.Where(e => e.Id == loa.EmployeeId && e.Status == EmployeeStatus.Active)
            .ForEachAsync(e => e.Status = EmployeeStatus.OnLeave, ct);
    }

    public static void Ledger(PeopleHubDbContext db, AbsenceRequest request, LedgerEntryType type, decimal amount, string? note = null) =>
        db.AbsenceLedger.Add(new AbsenceLedgerEntry
        {
            EmployeeId = request.EmployeeId,
            AbsenceTypeId = request.AbsenceTypeId,
            Year = request.StartDate.Year,
            EntryType = type,
            Amount = amount,
            AbsenceRequestId = request.Id,
            Note = note,
        });
}

/// <summary>Approved: reservation becomes Taken. Denied or cancelled: reservation released. Exact amounts, so sums stay right.</summary>
public sealed class TimeOffHandler(PeopleHubDbContext db) : IBusinessProcessHandler
{
    public string DefinitionKey => BpDefinitions.TimeOff;

    public async Task OnCompletedAsync(BpInstance instance, CancellationToken ct)
    {
        var request = await RequestOf(instance, ct);
        if (await db.AbsenceTypes.AnyAsync(t => t.Id == request.AbsenceTypeId && t.RequiresAttachment, ct))
        {
            await AbsenceRules.EnsureAttachmentAsync(db, AttachmentOwners.AbsenceRequest, request.Id, ct);
        }

        request.Status = AbsenceRequestStatus.Approved;
        AbsenceRules.Ledger(db, request, LedgerEntryType.Release, request.Days);
        AbsenceRules.Ledger(db, request, LedgerEntryType.Taken, -request.Days);
    }

    public Task OnDeniedAsync(BpInstance instance, CancellationToken ct) => CloseAsync(instance, AbsenceRequestStatus.Denied, ct);

    public Task OnCancelledAsync(BpInstance instance, CancellationToken ct) => CloseAsync(instance, AbsenceRequestStatus.Cancelled, ct);

    public Task OnSentBackAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;

    private async Task CloseAsync(BpInstance instance, AbsenceRequestStatus status, CancellationToken ct)
    {
        var request = await RequestOf(instance, ct);
        request.Status = status;
        AbsenceRules.Ledger(db, request, LedgerEntryType.Release, request.Days);
    }

    private Task<AbsenceRequest> RequestOf(BpInstance instance, CancellationToken ct) =>
        db.AbsenceRequests.SingleAsync(r => r.Id == instance.SubjectId, ct);
}

/// <summary>Approved: Active at once when the start date has come (employee OnLeave), otherwise on that date.</summary>
public sealed class LoaHandler(PeopleHubDbContext db, TimeProvider clock) : IBusinessProcessHandler
{
    public string DefinitionKey => BpDefinitions.Loa;

    public async Task OnCompletedAsync(BpInstance instance, CancellationToken ct)
    {
        var loa = await db.Loas.SingleAsync(l => l.Id == instance.SubjectId, ct);
        if (await db.LoaTypes.AnyAsync(t => t.Id == loa.LoaTypeId && t.RequiresAttachment, ct))
        {
            await AbsenceRules.EnsureAttachmentAsync(db, AttachmentOwners.Loa, loa.Id, ct);
        }

        loa.Status = LoaStatus.Approved;
        if (loa.StartDate <= DateOnly.FromDateTime(clock.GetLocalNow().DateTime))
        {
            await AbsenceRules.StartLeaveAsync(db, loa, ct);
        }
    }

    public Task OnDeniedAsync(BpInstance instance, CancellationToken ct) => SetAsync(instance, LoaStatus.Denied, ct);

    public Task OnCancelledAsync(BpInstance instance, CancellationToken ct) => SetAsync(instance, LoaStatus.Cancelled, ct);

    public Task OnSentBackAsync(BpInstance instance, CancellationToken ct) => Task.CompletedTask;

    private async Task SetAsync(BpInstance instance, LoaStatus status, CancellationToken ct)
    {
        var loa = await db.Loas.SingleAsync(l => l.Id == instance.SubjectId, ct);
        loa.Status = status;
    }
}
