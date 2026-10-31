using Bogus;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Pay;
using PeopleHub.Core.Workflow;
using PeopleHub.Data.Absence;
using PeopleHub.Data.Hcm;
using PeopleHub.Data.Pay;
using PeopleHub.Data.Time;
using PeopleHub.Data.Workflow;

namespace PeopleHub.Data.Seed;

public sealed partial class DevSeeder
{
    /// <summary>Engine with every handler, acting for the demo people (scope rules are tested in the API).</summary>
    private BpEngine NewSeedEngine()
    {
        IBusinessProcessHandler[] handlers =
        [
            new HireHandler(db, new SeedPasswords(_hash)),
            new ChangeJobHandler(db),
            new TerminateHandler(db, clock),
            new TimesheetHandler(db, clock),
            new TimeOffHandler(db),
            new LoaHandler(db, clock),
            new BankAccountHandler(db, clock),
            new CompChangeHandler(db),
            new Talent.RequisitionHandler(db, clock),
        ];
        return new BpEngine(db, handlers, new AnyPool(), clock);
    }

    // Annual base salary band (EUR) per job profile, income tax rate per management level. Fake figures.
    private static readonly Dictionary<string, (int Min, int Max)> Bands = new()
    {
        ["CEO"] = (160000, 160000), ["DIR-ENG"] = (105000, 115000), ["DIR-OPS"] = (90000, 100000), ["DIR-SAL"] = (95000, 110000),
        ["DIR-PEO"] = (90000, 100000), ["LEAD-ENG"] = (62000, 72000), ["LEAD-OPS"] = (52000, 58000), ["LEAD-SAL"] = (55000, 62000),
        ["LEAD-MKT"] = (52000, 58000), ["LEAD-HR"] = (55000, 62000), ["SWE"] = (36000, 48000), ["SWE-SR"] = (52000, 62000),
        ["QA"] = (32000, 42000), ["OPS-SPEC"] = (26000, 32000), ["SALES-REP"] = (30000, 38000), ["MKT-SPEC"] = (30000, 38000),
        ["HRBP"] = (42000, 50000), ["HR-SPEC"] = (30000, 36000), ["HRIS-ADMIN"] = (40000, 46000), ["FIN-ANALYST"] = (36000, 44000),
    };

    /// <summary>
    /// F3 demo data: salary history (last year and an annual review on 1 January), bonus plans and awards,
    /// Total Rewards lines, 12 monthly payslips, one fake salary account each, a pending bank change (Ana)
    /// and a pending compensation change (HR-initiated, waiting for a second HR person).
    /// </summary>
    private async Task SeedPayAsync(SeedPeople people, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        var faker = new Faker("es") { Random = new Randomizer(20261101) };
        var year = _today.Year;
        var newYear = new DateOnly(year, 1, 1);
        var ids = people.ByKey.Values.Select(e => e.Id).ToList();
        var jobs = (await db.Assignments.AsNoTracking().Where(a => ids.Contains(a.EmployeeId))
                .Select(a => new { a.EmployeeId, a.EffectiveFrom, a.JobProfile!.Code, a.JobProfile.ManagementLevel })
                .ToListAsync(ct))
            .GroupBy(a => a.EmployeeId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(a => a.EffectiveFrom <= _today).ThenByDescending(a => a.EffectiveFrom).First());

        var plans = new[] { year - 1, year }.ToDictionary(y => y, y => new BonusPlan { Code = $"BONUS-{y}", Name = "Annual bonus", Year = y, TargetPctDefault = 0.10m });
        db.BonusPlans.AddRange(plans.Values);
        await db.SaveChangesAsync(ct);

        foreach (var (key, e) in people.ByKey)
        {
            var job = jobs[e.Id];
            var (min, max) = Bands[job.Code];
            var salary = Math.Round(faker.Random.Int(min, max) / 500m) * 500;
            var level = job.ManagementLevel;
            var grade = level switch
            {
                ManagementLevel.Executive => "G9",
                ManagementLevel.Director => "G8",
                ManagementLevel.Manager => "G6",
                _ => job.Code.EndsWith("-SR") || job.Code is "HRBP" or "HRIS-ADMIN" ? "G5" : "G4",
            };

            // Salary rows: hire level until the annual review on 1 January, then today's salary.
            if (e.HireDate < newYear)
            {
                var end = e.TerminationDate is { } t && t < newYear ? t : newYear.AddDays(-1);
                db.Compensations.Add(new Compensation { EmployeeId = e.Id, BaseSalary = Math.Round(salary / 1.03m / 100) * 100, Currency = "EUR", Grade = grade, EffectiveFrom = e.HireDate, EffectiveTo = end, ReasonCode = "Hire" });
            }

            if (e.TerminationDate is null || e.TerminationDate >= newYear)
            {
                var from = e.HireDate < newYear ? newYear : e.HireDate;
                db.Compensations.Add(new Compensation { EmployeeId = e.Id, BaseSalary = salary, Currency = "EUR", Grade = grade, EffectiveFrom = from, EffectiveTo = e.TerminationDate, ReasonCode = e.HireDate < newYear ? "AnnualReview" : "Hire" });
            }

            var bonusPct = job.Code == "SALES-REP" ? 0.15m : level switch
            {
                ManagementLevel.Executive => 0.25m,
                ManagementLevel.Director => 0.15m,
                ManagementLevel.Manager => 0.10m,
                _ => 0.05m,
            };
            var target = Math.Round(salary * bonusPct);
            if (e.HireDate.Year < year)
            {
                var lastTarget = Math.Round(target / 1.03m);
                db.BonusAwards.Add(new BonusAward
                {
                    EmployeeId = e.Id, BonusPlanId = plans[year - 1].Id, Year = year - 1, TargetAmount = lastTarget,
                    AwardedAmount = Math.Round(lastTarget * faker.Random.Decimal(0.8m, 1.2m)), Status = BonusStatus.Paid, PaidDate = new DateOnly(year, 3, 31),
                });
            }

            if (e.TerminationDate is not null && e.TerminationDate < _today)
            {
                continue;
            }

            db.BonusAwards.Add(new BonusAward { EmployeeId = e.Id, BonusPlanId = plans[year].Id, Year = year, TargetAmount = target, Status = BonusStatus.Target });

            RewardItem Reward(RewardCategory c, string en, string es, decimal value, bool employerCost = false) => new()
            {
                EmployeeId = e.Id, Year = year, Category = c, NameEn = en, NameEs = es, AnnualValue = value, Currency = "EUR", IsEmployerCost = employerCost,
            };
            db.RewardItems.AddRange(
                Reward(RewardCategory.BaseSalary, "Base salary", "Salario base", salary),
                Reward(RewardCategory.Bonus, "Bonus target", "Bonus objetivo", target),
                Reward(RewardCategory.Benefit, "Health insurance", "Seguro médico", 720, true),
                Reward(RewardCategory.Allowance, "Meal allowance", "Ticket restaurante", 1100, true),
                Reward(RewardCategory.Other, "Employer social security", "Seguridad Social a cargo de la empresa", Math.Round(salary * 0.30m), true));
            if (level != ManagementLevel.IndividualContributor)
            {
                db.RewardItems.Add(Reward(RewardCategory.Benefit, "Pension plan", "Plan de pensiones", Math.Round(salary * 0.03m), true));
            }

            // Salary account (fake Spanish-format IBAN, never a real one).
            if (key == "emp.luis")
            {
                db.BankAccounts.Add(new BankAccount
                {
                    EmployeeId = e.Id, BankName = "Caja Ficticia", AccountHolder = $"{e.LegalFirstName} {e.LegalLastName}",
                    Iban = $"ES00000000009{e.Id:D11}", Status = BankAccountStatus.Replaced, ValidFrom = e.HireDate, ValidTo = _today.AddYears(-1).AddDays(-1),
                });
            }

            db.BankAccounts.Add(new BankAccount
            {
                EmployeeId = e.Id, BankName = "Banco Demo", AccountHolder = $"{e.LegalFirstName} {e.LegalLastName}",
                Iban = $"ES00000000000{e.Id:D11}", Status = BankAccountStatus.Active,
                ValidFrom = key == "emp.luis" ? _today.AddYears(-1) : e.HireDate,
            });
        }

        await db.SaveChangesAsync(ct);

        // Payslips of the last 12 complete months, from the salary valid at the end of each month.
        var salaries = await db.Compensations.AsNoTracking().ToListAsync(ct);
        var firstOfThisMonth = new DateOnly(_today.Year, _today.Month, 1);
        foreach (var e in people.ByKey.Values)
        {
            var taxRate = jobs[e.Id].ManagementLevel switch
            {
                ManagementLevel.Executive => 0.37m,
                ManagementLevel.Director => 0.30m,
                ManagementLevel.Manager => 0.24m,
                _ => 0.17m,
            };
            for (var m = 1; m <= 12; m++)
            {
                var first = firstOfThisMonth.AddMonths(-m);
                var last = first.AddMonths(1).AddDays(-1);
                var comp = salaries.Where(c => c.EmployeeId == e.Id).AsQueryable().AsOf(last).SingleOrDefault();
                if (comp is null || e.HireDate > last || e.TerminationDate < first)
                {
                    continue;
                }

                var gross = Math.Round(comp.BaseSalary / 12, 2);
                var tax = Math.Round(gross * taxRate, 2);
                var ss = Math.Round(gross * 0.0635m, 2);
                db.Payslips.Add(new Payslip
                {
                    EmployeeId = e.Id, PeriodYear = first.Year, PeriodMonth = first.Month, Gross = gross, IncomeTax = tax, SocialSecurity = ss,
                    Net = gross - tax - ss, Currency = "EUR", IssuedAt = last.ToDateTime(new TimeOnly(12, 0), DateTimeKind.Utc),
                });
            }
        }

        await db.SaveChangesAsync(ct);

        var engine = NewSeedEngine();
        var pay = new PayService(db, engine, clock);
        var ana = people.ByKey["emp.ana"];
        await pay.RequestBankChangeAsync(ana.Id, "Banco Ejemplo", $"{ana.LegalFirstName} {ana.LegalLastName}", $"ES00 1111 2222 33 {ana.Id:D10}", ct);

        var gen01 = people.ByKey["gen01"].Id;
        var current = salaries.Where(c => c.EmployeeId == gen01).AsQueryable().AsOf(_today).Single();
        await pay.StartCompChangeAsync(gen01, people.ByKey["hr.global"].Id, firstOfThisMonth.AddMonths(1),
            Math.Round(current.BaseSalary * 1.06m / 500) * 500, current.Grade, "Promotion", ct);
    }
}
