using System.Text;
using Bogus;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Absence;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Time;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Absence;
using PeopleHub.Data.Hcm;
using PeopleHub.Data.Time;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Data.Seed;

public sealed partial class DevSeeder
{
    /// <summary>
    /// F2 demo data: balances, ~60 past approved absences, 6 months of time entries (past weeks approved,
    /// last week submitted in Engineering, this week draft, 3 forgotten check-outs), 8 pending requests in
    /// Marta's team, leaves of absence (3 active, 1 pending with a PDF).
    /// </summary>
    private async Task SeedTimeAndAbsenceAsync(SeedPeople people, CancellationToken ct)
    {
        var faker = new Faker("es") { Random = new Randomizer(20261031) };
        var zone = TimeZoneInfo.FindSystemTimeZoneById(TimeService.DefaultTimeZone);
        var types = await db.AbsenceTypes.ToDictionaryAsync(t => t.Code, ct);
        var loaTypes = await db.LoaTypes.ToDictionaryAsync(t => t.Code, ct);
        var year = _today.Year;
        var yesterday = _today.AddDays(-1);
        var thisWeek = TimePeriods.WeekStartOf(_today);
        var lastWeek = thisWeek.AddDays(-7);

        var holidaysByCalendar = (await db.Holidays.AsNoTracking().ToListAsync(ct))
            .GroupBy(h => h.CalendarId)
            .ToDictionary(g => g.Key, g => g.ToDictionary(h => h.Date, h => h.IsHalfDay));
        var calendarOf = (await db.Assignments.AsNoTracking()
                .Select(a => new { a.EmployeeId, a.EffectiveFrom, a.Location!.HolidayCalendarId })
                .ToListAsync(ct))
            .GroupBy(a => a.EmployeeId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(a => a.EffectiveFrom <= _today).ThenByDescending(a => a.EffectiveFrom).First().HolidayCalendarId);
        IReadOnlyDictionary<DateOnly, bool> HolidaysOf(int employeeId) =>
            calendarOf.TryGetValue(employeeId, out var c) && c is { } id && holidaysByCalendar.TryGetValue(id, out var h) ? h : new Dictionary<DateOnly, bool>();

        var staff = people.ByKey.Where(p => p.Value.HireDate <= _today && p.Value.Status is EmployeeStatus.Active or EmployeeStatus.OnLeave).ToList();

        // 1. Yearly entitlement (and some carry-over) for everyone working.
        foreach (var (_, e) in staff)
        {
            db.AbsenceLedger.Add(new AbsenceLedgerEntry { EmployeeId = e.Id, AbsenceTypeId = types["ANNUAL"].Id, Year = year, EntryType = LedgerEntryType.Accrual, Amount = 22 });
            db.AbsenceLedger.Add(new AbsenceLedgerEntry { EmployeeId = e.Id, AbsenceTypeId = types["PERSONAL"].Id, Year = year, EntryType = LedgerEntryType.Accrual, Amount = 3 });
            var carry = faker.Random.Int(0, 3);
            if (carry > 0)
            {
                db.AbsenceLedger.Add(new AbsenceLedgerEntry { EmployeeId = e.Id, AbsenceTypeId = types["ANNUAL"].Id, Year = year, EntryType = LedgerEntryType.CarryOver, Amount = carry });
            }
        }

        // 2. Leaves of absence of the three people seeded as OnLeave (started 30 days ago).
        var leaveStart = _today.AddDays(-30);
        var onLeave = new[] { ("gen03", "MEDICAL"), ("gen14", "STUDY"), ("gen22", "PARENTAL") };
        foreach (var (key, type) in onLeave)
        {
            db.Loas.Add(new LeaveOfAbsence
            {
                EmployeeId = people.ByKey[key].Id,
                LoaTypeId = loaTypes[type].Id,
                StartDate = leaveStart,
                ExpectedEndDate = _today.AddDays(60),
                Status = LoaStatus.Active,
            });
        }

        // 3. ~60 past approved absences. Dates are recorded so no time entry is created on them.
        var absent = new Dictionary<int, HashSet<DateOnly>>();
        var past = new List<AbsenceRequest>();
        var active = staff.Where(p => p.Value.Status == EmployeeStatus.Active).Select(p => p.Value).ToList();
        while (past.Count < 60)
        {
            var e = faker.PickRandom(active);
            var type = faker.Random.Int(0, 99) switch { < 70 => types["ANNUAL"], < 85 => types["PERSONAL"], _ => types["SICK"] };
            var start = _today.AddDays(-faker.Random.Int(10, 160));
            var end = start.AddDays(faker.Random.Int(0, type.Code == "PERSONAL" ? 0 : 4));
            if (start.Year != year || start < e.HireDate || end >= _today)
            {
                continue;
            }

            var days = AbsenceDays.Count(start, end, false, false, type.CountsWorkingDaysOnly, HolidaysOf(e.Id));
            var taken = past.Where(r => r.EmployeeId == e.Id && r.AbsenceTypeId == type.Id).Sum(r => r.Days);
            var mine = absent.TryGetValue(e.Id, out var set) ? set : absent[e.Id] = [];
            if (days <= 0 || (!type.AllowNegative && taken + days > type.AnnualEntitlement) || DatesOf(start, end).Any(mine.Contains))
            {
                continue;
            }

            mine.UnionWith(DatesOf(start, end));
            past.Add(new AbsenceRequest
            {
                EmployeeId = e.Id,
                AbsenceTypeId = type.Id,
                StartDate = start,
                EndDate = end,
                Days = days,
                Status = AbsenceRequestStatus.Approved,
            });
        }

        db.AbsenceRequests.AddRange(past);
        await db.SaveChangesAsync(ct);
        foreach (var r in past)
        {
            AbsenceRules.Ledger(db, r, LedgerEntryType.Pending, -r.Days);
            AbsenceRules.Ledger(db, r, LedgerEntryType.Release, r.Days);
            AbsenceRules.Ledger(db, r, LedgerEntryType.Taken, -r.Days);
        }

        await db.SaveChangesAsync(ct);

        // 4. Time entries for the last 6 months (weekdays, not holidays, not absent).
        string[] forgotten = ["gen07", "gen08", "gen16"];
        var entries = new List<(TimeEntry Entry, DateOnly Week)>();
        foreach (var (key, e) in people.ByKey.Where(p => p.Value.HireDate <= yesterday))
        {
            var from = e.HireDate > _today.AddDays(-182) ? e.HireDate : _today.AddDays(-182);
            var to = e.TerminationDate is { } t && t < yesterday ? t : yesterday;
            if (onLeave.Any(l => l.Item1 == key))
            {
                to = leaveStart.AddDays(-1);
            }

            var holidays = HolidaysOf(e.Id);
            var off = absent.GetValueOrDefault(e.Id) ?? [];
            for (var d = from; d <= to; d = d.AddDays(1))
            {
                if (d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday || holidays.ContainsKey(d) || off.Contains(d))
                {
                    continue;
                }

                var local = d.ToDateTime(new TimeOnly(8, 0)).AddMinutes(faker.Random.Int(0, 90));
                var checkIn = TimeZoneInfo.ConvertTimeToUtc(local, zone);
                var breakMinutes = faker.Random.Int(30, 60);
                var week = TimePeriods.WeekStartOf(d);
                entries.Add((new TimeEntry
                {
                    EmployeeId = e.Id,
                    WorkDate = d,
                    CheckInAt = checkIn,
                    CheckOutAt = checkIn.AddMinutes(faker.Random.Int(480, 540) + breakMinutes),
                    BreakMinutes = breakMinutes,
                    Source = key == "gen10" ? TimeSource.Mobile : TimeSource.Web,
                    Status = week < lastWeek ? TimeEntryStatus.Approved : TimeEntryStatus.Draft,
                }, week));
            }

            // Forgotten check-out: the latest entry of this week stays open.
            if (forgotten.Contains(key) && entries.LastOrDefault(x => x.Entry.EmployeeId == e.Id && x.Week == thisWeek) is { Entry: { } open })
            {
                open.CheckOutAt = null;
            }
        }

        var engWeek = await db.Assignments.AsNoTracking().AsOf(_today)
            .Where(a => a.SupervisoryOrg!.Code.StartsWith("ENG"))
            .Select(a => a.EmployeeId)
            .ToListAsync(ct);

        // Approved sheets for past weeks (and last week outside Engineering); Engineering submits last week below.
        var sheets = entries
            .Where(x => x.Week < lastWeek || (x.Week == lastWeek && !engWeek.Contains(x.Entry.EmployeeId)))
            .GroupBy(x => (x.Entry.EmployeeId, x.Week))
            .Select(g => new Timesheet
            {
                EmployeeId = g.Key.EmployeeId,
                WeekStart = g.Key.Week,
                Status = TimesheetStatus.Approved,
                TotalMinutes = g.Sum(x => TimesheetRules.WorkedMinutes(x.Entry)),
                SubmittedAt = g.Key.Week.AddDays(7).ToDateTime(new TimeOnly(9, 0), DateTimeKind.Utc),
            })
            .ToDictionary(s => (s.EmployeeId, s.WeekStart));
        db.Timesheets.AddRange(sheets.Values);
        await db.SaveChangesAsync(ct);

        foreach (var (entry, week) in entries)
        {
            if (sheets.TryGetValue((entry.EmployeeId, week), out var sheet))
            {
                entry.TimesheetId = sheet.Id;
                entry.Status = TimeEntryStatus.Approved;
            }
        }

        db.TimeEntries.AddRange(entries.Select(x => x.Entry));
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();

        var engine = NewSeedEngine();
        var time = new TimeService(db, engine, clock);
        var absence = new AbsenceService(db, engine, clock);

        foreach (var employeeId in engWeek.Where(id => entries.Any(x => x.Entry.EmployeeId == id && x.Week == lastWeek)))
        {
            await time.SubmitWeekAsync(employeeId, lastWeek, ct);
        }

        // 5. Eight pending requests in Marta's team (batch approval demo).
        var nextMonday = thisWeek.AddDays(7);
        (string Key, int Weeks, int Length)[] pending =
        [
            ("emp.ana", 1, 2), ("emp.ana", 3, 0), ("emp.ana", 6, 4), ("gen01", 2, 1),
            ("gen02", 2, 2), ("gen04", 4, 0), ("gen05", 1, 1), ("gen06", 5, 3),
        ];
        foreach (var (key, weeks, length) in pending)
        {
            var start = nextMonday.AddDays(7 * weeks - 7 + faker.Random.Int(0, 4 - length));
            try
            {
                await absence.RequestAsync(people.ByKey[key].Id,
                    new AbsenceInput(types["ANNUAL"].Id, start, start.AddDays(length), false, false, "Family trip"), ct);
            }
            catch (DomainException)
            {
                // Rules are checked before anything is saved: a date that falls on a holiday or across a year is skipped.
                db.ChangeTracker.Clear();
            }
        }

        // 6. Pending medical leave in Engineering (HR approval) with a justification PDF.
        var gen05 = people.ByKey["gen05"].Id;
        var loa = await absence.RequestLoaAsync(gen05,
            new LoaInput(loaTypes["MEDICAL"].Id, _today.AddDays(14), _today.AddDays(44), "Planned surgery and recovery"), ct);
        var pdf = FakePdf("Medical certificate - FAKE TEST DATA");
        db.Attachments.Add(new Attachment
        {
            OwnerType = AttachmentOwners.Loa,
            OwnerId = loa.Id,
            EmployeeId = gen05,
            FileName = "medical-certificate.pdf",
            ContentType = "application/pdf",
            SizeBytes = pdf.Length,
            Content = pdf,
            UploadedBy = gen05,
        });
        await db.SaveChangesAsync(ct);
    }

    private static IEnumerable<DateOnly> DatesOf(DateOnly start, DateOnly end)
    {
        for (var d = start; d <= end; d = d.AddDays(1))
        {
            yield return d;
        }
    }

    /// <summary>A one-page PDF with a single line of text (test data only).</summary>
    public static byte[] FakePdf(string text)
    {
        var content = $"BT /F1 18 Tf 72 760 Td ({text}) Tj ET";
        var objects = new[]
        {
            "<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            $"<< /Length {content.Length} >>\nstream\n{content}\nendstream",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        };

        var sb = new StringBuilder("%PDF-1.4\n");
        var offsets = new List<int>();
        for (var i = 0; i < objects.Length; i++)
        {
            offsets.Add(sb.Length);
            sb.Append($"{i + 1} 0 obj\n{objects[i]}\nendobj\n");
        }

        var xref = sb.Length;
        sb.Append($"xref\n0 {objects.Length + 1}\n0000000000 65535 f \n");
        foreach (var o in offsets)
        {
            sb.Append($"{o:D10} 00000 n \n");
        }

        sb.Append($"trailer\n<< /Size {objects.Length + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n");
        return Encoding.ASCII.GetBytes(sb.ToString());
    }
}
