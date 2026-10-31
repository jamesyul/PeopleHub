namespace PeopleHub.Core.Security;

/// <summary>Role keys. Employee is implicit for active employees; Manager is derived from direct reports.</summary>
public static class Roles
{
    public const string Employee = "Employee";
    public const string Manager = "Manager";
    public const string Hr = "Hr";
    public const string AdminHris = "AdminHris";
}

/// <summary>The single list of permission keys (module.action). UI menus and API policies use these.</summary>
public static class Permissions
{
    public const string ProfileSelf = "profile.self";
    public const string DirectoryView = "directory.view";
    public const string OrgView = "org.view";
    public const string EmployeeView = "employee.view";
    public const string EmployeeViewPrivate = "employee.view_private";
    public const string HcmHire = "hcm.hire";
    public const string HcmChangeJob = "hcm.change_job";
    public const string HcmTerminate = "hcm.terminate";
    public const string HcmApprove = "hcm.approve";
    public const string InboxUse = "inbox.use";
    public const string ProcessMonitor = "process.monitor";
    public const string SecurityManage = "security.manage";
    public const string ConfigView = "config.view";
    public const string ConfigManage = "config.manage";
    public const string AuditView = "audit.view";
    public const string UsersManage = "users.manage";
    public const string TimeSelf = "time.self";
    public const string TimeViewTeam = "time.view_team";
    public const string TimeReopen = "time.reopen";
    public const string AbsenceSelf = "absence.self";
    public const string AbsenceViewTeam = "absence.view_team";
    public const string AbsenceManage = "absence.manage";
    public const string CompSelf = "comp.self";
    public const string CompView = "comp.view";
    public const string CompChange = "comp.change";
    public const string PaySelf = "pay.self";
    public const string PayView = "pay.view";
    public const string LearningSelf = "learning.self";
    public const string LearningViewTeam = "learning.view_team";
    public const string LearningManage = "learning.manage";
    public const string PerformanceSelf = "performance.self";
    public const string PerformanceTeam = "performance.team";
    public const string PerformanceManage = "performance.manage";
    public const string JobsView = "jobs.view";
    public const string RecruitingUse = "recruiting.use";
    public const string RecruitingManage = "recruiting.manage";
    public const string InsightsPeople = "insights.people";
    public const string InsightsSystem = "insights.system";

    public static readonly (string Key, string Module, string Description)[] All =
    [
        (ProfileSelf, "hcm", "View and edit own profile, contact and dependents"),
        (DirectoryView, "hcm", "Company directory"),
        (OrgView, "hcm", "Org chart"),
        (EmployeeView, "hcm", "Employee job details"),
        (EmployeeViewPrivate, "hcm", "Private data of employees (birth date, phone, dependents)"),
        (HcmHire, "hcm", "Start a hire"),
        (HcmChangeJob, "hcm", "Start a job change"),
        (HcmTerminate, "hcm", "Start a termination"),
        (HcmApprove, "hcm", "Approve HR processes"),
        (InboxUse, "workflow", "Own task inbox and delegations"),
        (ProcessMonitor, "workflow", "Monitor, cancel and reassign processes"),
        (SecurityManage, "admin", "Assign roles, view permission matrix"),
        (ConfigView, "admin", "View absence types, LoA types and calendars"),
        (ConfigManage, "admin", "Edit absence types, LoA types and calendars"),
        (AuditView, "admin", "Audit log"),
        (UsersManage, "admin", "Test accounts: reset password, lock and unlock"),
        (TimeSelf, "time", "Check in and out, own entries and timesheets"),
        (TimeViewTeam, "time", "Team time entries and timesheet status"),
        (TimeReopen, "time", "Reopen a locked month"),
        (AbsenceSelf, "absence", "Request time off and leave, own balances"),
        (AbsenceViewTeam, "absence", "Team absence calendar"),
        (AbsenceManage, "absence", "Balances of others, adjustments, leave of absence queue and justifications"),
        (CompSelf, "comp", "Own salary, bonus and Total Rewards"),
        (CompView, "comp", "Compensation of others (every read is logged)"),
        (CompChange, "comp", "Start a compensation change"),
        (PaySelf, "pay", "Own payslips and bank account"),
        (PayView, "pay", "Payslips and bank account of others (every read is logged)"),
        (LearningSelf, "learning", "My courses, catalog and learning history"),
        (LearningViewTeam, "learning", "Learning status of the team"),
        (LearningManage, "learning", "Course catalog and assignments"),
        (PerformanceSelf, "performance", "My reviews and goals"),
        (PerformanceTeam, "performance", "Reviews I write as manager; HR views reviews in scope"),
        (PerformanceManage, "performance", "Review cycles"),
        (JobsView, "recruiting", "Internal job postings and applying"),
        (RecruitingUse, "recruiting", "My requisitions and their candidates"),
        (RecruitingManage, "recruiting", "All requisitions and candidates in scope, hiring"),
        (InsightsPeople, "insights", "People dashboards for the team or org"),
        (InsightsSystem, "insights", "System usage dashboard (no personal data)"),
    ];
}

/// <summary>Default permission bundles per role (permission matrix, PLAN section 3.2, F1 rows).</summary>
public static class RoleDefaults
{
    public static readonly Dictionary<string, (string Permission, ScopeKind Scope)[]> Bundles = new()
    {
        [Roles.Employee] =
        [
            (Permissions.ProfileSelf, ScopeKind.Self),
            (Permissions.DirectoryView, ScopeKind.All),
            (Permissions.OrgView, ScopeKind.All),
            (Permissions.EmployeeView, ScopeKind.Self),
            (Permissions.EmployeeViewPrivate, ScopeKind.Self),
            (Permissions.InboxUse, ScopeKind.Self),
            (Permissions.TimeSelf, ScopeKind.Self),
            (Permissions.AbsenceSelf, ScopeKind.Self),
            (Permissions.CompSelf, ScopeKind.Self),
            (Permissions.PaySelf, ScopeKind.Self),
            (Permissions.LearningSelf, ScopeKind.Self),
            (Permissions.PerformanceSelf, ScopeKind.Self),
            (Permissions.JobsView, ScopeKind.All),
        ],
        [Roles.Manager] =
        [
            (Permissions.EmployeeView, ScopeKind.Team),
            (Permissions.HcmChangeJob, ScopeKind.Team),
            (Permissions.TimeViewTeam, ScopeKind.Team),
            (Permissions.AbsenceViewTeam, ScopeKind.Team),
            (Permissions.LearningViewTeam, ScopeKind.Team),
            (Permissions.PerformanceTeam, ScopeKind.Team),
            (Permissions.RecruitingUse, ScopeKind.Team),
            (Permissions.InsightsPeople, ScopeKind.Team),
        ],
        [Roles.Hr] =
        [
            (Permissions.EmployeeView, ScopeKind.Org),
            (Permissions.EmployeeViewPrivate, ScopeKind.Org),
            (Permissions.HcmHire, ScopeKind.Org),
            (Permissions.HcmChangeJob, ScopeKind.Org),
            (Permissions.HcmTerminate, ScopeKind.Org),
            (Permissions.HcmApprove, ScopeKind.Org),
            (Permissions.ProcessMonitor, ScopeKind.Org),
            (Permissions.ConfigView, ScopeKind.All),
            (Permissions.AuditView, ScopeKind.Org),
            (Permissions.TimeViewTeam, ScopeKind.Org),
            (Permissions.TimeReopen, ScopeKind.All),
            (Permissions.AbsenceViewTeam, ScopeKind.Org),
            (Permissions.AbsenceManage, ScopeKind.Org),
            (Permissions.CompView, ScopeKind.Org),
            (Permissions.CompChange, ScopeKind.Org),
            (Permissions.PayView, ScopeKind.Org),
            (Permissions.LearningViewTeam, ScopeKind.Org),
            (Permissions.LearningManage, ScopeKind.Org),
            (Permissions.PerformanceTeam, ScopeKind.Org),
            (Permissions.PerformanceManage, ScopeKind.All),
            (Permissions.RecruitingUse, ScopeKind.Org),
            (Permissions.RecruitingManage, ScopeKind.Org),
            (Permissions.InsightsPeople, ScopeKind.Org),
        ],
        [Roles.AdminHris] =
        [
            (Permissions.ProcessMonitor, ScopeKind.All),
            (Permissions.SecurityManage, ScopeKind.All),
            (Permissions.ConfigView, ScopeKind.All),
            (Permissions.ConfigManage, ScopeKind.All),
            (Permissions.AuditView, ScopeKind.All),
            (Permissions.UsersManage, ScopeKind.All),
            (Permissions.InsightsSystem, ScopeKind.All),
        ],
    };

    public static readonly (string Key, string En, string Es)[] RoleNames =
    [
        (Roles.Employee, "Employee", "Empleado"),
        (Roles.Manager, "Manager", "Responsable"),
        (Roles.Hr, "HR", "RR. HH."),
        (Roles.AdminHris, "HRIS Admin", "Administrador HRIS"),
    ];
}
