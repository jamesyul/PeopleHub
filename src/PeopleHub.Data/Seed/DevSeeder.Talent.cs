using Bogus;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Talent;
using PeopleHub.Data.Hcm;
using PeopleHub.Data.Talent;

namespace PeopleHub.Data.Seed;

public sealed partial class DevSeeder
{
    /// <summary>
    /// F4 demo data: 25 courses (3 mandatory) with ~300 assignments incl. overdue, an open mid-year review
    /// cycle with reviews in every state, 6 requisitions (internal postings, one waiting for approval, one
    /// filled) and ~22 candidates (3 internal) across the pipeline stages.
    /// </summary>
    private async Task SeedTalentAsync(SeedPeople people, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        var faker = new Faker("es") { Random = new Randomizer(20261102) };
        var working = people.ByKey.Where(p => p.Value.HireDate <= _today && p.Value.Status is EmployeeStatus.Active or EmployeeStatus.OnLeave).ToList();

        // 1. Courses and assignments.
        Course C(string code, string en, string es, int minutes, bool mandatory = false) => new()
        {
            Code = code, TitleEn = en, TitleEs = es, DurationMinutes = minutes, IsMandatoryDefault = mandatory,
            DescriptionEn = $"{en}: online course (demo content).", DescriptionEs = $"{es}: curso online (contenido de demostración).",
            ContentUrl = $"https://learning.peoplehub.test/courses/{code.ToLowerInvariant()}",
        };
        var courses = new[]
        {
            C("SEC-AWARE", "Security awareness", "Concienciación en seguridad", 45, true),
            C("CODE-CONDUCT", "Code of conduct", "Código de conducta", 30, true),
            C("HEALTH-SAFETY", "Health and safety at work", "Prevención de riesgos laborales", 60, true),
            C("GDPR-BASICS", "Data protection basics", "Fundamentos de protección de datos", 40),
            C("LEAD-101", "Leading a team", "Liderar un equipo", 240), C("FEEDBACK", "Giving feedback", "Dar feedback", 60),
            C("TIME-MGMT", "Time management", "Gestión del tiempo", 45), C("EXCEL-ADV", "Advanced spreadsheets", "Hojas de cálculo avanzadas", 180),
            C("PRESENT", "Presentation skills", "Hablar en público", 90), C("NEGOTIATE", "Negotiation", "Negociación", 120),
            C("AGILE", "Agile fundamentals", "Fundamentos ágiles", 90), C("CLOUD-101", "Cloud basics", "Introducción a la nube", 120),
            C("SQL-101", "SQL for analysts", "SQL para analistas", 150), C("TS-ADV", "Advanced TypeScript", "TypeScript avanzado", 240),
            C("DOTNET", "Modern .NET", ".NET moderno", 300), C("TESTING", "Automated testing", "Pruebas automatizadas", 180),
            C("A11Y", "Web accessibility", "Accesibilidad web", 120), C("SALES-PIPE", "Managing a sales pipeline", "Gestionar el embudo de ventas", 90),
            C("CRM", "CRM essentials", "CRM esencial", 60), C("BRAND", "Brand guidelines", "Guía de marca", 30),
            C("FIN-101", "Finance for non-finance", "Finanzas para no financieros", 120), C("INTERVIEW", "Interviewing well", "Entrevistar bien", 90),
            C("WELLBEING", "Wellbeing at work", "Bienestar en el trabajo", 45), C("DIVERSITY", "Inclusion at work", "Inclusión en el trabajo", 45),
            C("ENGLISH-B2", "Business English B2", "Inglés de negocios B2", 600),
        };
        db.Courses.AddRange(courses);
        await db.SaveChangesAsync(ct);

        var mandatory = new[] { (courses[0], -120, -20, 0.75), (courses[1], -60, 30, 0.5), (courses[2], -10, 60, 0.1) };
        var optional = courses.Skip(3).ToArray();
        foreach (var (key, e) in working)
        {
            foreach (var (course, assigned, due, done) in mandatory)
            {
                var roll = faker.Random.Double();
                var status = key == "emp.ana" ? (course.Code == "CODE-CONDUCT" ? CourseAssignmentStatus.InProgress : CourseAssignmentStatus.Assigned)
                    : roll < done ? CourseAssignmentStatus.Completed : roll < done + 0.1 ? CourseAssignmentStatus.InProgress : CourseAssignmentStatus.Assigned;
                db.CourseAssignments.Add(new CourseAssignment
                {
                    EmployeeId = e.Id, CourseId = course.Id, AssignedOn = _today.AddDays(assigned), DueDate = _today.AddDays(due), Status = status,
                    CompletedOn = status == CourseAssignmentStatus.Completed ? _today.AddDays(faker.Random.Int(assigned, Math.Min(due, 0))) : null,
                    Score = status == CourseAssignmentStatus.Completed ? faker.Random.Int(70, 100) : null,
                });
            }

            foreach (var course in faker.PickRandom(optional, 3))
            {
                var status = faker.PickRandom<CourseAssignmentStatus>();
                var assigned = -faker.Random.Int(20, 300);
                db.CourseAssignments.Add(new CourseAssignment
                {
                    EmployeeId = e.Id, CourseId = course.Id, AssignedOn = _today.AddDays(assigned), DueDate = faker.Random.Bool() ? _today.AddDays(assigned + 90) : null,
                    Status = status, CompletedOn = status == CourseAssignmentStatus.Completed ? _today.AddDays(assigned + faker.Random.Int(1, 15)) : null,
                    Score = status == CourseAssignmentStatus.Completed ? faker.Random.Int(60, 100) : null,
                });
            }
        }

        await db.SaveChangesAsync(ct);

        // 2. Open mid-year cycle: reviews in every state (Ana has a draft to finish; Marta has reviews to write).
        var cycle = new ReviewCycle
        {
            Name = $"Mid-year review {_today.Year}", Year = _today.Year, StartDate = _today.AddDays(-20), SelfDue = _today.AddDays(10),
            ManagerDue = _today.AddDays(30), Status = ReviewCycleStatus.Open,
        };
        db.ReviewCycles.Add(cycle);
        await db.SaveChangesAsync(ct);
        var managers = await db.Assignments.AsNoTracking().AsOf(_today).Where(a => a.ManagerId != null)
            .ToDictionaryAsync(a => a.EmployeeId, a => a.ManagerId!.Value, ct);
        string[] goalTitles = ["Deliver the quarterly roadmap", "Improve customer satisfaction", "Mentor a new colleague", "Reduce lead time", "Complete a certification"];
        var i = 0;
        foreach (var (key, e) in working.Where(p => managers.ContainsKey(p.Value.Id)))
        {
            var status = key switch
            {
                "emp.ana" => ReviewStatus.NotStarted,
                "gen01" or "gen02" => ReviewStatus.SelfSubmitted,
                _ => (i++ % 10) switch { < 4 => ReviewStatus.NotStarted, < 7 => ReviewStatus.SelfSubmitted, < 9 => ReviewStatus.ManagerSubmitted, _ => ReviewStatus.Shared },
            };
            var selfDone = status != ReviewStatus.NotStarted;
            var managerDone = status is ReviewStatus.ManagerSubmitted or ReviewStatus.Shared;
            var weights = new[] { 50, 30, 20 };
            var review = new Review
            {
                CycleId = cycle.Id, EmployeeId = e.Id, ReviewerId = managers[e.Id], Status = status,
                SelfComments = selfDone ? "Good progress on my main goals; I want to grow in mentoring." : null,
                ManagerComments = managerDone ? "Solid half year. Keep the focus on delivery and share knowledge." : null,
                OverallRating = managerDone ? faker.Random.Int(2, 5) : null,
                SharedAt = status == ReviewStatus.Shared ? DateTime.UtcNow.AddDays(-2) : null,
                Goals = faker.PickRandom(goalTitles, key == "emp.ana" ? 2 : 3).Select((t, n) => new ReviewGoal
                {
                    Title = t, WeightPct = key == "emp.ana" ? 50 : weights[n],
                    SelfRating = selfDone ? faker.Random.Int(2, 5) : null, ManagerRating = managerDone ? faker.Random.Int(2, 5) : null,
                }).ToList(),
            };
            db.Reviews.Add(review);
        }

        await db.SaveChangesAsync(ct);

        // 3. Recruiting: open positions, requisitions and candidates (fake emails on the .test domain).
        var profiles = await db.JobProfiles.ToDictionaryAsync(p => p.Code, ct);
        var orgs = await db.Orgs.ToDictionaryAsync(o => o.Code, ct);
        Position NewOpen(string profile, string org, PositionStatus status = PositionStatus.Open)
        {
            var p = new Position { Code = $"P-9{db.Positions.Local.Count + 100:000}", Title = profiles[profile].Title, JobProfile = profiles[profile], SupervisoryOrg = orgs[org], Status = status };
            db.Positions.Add(p);
            return p;
        }

        var swe = NewOpen("SWE-SR", "ENG-BE");
        var qa = NewOpen("QA", "ENG-FE");
        var ops = NewOpen("OPS-SPEC", "OPS");
        var mkt = NewOpen("MKT-SPEC", "SAL-MKT");
        var sales = NewOpen("SALES-REP", "SAL", PositionStatus.Filled);
        var hrSpec = await db.Positions.FirstAsync(p => p.Status == PositionStatus.Open && p.JobProfile!.Code == "HR-SPEC", ct);
        await db.SaveChangesAsync(ct);

        JobRequisition Req(Position p, string manager, RequisitionStatus status, bool internalPosting, string text) => new()
        {
            PositionId = p.Id, HiringManagerId = people.ByKey[manager].Id, Status = status, IsInternalPosting = internalPosting,
            PostedOn = status is RequisitionStatus.Open or RequisitionStatus.Filled ? _today.AddDays(-14) : null,
            ClosingDate = status == RequisitionStatus.Open ? _today.AddDays(16) : null, Description = text,
        };
        var reqSwe = Req(swe, "mgr.marta", RequisitionStatus.Open, true, "Senior engineer for the payments backend team. .NET, SQL, cloud.");
        var reqQa = Req(qa, "lead.fe", RequisitionStatus.Open, true, "QA engineer to grow our automated test suite.");
        var reqOps = Req(ops, "admin.mgr", RequisitionStatus.Open, false, "Operations specialist for the Sevilla site.");
        var reqMkt = Req(mkt, "lead.mkt", RequisitionStatus.Draft, true, "Marketing specialist for digital campaigns.");
        var reqHr = Req(hrSpec, "hrmgr.carla", RequisitionStatus.Draft, false, "HR specialist (on hold until next quarter).");
        var reqSales = Req(sales, "lead.sales", RequisitionStatus.Filled, false, "Account executive, Madrid.");
        db.Requisitions.AddRange(reqSwe, reqQa, reqOps, reqMkt, reqHr, reqSales);
        await db.SaveChangesAsync(ct);

        async Task Apply(JobRequisition req, ApplicationStage stage, string? internalKey = null)
        {
            Candidate candidate;
            if (internalKey is not null)
            {
                var e = people.ByKey[internalKey];
                candidate = new Candidate { FirstName = e.PreferredName ?? e.LegalFirstName, LastName = e.LegalLastName, Email = e.WorkEmail, Source = CandidateSource.Internal, EmployeeId = e.Id };
            }
            else
            {
                var first = faker.Name.FirstName();
                var last = faker.Name.LastName();
                candidate = new Candidate
                {
                    FirstName = first, LastName = last, Email = $"{Ascii(first)}.{Ascii(last)}{faker.Random.Int(1, 99)}@candidates.{EmailDomain}",
                    Source = faker.PickRandom(CandidateSource.Referral, CandidateSource.Agency, CandidateSource.Web),
                };
            }

            db.Candidates.Add(candidate);
            await db.SaveChangesAsync(ct);
            var app = new JobApplication
            {
                RequisitionId = req.Id, CandidateId = candidate.Id, Stage = stage, AppliedOn = _today.AddDays(-faker.Random.Int(1, 13)),
                Rating = stage >= ApplicationStage.Interview ? faker.Random.Int(2, 5) : null,
            };
            db.Applications.Add(app);
            await db.SaveChangesAsync(ct);
            db.ApplicationEvents.Add(new ApplicationStageEvent { ApplicationId = app.Id, ToStage = ApplicationStage.Applied, ById = candidate.EmployeeId, At = app.AppliedOn.ToDateTime(new TimeOnly(10, 0), DateTimeKind.Utc) });
            if (stage != ApplicationStage.Applied)
            {
                db.ApplicationEvents.Add(new ApplicationStageEvent { ApplicationId = app.Id, FromStage = ApplicationStage.Applied, ToStage = stage, ById = req.HiringManagerId, At = DateTime.UtcNow.AddDays(-1) });
            }
        }

        await Apply(reqSwe, ApplicationStage.Interview, "emp.luis");
        await Apply(reqSwe, ApplicationStage.Applied, "gen20");
        foreach (var s in new[] { ApplicationStage.Applied, ApplicationStage.Screening, ApplicationStage.Interview, ApplicationStage.Offer })
        {
            await Apply(reqSwe, s);
        }

        await Apply(reqQa, ApplicationStage.Screening, "gen31");
        foreach (var s in new[] { ApplicationStage.Applied, ApplicationStage.Interview, ApplicationStage.Rejected })
        {
            await Apply(reqQa, s);
        }

        foreach (var s in new[] { ApplicationStage.Applied, ApplicationStage.Applied, ApplicationStage.Screening, ApplicationStage.Interview, ApplicationStage.Rejected })
        {
            await Apply(reqOps, s);
        }

        foreach (var s in new[] { ApplicationStage.Hired, ApplicationStage.Rejected, ApplicationStage.Rejected, ApplicationStage.Rejected, ApplicationStage.Rejected })
        {
            await Apply(reqSales, s);
        }

        await db.SaveChangesAsync(ct);

        // The marketing requisition waits for the hiring manager's manager (Javier, Sales director).
        var engine = NewSeedEngine();
        var talent = new TalentService(db, engine, new HcmService(db, engine, clock), clock);
        await talent.SubmitRequisitionAsync(reqMkt.Id, reqMkt.HiringManagerId, ct);
    }
}
