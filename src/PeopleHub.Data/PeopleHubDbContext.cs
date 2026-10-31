using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using PeopleHub.Core.Absence;
using PeopleHub.Core.Admin;
using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;
using PeopleHub.Core.Pay;
using PeopleHub.Core.Security;
using PeopleHub.Core.Talent;
using PeopleHub.Core.Time;
using PeopleHub.Core.Workflow;

namespace PeopleHub.Data;

public class PeopleHubDbContext(DbContextOptions<PeopleHubDbContext> options) : DbContext(options)
{
    public DbSet<Location> Locations => Set<Location>();
    public DbSet<CostCenter> CostCenters => Set<CostCenter>();
    public DbSet<SupervisoryOrg> Orgs => Set<SupervisoryOrg>();
    public DbSet<JobProfile> JobProfiles => Set<JobProfile>();
    public DbSet<Position> Positions => Set<Position>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<EmployeeAssignment> Assignments => Set<EmployeeAssignment>();
    public DbSet<Dependent> Dependents => Set<Dependent>();
    public DbSet<AppUser> Users => Set<AppUser>();

    public DbSet<Role> Roles => Set<Role>();
    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<UserRole> UserRoles => Set<UserRole>();

    public DbSet<BpDefinition> BpDefinitions => Set<BpDefinition>();
    public DbSet<BpStepDefinition> BpSteps => Set<BpStepDefinition>();
    public DbSet<BpInstance> BpInstances => Set<BpInstance>();
    public DbSet<BpTask> BpTasks => Set<BpTask>();
    public DbSet<BpDelegation> BpDelegations => Set<BpDelegation>();
    public DbSet<BpEvent> BpEvents => Set<BpEvent>();
    public DbSet<Notification> Notifications => Set<Notification>();

    public DbSet<HolidayCalendar> HolidayCalendars => Set<HolidayCalendar>();
    public DbSet<Holiday> Holidays => Set<Holiday>();
    public DbSet<AbsenceType> AbsenceTypes => Set<AbsenceType>();
    public DbSet<LoaType> LoaTypes => Set<LoaType>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<AccessLog> AccessLogs => Set<AccessLog>();

    public DbSet<TimeEntry> TimeEntries => Set<TimeEntry>();
    public DbSet<Timesheet> Timesheets => Set<Timesheet>();
    public DbSet<TimePeriodReopen> TimePeriodReopens => Set<TimePeriodReopen>();
    public DbSet<AbsenceRequest> AbsenceRequests => Set<AbsenceRequest>();
    public DbSet<AbsenceLedgerEntry> AbsenceLedger => Set<AbsenceLedgerEntry>();
    public DbSet<LeaveOfAbsence> Loas => Set<LeaveOfAbsence>();
    public DbSet<Attachment> Attachments => Set<Attachment>();

    public DbSet<Compensation> Compensations => Set<Compensation>();
    public DbSet<BonusPlan> BonusPlans => Set<BonusPlan>();
    public DbSet<BonusAward> BonusAwards => Set<BonusAward>();
    public DbSet<RewardItem> RewardItems => Set<RewardItem>();
    public DbSet<Payslip> Payslips => Set<Payslip>();
    public DbSet<BankAccount> BankAccounts => Set<BankAccount>();

    public DbSet<Course> Courses => Set<Course>();
    public DbSet<CourseAssignment> CourseAssignments => Set<CourseAssignment>();
    public DbSet<ReviewCycle> ReviewCycles => Set<ReviewCycle>();
    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<ReviewGoal> ReviewGoals => Set<ReviewGoal>();
    public DbSet<JobRequisition> Requisitions => Set<JobRequisition>();
    public DbSet<Candidate> Candidates => Set<Candidate>();
    public DbSet<JobApplication> Applications => Set<JobApplication>();
    public DbSet<ApplicationStageEvent> ApplicationEvents => Set<ApplicationStageEvent>();

    protected override void ConfigureConventions(ModelConfigurationBuilder builder)
    {
        builder.Properties<string>().HaveMaxLength(200);
        builder.Properties<decimal>().HavePrecision(18, 2);
        builder.Properties<Enum>().HaveConversion<string>().HaveMaxLength(40);
        builder.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
        builder.Properties<DateTime?>().HaveConversion<NullableUtcDateTimeConverter>();
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        foreach (var type in b.Model.GetEntityTypes().Where(t => typeof(BaseEntity).IsAssignableFrom(t.ClrType)))
        {
            b.Entity(type.ClrType).Property(nameof(BaseEntity.RowVersion)).IsRowVersion();
        }

        b.Entity<Location>().HasIndex(x => x.Code).IsUnique();
        b.Entity<CostCenter>().HasIndex(x => x.Code).IsUnique();
        b.Entity<SupervisoryOrg>().HasIndex(x => x.Code).IsUnique();
        b.Entity<JobProfile>().HasIndex(x => x.Code).IsUnique();
        b.Entity<Position>().HasIndex(x => x.Code).IsUnique();

        b.Entity<Employee>(e =>
        {
            e.HasIndex(x => x.EmployeeNumber).IsUnique();
            e.HasIndex(x => x.WorkEmail).IsUnique();
            e.Ignore(x => x.DisplayName);
            e.HasMany(x => x.Dependents).WithOne().HasForeignKey(x => x.EmployeeId);
        });

        b.Entity<EmployeeAssignment>(e =>
        {
            e.HasOne(x => x.Employee).WithMany(x => x.Assignments).HasForeignKey(x => x.EmployeeId);
            e.HasOne(x => x.Manager).WithMany().HasForeignKey(x => x.ManagerId);
            e.Property(x => x.Fte).HasPrecision(5, 2);
            e.HasIndex(x => new { x.EmployeeId, x.EffectiveFrom }).IsUnique();
            e.HasIndex(x => new { x.ManagerId, x.EffectiveFrom });
            e.HasIndex(x => new { x.SupervisoryOrgId, x.EffectiveFrom });
        });

        b.Entity<AppUser>(e =>
        {
            e.HasIndex(x => x.Username).IsUnique();
            e.HasIndex(x => x.EmployeeId).IsUnique();
            e.Property(x => x.PreferredLocale).HasMaxLength(5);
            e.Property(x => x.PreferredTheme).HasMaxLength(10);
        });

        b.Entity<Role>().HasIndex(x => x.Key).IsUnique();
        b.Entity<Permission>().HasIndex(x => x.Key).IsUnique();
        b.Entity<RolePermission>().HasIndex(x => new { x.RoleId, x.PermissionId }).IsUnique();
        b.Entity<UserRole>().HasIndex(x => new { x.EmployeeId, x.RoleId, x.EffectiveFrom });

        b.Entity<BpDefinition>(e =>
        {
            e.HasIndex(x => x.Key).IsUnique();
            e.HasMany(x => x.Steps).WithOne().HasForeignKey(x => x.DefinitionId);
        });
        b.Entity<BpStepDefinition>().HasIndex(x => new { x.DefinitionId, x.Order }).IsUnique();
        b.Entity<BpInstance>(e =>
        {
            e.Property(x => x.PayloadJson).HasColumnType("nvarchar(max)");
            e.HasMany(x => x.Tasks).WithOne(x => x.Instance).HasForeignKey(x => x.InstanceId);
            e.HasMany(x => x.Events).WithOne().HasForeignKey(x => x.InstanceId);
            e.HasIndex(x => x.SubjectEmployeeId);
            e.HasIndex(x => new { x.InitiatedBy, x.Status });
        });
        b.Entity<BpTask>(e =>
        {
            e.Property(x => x.Comment).HasMaxLength(2000);
            e.HasIndex(x => new { x.AssignedToEmployeeId, x.Status });
            e.HasIndex(x => new { x.AssignedRoleKey, x.Status });
        });
        b.Entity<BpEvent>().Property(x => x.DataJson).HasColumnType("nvarchar(max)");
        b.Entity<BpDelegation>().HasIndex(x => new { x.DelegatorId, x.IsActive });
        b.Entity<Notification>(e =>
        {
            e.Property(x => x.ParamsJson).HasMaxLength(2000);
            e.HasIndex(x => new { x.RecipientId, x.ReadAt });
        });

        b.Entity<HolidayCalendar>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique();
            e.HasMany(x => x.Holidays).WithOne().HasForeignKey(x => x.CalendarId);
        });
        b.Entity<Holiday>().HasIndex(x => new { x.CalendarId, x.Date }).IsUnique();
        b.Entity<AbsenceType>().HasIndex(x => x.Code).IsUnique();
        b.Entity<LoaType>().HasIndex(x => x.Code).IsUnique();

        b.Entity<AuditLog>(e =>
        {
            e.Property(x => x.ChangesJson).HasColumnType("nvarchar(max)");
            e.HasIndex(x => new { x.Entity, x.EntityId });
            e.HasIndex(x => x.At);
        });
        b.Entity<AccessLog>().HasIndex(x => new { x.TargetEmployeeId, x.At });

        b.Entity<TimeEntry>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.HasOne<Timesheet>().WithMany().HasForeignKey(x => x.TimesheetId);
            e.Property(x => x.Note).HasMaxLength(500);
            e.Property(x => x.ManualReason).HasMaxLength(500);
            e.HasIndex(x => new { x.EmployeeId, x.WorkDate });

            // At most one open entry per employee.
            e.HasIndex(x => x.EmployeeId).IsUnique().HasFilter("[CheckOutAt] IS NULL").HasDatabaseName("IX_TimeEntries_OneOpen");
        });
        b.Entity<Timesheet>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.HasIndex(x => new { x.EmployeeId, x.WeekStart }).IsUnique();
        });
        b.Entity<TimePeriodReopen>(e =>
        {
            e.Property(x => x.Reason).HasMaxLength(500);
            e.HasIndex(x => new { x.Year, x.Month });
        });
        b.Entity<AbsenceRequest>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.Property(x => x.Days).HasPrecision(6, 1);
            e.Property(x => x.Comment).HasMaxLength(1000);
            e.HasIndex(x => new { x.EmployeeId, x.StartDate });
        });
        b.Entity<AbsenceLedgerEntry>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.HasOne<AbsenceType>().WithMany().HasForeignKey(x => x.AbsenceTypeId);
            e.HasOne<AbsenceRequest>().WithMany().HasForeignKey(x => x.AbsenceRequestId);
            e.Property(x => x.Amount).HasPrecision(6, 1);
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => new { x.EmployeeId, x.Year, x.AbsenceTypeId });
        });
        b.Entity<LeaveOfAbsence>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.Property(x => x.Reason).HasMaxLength(1000);
            e.HasIndex(x => new { x.EmployeeId, x.Status });
        });
        b.Entity<Attachment>(e =>
        {
            e.Property(x => x.Content).HasColumnType("varbinary(max)");
            e.HasIndex(x => new { x.OwnerType, x.OwnerId });
        });

        b.Entity<Compensation>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.Property(x => x.Currency).HasMaxLength(3);
            e.HasIndex(x => new { x.EmployeeId, x.EffectiveFrom }).IsUnique();
        });
        b.Entity<BonusPlan>().HasIndex(x => x.Code).IsUnique();
        b.Entity<BonusAward>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.HasIndex(x => new { x.EmployeeId, x.Year });
        });
        b.Entity<RewardItem>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.Property(x => x.Currency).HasMaxLength(3);
            e.HasIndex(x => new { x.EmployeeId, x.Year });
        });
        b.Entity<Payslip>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.Property(x => x.Currency).HasMaxLength(3);
            e.HasIndex(x => new { x.EmployeeId, x.PeriodYear, x.PeriodMonth }).IsUnique();
        });
        b.Entity<BankAccount>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.Property(x => x.Iban).HasMaxLength(42);
            e.HasIndex(x => new { x.EmployeeId, x.Status });
        });

        b.Entity<Course>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.DescriptionEn).HasMaxLength(1000);
            e.Property(x => x.DescriptionEs).HasMaxLength(1000);
        });
        b.Entity<CourseAssignment>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.HasIndex(x => new { x.EmployeeId, x.Status });
            e.HasIndex(x => x.CourseId);
        });
        b.Entity<Review>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.ReviewerId);
            e.Property(x => x.SelfComments).HasMaxLength(4000);
            e.Property(x => x.ManagerComments).HasMaxLength(4000);
            e.HasMany(x => x.Goals).WithOne().HasForeignKey(x => x.ReviewId);
            e.HasIndex(x => new { x.CycleId, x.EmployeeId }).IsUnique();
            e.HasIndex(x => x.ReviewerId);
        });
        b.Entity<ReviewGoal>().Property(x => x.Description).HasMaxLength(1000);
        b.Entity<JobRequisition>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.HiringManagerId);
            e.Property(x => x.Description).HasMaxLength(4000);
            e.HasIndex(x => new { x.Status, x.IsInternalPosting });
            e.HasIndex(x => x.HiringManagerId);
        });
        b.Entity<Candidate>(e =>
        {
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId);
            e.HasIndex(x => x.Email);

            // One internal candidate per employee.
            e.HasIndex(x => x.EmployeeId).IsUnique().HasFilter("[EmployeeId] IS NOT NULL");
        });
        b.Entity<JobApplication>(e =>
        {
            e.Property(x => x.Notes).HasMaxLength(2000);
            e.HasIndex(x => new { x.RequisitionId, x.CandidateId }).IsUnique();
        });
        b.Entity<ApplicationStageEvent>(e =>
        {
            e.HasOne<JobApplication>().WithMany().HasForeignKey(x => x.ApplicationId);
            e.Property(x => x.Note).HasMaxLength(1000);
        });

        // HR data is never hard-deleted; avoid SQL Server multiple-cascade-path errors too.
        foreach (var fk in b.Model.GetEntityTypes().SelectMany(t => t.GetForeignKeys()))
        {
            fk.DeleteBehavior = DeleteBehavior.Restrict;
        }
    }

    private sealed class UtcDateTimeConverter() : ValueConverter<DateTime, DateTime>(
        v => v.ToUniversalTime(),
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    private sealed class NullableUtcDateTimeConverter() : ValueConverter<DateTime?, DateTime?>(
        v => v.HasValue ? v.Value.ToUniversalTime() : v,
        v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : v);
}
