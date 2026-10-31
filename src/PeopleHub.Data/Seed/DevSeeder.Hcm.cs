using Bogus;
using PeopleHub.Core.Admin;
using PeopleHub.Core.Hcm;

namespace PeopleHub.Data.Seed;

public sealed partial class DevSeeder
{
    /// <summary>Seeded people by key (test username or generated key) and orgs by code.</summary>
    public sealed record SeedPeople(Dictionary<string, Employee> ByKey, Dictionary<string, SupervisoryOrg> Orgs);

    private sealed record Person(
        string Key, string First, string Last, string Org, string Profile, string? Manager,
        EmployeeStatus Status = EmployeeStatus.Active, int HireOffsetDays = 0, string? Username = null);

    private async Task<SeedPeople> SeedHcmAsync(
        Dictionary<string, HolidayCalendar> calendars, Func<string, string> hashPassword, CancellationToken ct)
    {
        var faker = NewFaker();

        var locations = new Dictionary<string, Location>
        {
            ["MAD"] = new() { Code = "MAD", Name = "Madrid", Country = "ES", City = "Madrid", TimeZone = "Europe/Madrid", HolidayCalendar = calendars["MAD"] },
            ["SEV"] = new() { Code = "SEV", Name = "Sevilla", Country = "ES", City = "Sevilla", TimeZone = "Europe/Madrid", HolidayCalendar = calendars["AND"] },
            ["REM"] = new() { Code = "REM", Name = "Remote", Country = "ES", City = "Remote", TimeZone = "Europe/Madrid", HolidayCalendar = calendars["NAT"] },
        };
        var costCenters = new Dictionary<string, CostCenter>
        {
            ["ENG"] = new() { Code = "CC-ENG", Name = "Engineering" },
            ["OPS"] = new() { Code = "CC-OPS", Name = "Operations" },
            ["GA"] = new() { Code = "CC-GA", Name = "General and Administrative" },
        };
        db.Locations.AddRange(locations.Values);
        db.CostCenters.AddRange(costCenters.Values);

        var root = new SupervisoryOrg { Code = "ROOT", Name = "PeopleHub Demo Co" };
        SupervisoryOrg Org(string code, string name, SupervisoryOrg parent) => new() { Code = code, Name = name, ParentOrg = parent };
        var eng = Org("ENG", "Engineering", root);
        var ops = Org("OPS", "Operations", root);
        var sal = Org("SAL", "Sales and Marketing", root);
        var peo = Org("PEO", "People and Finance", root);
        var orgs = new[] { root, eng, Org("ENG-BE", "Backend", eng), Org("ENG-FE", "Frontend and QA", eng), ops, sal, Org("SAL-MKT", "Marketing", sal), peo }
            .ToDictionary(o => o.Code);
        db.Orgs.AddRange(orgs.Values);

        JobProfile Profile(string code, string title, string family, ManagementLevel level) =>
            new() { Code = code, Title = title, JobFamily = family, ManagementLevel = level, IsManagerRole = level != ManagementLevel.IndividualContributor };
        var profiles = new[]
        {
            Profile("CEO", "Chief Executive Officer", "Executive", ManagementLevel.Executive),
            Profile("DIR-ENG", "Engineering Director", "Engineering", ManagementLevel.Director),
            Profile("DIR-OPS", "Operations Director", "Operations", ManagementLevel.Director),
            Profile("DIR-SAL", "Sales and Marketing Director", "Sales", ManagementLevel.Director),
            Profile("DIR-PEO", "People and Finance Director", "People", ManagementLevel.Director),
            Profile("LEAD-ENG", "Engineering Team Lead", "Engineering", ManagementLevel.Manager),
            Profile("LEAD-OPS", "Operations Team Lead", "Operations", ManagementLevel.Manager),
            Profile("LEAD-SAL", "Sales Team Lead", "Sales", ManagementLevel.Manager),
            Profile("LEAD-MKT", "Marketing Team Lead", "Sales", ManagementLevel.Manager),
            Profile("LEAD-HR", "HR Team Lead", "People", ManagementLevel.Manager),
            Profile("SWE", "Software Engineer", "Engineering", ManagementLevel.IndividualContributor),
            Profile("SWE-SR", "Senior Software Engineer", "Engineering", ManagementLevel.IndividualContributor),
            Profile("QA", "QA Engineer", "Engineering", ManagementLevel.IndividualContributor),
            Profile("OPS-SPEC", "Operations Specialist", "Operations", ManagementLevel.IndividualContributor),
            Profile("SALES-REP", "Account Executive", "Sales", ManagementLevel.IndividualContributor),
            Profile("MKT-SPEC", "Marketing Specialist", "Sales", ManagementLevel.IndividualContributor),
            Profile("HRBP", "HR Business Partner", "People", ManagementLevel.IndividualContributor),
            Profile("HR-SPEC", "HR Specialist", "People", ManagementLevel.IndividualContributor),
            Profile("HRIS-ADMIN", "HRIS Administrator", "People", ManagementLevel.IndividualContributor),
            Profile("FIN-ANALYST", "Finance Analyst", "People", ManagementLevel.IndividualContributor),
        }.ToDictionary(p => p.Code);
        db.JobProfiles.AddRange(profiles.Values);

        var people = new List<Person>
        {
            new("ceo", "Elena", "Navarro", "ROOT", "CEO", null, HireOffsetDays: -4000, Username: "ceo.elena"),
            new("dir.pablo", "Pablo", "Herrera", "ENG", "DIR-ENG", "ceo", HireOffsetDays: -3500, Username: "dir.pablo"),
            new("dir.ops", "Lucía", "Romero", "OPS", "DIR-OPS", "ceo", HireOffsetDays: -3300),
            new("dir.sales", "Javier", "Molina", "SAL", "DIR-SAL", "ceo", HireOffsetDays: -3000),
            new("dir.people", "Isabel", "Ortega", "PEO", "DIR-PEO", "ceo", HireOffsetDays: -3200),
            new("mgr.marta", "Marta", "Ruiz", "ENG-BE", "LEAD-ENG", "dir.pablo", HireOffsetDays: -2500, Username: "mgr.marta"),
            new("lead.fe", "Daniel", "Castro", "ENG-FE", "LEAD-ENG", "dir.pablo", HireOffsetDays: -2200),
            new("admin.mgr", "Raúl", "Medina", "OPS", "LEAD-OPS", "dir.ops", HireOffsetDays: -2400, Username: "admin.mgr"),
            new("lead.sales", "Carmen", "Vega", "SAL", "LEAD-SAL", "dir.sales", HireOffsetDays: -2100),
            new("lead.mkt", "Sergio", "Gil", "SAL-MKT", "LEAD-MKT", "dir.sales", HireOffsetDays: -1900),
            new("hrmgr.carla", "Carla", "Domínguez", "PEO", "LEAD-HR", "dir.people", HireOffsetDays: -2600, Username: "hrmgr.carla"),
            new("emp.ana", "Ana", "López", "ENG-BE", "SWE-SR", "mgr.marta", HireOffsetDays: -1200, Username: "emp.ana"),
            new("emp.luis", "Luis", "Martín", "SAL", "SALES-REP", "lead.sales", HireOffsetDays: -900, Username: "emp.luis"),
            new("hr.sofia", "Sofía", "Iglesias", "PEO", "HRBP", "hrmgr.carla", HireOffsetDays: -1500, Username: "hr.sofia"),
            new("hr.global", "Andrea", "Santos", "PEO", "HR-SPEC", "hrmgr.carla", HireOffsetDays: -1800, Username: "hr.global"),
            new("admin.hris", "Tomás", "Prieto", "PEO", "HRIS-ADMIN", "hrmgr.carla", HireOffsetDays: -1400, Username: "admin.hris"),
            new("new.joiner", "Nuria", "Campos", "ENG-FE", "QA", "lead.fe", HireOffsetDays: 7, Username: "new.joiner"),
            new("term.user", "Óscar", "Fuentes", "OPS", "OPS-SPEC", "admin.mgr", EmployeeStatus.Terminated, -1600, "term.user"),
        };

        // Generated individual contributors: (org, profile, manager, count) -> 34 people, 52 in total.
        var generated = new (string Org, string Profile, string Manager, int Count)[]
        {
            ("ENG-BE", "SWE", "mgr.marta", 6), ("ENG-FE", "QA", "lead.fe", 3), ("ENG-FE", "SWE", "lead.fe", 3),
            ("OPS", "OPS-SPEC", "admin.mgr", 9), ("SAL", "SALES-REP", "lead.sales", 7), ("SAL-MKT", "MKT-SPEC", "lead.mkt", 4),
            ("PEO", "FIN-ANALYST", "dir.people", 2),
        };
        var n = 0;
        foreach (var (org, profile, manager, count) in generated)
        {
            for (var i = 0; i < count; i++)
            {
                n++;
                var status = n switch { 3 or 14 or 22 => EmployeeStatus.OnLeave, 9 => EmployeeStatus.Terminated, _ => EmployeeStatus.Active };
                var offset = n == 12 ? 10 : -faker.Random.Int(60, 3000);
                people.Add(new Person($"gen{n:00}", faker.Name.FirstName(), faker.Name.LastName(), org, profile, manager, status, offset));
            }
        }

        var byKey = new Dictionary<string, Employee>();
        var positionNo = 0;
        Position NewPosition(string profileCode, string orgCode, PositionStatus status) => new()
        {
            Code = $"P-{++positionNo:0000}",
            Title = profiles[profileCode].Title,
            JobProfile = profiles[profileCode],
            SupervisoryOrg = orgs[orgCode],
            Status = status,
        };

        EmployeeAssignment NewAssignment(Employee e, string orgCode, string profileCode, Employee? manager, DateOnly from, DateOnly? to, string reason)
        {
            var location = orgCode.StartsWith("OPS") ? "SEV" : faker.Random.Int(0, 9) == 0 ? "REM" : "MAD";
            var cc = orgCode.StartsWith("ENG") ? "ENG" : orgCode == "OPS" ? "OPS" : "GA";
            return new EmployeeAssignment
            {
                Employee = e,
                Position = NewPosition(profileCode, orgCode, to is null ? PositionStatus.Filled : PositionStatus.Closed),
                SupervisoryOrg = orgs[orgCode],
                Manager = manager,
                CostCenter = costCenters[cc],
                Location = locations[location],
                JobProfile = profiles[profileCode],
                WorkerType = WorkerType.Employee,
                Fte = 1m,
                EffectiveFrom = from,
                EffectiveTo = to,
                ReasonCode = reason,
            };
        }

        foreach (var p in people)
        {
            var hire = _today.AddDays(p.HireOffsetDays);
            var first = p.First;
            var e = new Employee
            {
                EmployeeNumber = $"E{byKey.Count + 1001}",
                LegalFirstName = first,
                LegalLastName = p.Last,
                WorkEmail = $"{Ascii(first)}.{Ascii(p.Last)}@{EmailDomain}",
                PersonalPhone = faker.Phone.PhoneNumber("6## ### ###"),
                BirthDate = DateOnly.FromDateTime(faker.Date.Between(new DateTime(1965, 1, 1), new DateTime(2001, 12, 31))),
                HireDate = hire,
                Status = p.Status,
                TerminationDate = p.Status == EmployeeStatus.Terminated
                    ? _today.AddDays(-Math.Min(faker.Random.Int(30, 300), (_today.DayNumber - hire.DayNumber) / 2))
                    : null,
            };
            byKey[p.Key] = e;
            db.Employees.Add(e);

            var manager = p.Manager is null ? null : byKey[p.Manager];
            var end = e.TerminationDate;
            e.Assignments.Add(NewAssignment(e, p.Org, p.Profile, manager, hire, end, "Hire"));

            for (var d = 0; d < faker.Random.Int(0, 2); d++)
            {
                e.Dependents.Add(new Dependent
                {
                    FirstName = faker.Name.FirstName(),
                    LastName = p.Last,
                    Relationship = d == 0 ? DependentRelationship.Spouse : DependentRelationship.Child,
                    BirthDate = DateOnly.FromDateTime(faker.Date.Between(new DateTime(1970, 1, 1), new DateTime(2022, 12, 31))),
                    IsBeneficiary = d == 0,
                });
            }

            db.Users.Add(new AppUser
            {
                Employee = e,
                Username = p.Username ?? $"{Ascii(first)}.{Ascii(p.Last)}",
                PasswordHash = hashPassword(DevPassword),
                IsActive = p.Status != EmployeeStatus.Terminated,
                PreferredLocale = faker.Random.Bool() ? "es" : "en",
            });
        }

        // Effective-dating demo: the current row starts at the change; a closed row keeps what it was before.
        void History(string key, int daysAgo, string prevOrg, string prevProfile, string prevManager, string reason)
        {
            var e = byKey[key];
            var current = e.Assignments.Single(a => a.EffectiveTo is null);
            var from = _today.AddDays(-daysAgo);
            if (from <= current.EffectiveFrom)
            {
                from = current.EffectiveFrom.AddDays((_today.DayNumber - current.EffectiveFrom.DayNumber) / 2);
            }

            e.Assignments.Add(NewAssignment(e, prevOrg, prevProfile, byKey[prevManager], current.EffectiveFrom, from.AddDays(-1), current.ReasonCode!));
            current.EffectiveFrom = from;
            current.ReasonCode = reason;
        }

        History("emp.ana", 540, "ENG-BE", "SWE", "dir.pablo", "Promotion");
        History("emp.luis", 400, "SAL-MKT", "SALES-REP", "lead.mkt", "Transfer");
        History("hr.sofia", 300, "PEO", "HRBP", "dir.people", "ManagerChange");
        History("lead.fe", 800, "ENG-FE", "SWE", "dir.pablo", "Promotion");
        History("gen05", 200, "ENG-FE", "SWE", "lead.fe", "Transfer");

        // Future-dated manager change (gen20 moves from Raúl to Lucía in 30 days).
        var futureCurrent = byKey["gen20"].Assignments.Single(a => a.EffectiveTo is null);
        var futureFrom = _today.AddDays(30);
        futureCurrent.EffectiveTo = futureFrom.AddDays(-1);
        byKey["gen20"].Assignments.Add(NewAssignment(byKey["gen20"], "OPS", "OPS-SPEC", byKey["dir.ops"], futureFrom, null, "ManagerChange"));

        foreach (var i in Enumerable.Range(0, 3))
        {
            db.Positions.Add(NewPosition(i == 0 ? "SWE" : i == 1 ? "SALES-REP" : "HR-SPEC", i == 0 ? "ENG-BE" : i == 1 ? "SAL" : "PEO", PositionStatus.Open));
        }

        await db.SaveChangesAsync(ct);
        return new SeedPeople(byKey, orgs);
    }
}
