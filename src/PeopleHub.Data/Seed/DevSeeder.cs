using System.Globalization;
using System.Text;
using Bogus;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Admin;
using PeopleHub.Core.Hcm;

namespace PeopleHub.Data.Seed;

/// <summary>
/// Deterministic fake data for development (52 employees, 8 orgs, test users). Never real data:
/// every email uses the reserved <c>.test</c> domain.
/// </summary>
public sealed partial class DevSeeder(PeopleHubDbContext db, AuditInterceptor audit, TimeProvider clock)
{
    /// <summary>Shared password of every seeded account. Development only.</summary>
    public const string DevPassword = "PeopleHub!2026";
    public const string EmailDomain = "peoplehub.test";

    private DateOnly _today;

    /// <summary>Seeds an empty database; returns false when data already exists.</summary>
    public async Task<bool> SeedAsync(Func<string, string> hashPassword, CancellationToken ct = default)
    {
        if (await db.Employees.AnyAsync(ct))
        {
            return false;
        }

        _today = DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        _hash = hashPassword;
        audit.Enabled = false;
        try
        {
            // Retry-on-failure needs user transactions to run inside the execution strategy.
            await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                db.ChangeTracker.Clear();
                await using var tx = await db.Database.BeginTransactionAsync(ct);
                var calendars = await SeedConfigAsync(ct);
                var people = await SeedHcmAsync(calendars, hashPassword, ct);
                await SeedSecurityAsync(people, ct);
                await SeedWorkflowAsync(people, ct);
                await SeedTimeAndAbsenceAsync(people, ct);
                await SeedPayAsync(people, ct);
                await SeedTalentAsync(people, ct);
                await tx.CommitAsync(ct);
            });
            return true;
        }
        finally
        {
            audit.Enabled = true;
        }
    }

    /// <summary>Deletes all rows (keeps the schema and the database).</summary>
    public async Task ResetAsync(CancellationToken ct = default)
    {
        await db.ApplicationEvents.ExecuteDeleteAsync(ct);
        await db.Applications.ExecuteDeleteAsync(ct);
        await db.Candidates.ExecuteDeleteAsync(ct);
        await db.Requisitions.ExecuteDeleteAsync(ct);
        await db.ReviewGoals.ExecuteDeleteAsync(ct);
        await db.Reviews.ExecuteDeleteAsync(ct);
        await db.ReviewCycles.ExecuteDeleteAsync(ct);
        await db.CourseAssignments.ExecuteDeleteAsync(ct);
        await db.Courses.ExecuteDeleteAsync(ct);
        await db.Payslips.ExecuteDeleteAsync(ct);
        await db.BankAccounts.ExecuteDeleteAsync(ct);
        await db.RewardItems.ExecuteDeleteAsync(ct);
        await db.BonusAwards.ExecuteDeleteAsync(ct);
        await db.BonusPlans.ExecuteDeleteAsync(ct);
        await db.Compensations.ExecuteDeleteAsync(ct);
        await db.Attachments.ExecuteDeleteAsync(ct);
        await db.AbsenceLedger.ExecuteDeleteAsync(ct);
        await db.AbsenceRequests.ExecuteDeleteAsync(ct);
        await db.Loas.ExecuteDeleteAsync(ct);
        await db.TimeEntries.ExecuteDeleteAsync(ct);
        await db.Timesheets.ExecuteDeleteAsync(ct);
        await db.TimePeriodReopens.ExecuteDeleteAsync(ct);
        await db.AuditLogs.ExecuteDeleteAsync(ct);
        await db.AccessLogs.ExecuteDeleteAsync(ct);
        await db.Notifications.ExecuteDeleteAsync(ct);
        await db.BpEvents.ExecuteDeleteAsync(ct);
        await db.BpTasks.ExecuteDeleteAsync(ct);
        await db.BpInstances.ExecuteDeleteAsync(ct);
        await db.BpDelegations.ExecuteDeleteAsync(ct);
        await db.BpSteps.ExecuteDeleteAsync(ct);
        await db.BpDefinitions.ExecuteDeleteAsync(ct);
        await db.UserRoles.ExecuteDeleteAsync(ct);
        await db.RolePermissions.ExecuteDeleteAsync(ct);
        await db.Permissions.ExecuteDeleteAsync(ct);
        await db.Roles.ExecuteDeleteAsync(ct);
        await db.Users.ExecuteDeleteAsync(ct);
        await db.Dependents.ExecuteDeleteAsync(ct);
        await db.Assignments.ExecuteDeleteAsync(ct);
        await db.Employees.ExecuteDeleteAsync(ct);
        await db.Positions.ExecuteDeleteAsync(ct);
        await db.JobProfiles.ExecuteDeleteAsync(ct);
        await db.Orgs.ExecuteUpdateAsync(s => s.SetProperty(o => o.ParentOrgId, (int?)null), ct);
        await db.Orgs.ExecuteDeleteAsync(ct);
        await db.CostCenters.ExecuteDeleteAsync(ct);
        await db.Locations.ExecuteDeleteAsync(ct);
        await db.Holidays.ExecuteDeleteAsync(ct);
        await db.HolidayCalendars.ExecuteDeleteAsync(ct);
        await db.AbsenceTypes.ExecuteDeleteAsync(ct);
        await db.LoaTypes.ExecuteDeleteAsync(ct);
    }

    private async Task<Dictionary<string, HolidayCalendar>> SeedConfigAsync(CancellationToken ct)
    {
        var y = _today.Year;
        HolidayCalendar Cal(string code, string name, params (int M, int D, string En, string Es)[] days) => new()
        {
            Code = code,
            Name = name,
            Country = "ES",
            Holidays = days.Select(d => new Holiday { Date = new DateOnly(y, d.M, d.D), NameEn = d.En, NameEs = d.Es }).ToList(),
        };

        (int, int, string, string)[] nationalDays =
        [
            (1, 1, "New Year's Day", "Año Nuevo"), (1, 6, "Epiphany", "Reyes"),
            (5, 1, "Labour Day", "Día del Trabajo"), (8, 15, "Assumption Day", "Asunción"), (10, 12, "National Day", "Fiesta Nacional"),
            (11, 1, "All Saints' Day", "Todos los Santos"), (12, 6, "Constitution Day", "Día de la Constitución"),
            (12, 8, "Immaculate Conception", "Inmaculada Concepción"), (12, 25, "Christmas Day", "Navidad"),
        ];

        // A location has one calendar, so regional calendars repeat the national days.
        var national = Cal("ES-NAT", "Spain national", nationalDays);
        var madrid = Cal("ES-MAD", "Madrid region",
            [.. nationalDays, (5, 2, "Madrid Region Day", "Día de la Comunidad de Madrid"), (5, 15, "Saint Isidore", "San Isidro")]);
        var andalusia = Cal("ES-AND", "Andalusia region", [.. nationalDays, (2, 28, "Andalusia Day", "Día de Andalucía")]);
        db.HolidayCalendars.AddRange(national, madrid, andalusia);

        db.AbsenceTypes.AddRange(
            new AbsenceType { Code = "ANNUAL", NameEn = "Annual leave", NameEs = "Vacaciones", AnnualEntitlement = 22, ColorToken = "brand" },
            new AbsenceType { Code = "PERSONAL", NameEn = "Personal days", NameEs = "Asuntos propios", AnnualEntitlement = 3, ColorToken = "accent" },
            new AbsenceType { Code = "SICK", NameEn = "Sick leave", NameEs = "Enfermedad", AllowNegative = true, RequiresAttachment = true, ColorToken = "danger" },
            new AbsenceType { Code = "TRAINING", NameEn = "Training", NameEs = "Formación", AllowNegative = true, ColorToken = "info" },
            new AbsenceType { Code = "UNPAID", NameEn = "Unpaid leave", NameEs = "Permiso no retribuido", AllowNegative = true, ColorToken = "muted" });

        db.LoaTypes.AddRange(
            new LoaType { Code = "PARENTAL", NameEn = "Parental leave", NameEs = "Permiso por nacimiento", RequiresAttachment = true },
            new LoaType { Code = "MEDICAL", NameEn = "Medical leave", NameEs = "Baja médica", RequiresAttachment = true },
            new LoaType { Code = "STUDY", NameEn = "Study leave", NameEs = "Excedencia por estudios" },
            new LoaType { Code = "UNPAID-LOA", NameEn = "Unpaid leave of absence", NameEs = "Excedencia voluntaria" });

        await db.SaveChangesAsync(ct);
        return new() { ["NAT"] = national, ["MAD"] = madrid, ["AND"] = andalusia };
    }

    private static string Ascii(string s)
    {
        var sb = new StringBuilder();
        foreach (var c in s.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark && char.IsLetterOrDigit(c))
            {
                sb.Append(char.ToLowerInvariant(c));
            }
        }

        return sb.ToString();
    }

    private static Faker NewFaker() => new("es") { Random = new Randomizer(20261030) };
}
