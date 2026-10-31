# PeopleHub - Build Plan (MVP, phases F1-F4)

Status: APPROVED by the user on 2026-10-30 (decisions D1-D9 recorded in section 10; D4 changed to Azure SQL only). F1 in progress.
Date: 2026-10-30. Sources: scope file `resumen_workday_mvp (1).txt` (sections 1, 2, 3, 5, 6); second brain checked (`wiki/_index.md`: nothing relevant to this project).

## 0. Ground rules

- Personal learning project. **Fake data only.** Never connected to Workday or the company tenant. No real employee data (GDPR).
- Not a copy of Workday: only publicly known HR-system concepts are used (worker/position/organization model, effective dating, generic business process engine, composable security roles, task inbox). No Workday code, assets, logos, screenshots, trademarks or product wording in the UI (UI wording: "cards", "Inbox", "Time Off", "Team / Organization"; not "worklets" or "Supervisory Organization"; in code `supervisory_org` is kept as a generic HR term).
- App name "PeopleHub" lives in ONE place per tier: `web/src/config/brand.ts` (name, tagline, logo component) and `appsettings.json > Brand:Name` for emails/PDF headers.
- Everything stays in the sandbox. No git init, no repository, no deploy until the user orders it. Azure SQL dev/test databases were created on the user's order on 2026-10-30 (section 1.2); no other Azure resources without a new order.
- Out of scope now: AI agent (future option only, see section 11), payroll calculation (ADP does it in reality), real SSO, real email sending.

## 1. Architecture overview

```
 Browser (React SPA, Vite)          ASP.NET Core 10 Web API              Data
 +-----------------------+  HTTPS   +------------------------------+     +---------------------------+
 | React 19 + TypeScript |  JSON    | Minimal API endpoint groups  |     | EF Core 10                |
 | Router, TanStack Query|--------->| per module (/api/v1/...)     |---->|  Azure SQL free offer     |
 | i18next, Tailwind+    |  Bearer  | AuthN: self-issued JWT       |     |  (peoplehub-dev, -test),  |
 | Radix UI, Recharts    |  JWT     | AuthZ: permission+scope      |     |  Entra ID auth            |
 +-----------------------+          | Business Process engine      |     +---------------------------+
        ^                           | OpenAPI doc /openapi/v1.json |     +---------------------------+
        | generated TS types        | IFileStore -> local / Blob   |---->| Files: local folder (dev) |
        +---------------------------+------------------------------+     | Azurite / Azure Blob      |
                                                                          +---------------------------+
```

### 1.1 Decisions (stack is fixed by the user; these are the refinements)

Versions: use the current stable major at scaffold time and pin it (verify with `npm view <pkg> version` and `dotnet package search`); do not trust the numbers in this file.

| Area | Choice | Why (short) |
|---|---|---|
| Frontend build | Vite + React 19 + TypeScript strict | Decided. `noUncheckedIndexedAccess` on. |
| Router | React Router (library/data mode, `createBrowserRouter`) | Most common, lazy routes per module, simple route guards via loaders. |
| Server state | TanStack Query | Caching, invalidation after approvals, optimistic inbox updates. No Redux. UI state = React state + a small context (auth, theme, locale, active role). |
| API client | `openapi-typescript` (types) + `openapi-fetch` (runtime) generated from the API's OpenAPI JSON | Contract-first: the backend could be swapped as long as it serves the same OpenAPI. No hand-written fetch types. |
| Forms | react-hook-form + zod | Typed validation, error messages next to the field (i18n keys). |
| UI components | Tailwind CSS v4 + Radix UI primitives, shadcn/ui-style copied components in `web/src/components/ui` | Accessible primitives (dialog, menu, tabs, popover, combobox) without a heavy design system; tokens via CSS variables (`@theme inline`), dark mode via `data-theme`. Load skill `tailwind-theme-builder` at scaffold. Alternative: plain CSS modules + tokens (more code, same result). |
| i18n | i18next + react-i18next, namespaces per module, lazy-loaded JSON; `Intl` for dates/numbers/currency | Standard; typed keys; missing-key check script. |
| Charts | Recharts (Insights, F4) | Simple, React-native, enough for bars/lines/donut. Skill `dataviz` for palette/accessibility. |
| Calendar views | Own light month/week grid component + `date-fns` (with `@date-fns/tz`) | Team calendar is a simple grid; a full calendar lib is overkill. |
| PDF viewing | Native browser viewer: fetch blob -> `<iframe>`/`<object>` + download link. No library. Fallback `react-pdf` only if mobile viewing fails. | Zero dependency; payslips are small. |
| Icons / fonts | `lucide-react`; self-hosted variable font via `@fontsource-variable` (a humanist sans for UI, e.g. Plus Jakarta Sans) | Small, offline-friendly. |
| Tests (web) | Vitest + Testing Library; Playwright e2e smoke; `axe-core` checks | |
| API style | .NET 10 Minimal APIs, one `MapGroup` per module, DTO records, built-in `Microsoft.AspNetCore.OpenApi` for the doc, Scalar UI for browsing in dev | Fewer layers than controllers; OpenAPI built in. |
| Validation | FluentValidation via an endpoint filter; errors as RFC 9457 `ProblemDetails` with a stable `code` (UI translates the code) | Backend never returns user-facing text. |
| ORM | EF Core 10, code-first migrations, no repository layer (DbContext is the unit of work), manual projections (`Select`) instead of AutoMapper | Least abstraction. |
| Time | Inject `TimeProvider` everywhere (needed to test "lock on day 8") | |
| Tests (api) | xUnit + `WebApplicationFactory` against the `peoplehub-test` Azure SQL database (reset per run); pure logic tests without a database | Business-process and authorization matrix tests on the real engine. |
| Seed data | Bogus (deterministic seed) + hand-written core records | Reproducible fake data. |
| Payslip PDFs | QuestPDF (Community licence: free for individual/small use; confirm terms at scaffold) generated by the seeder | No real documents needed. |
| Logging | Serilog console + file in dev; Application Insights only when deployed | |

### 1.2 Database: Azure SQL only (user decision 2026-10-30)

Preflight done 2026-10-30: outbound TCP 1433 to Azure SQL works from the user's network; the subscription policy allows only switzerlandnorth, italynorth, austriaeast, spaincentral, swedencentral; `spaincentral` rejected the free-offer database (`ProvisioningDisabled`), `swedencentral` accepted it.

Resources (Azure for Students subscription):
- Resource group `rg-peoplehub-dev` (spaincentral; metadata only).
- Logical server `peoplehub-sql-se-x5dtip.database.windows.net` (swedencentral), **Microsoft Entra-only authentication** (admin = the user's account; no SQL logins, no passwords).
- Databases `peoplehub-dev` (app) and `peoplehub-test` (integration tests): General Purpose serverless, free offer (`useFreeLimit=true`, exhaustion behaviour `AutoPause`; never switch to BillOverUsage, it cannot be undone).
- Firewall rule `AllowClientIp-YYYYMMDD` per client IP; `tools/allow-my-ip.ps1` adds the current public IP when the network changes.

Rules:
- Connection string has no secret: `Server=tcp:peoplehub-sql-se-x5dtip.database.windows.net,1433;Database=peoplehub-dev;Authentication=Active Directory Default;Encrypt=True;Connect Timeout=60` (uses the developer's `az login`). Lives in `appsettings.Development.json`.
- One EF provider (SQL Server), one migrations set in `PeopleHub.Data/Migrations`. `rowversion` allowed for concurrency; `datetime2`, `date`, `decimal(18,2)`.
- Free offer: 100,000 vCore-seconds per database per month; the database auto-pauses after 15 min without connections (fixed). First request after a pause takes several seconds; `Connect Timeout=60` and EF `EnableRetryOnFailure` cover it. Stop the API and close SQL tools when done so it can pause.
- Applying migrations to `peoplehub-dev` and `peoplehub-test` is allowed (sandbox databases, fake data).

### 1.3 Files

`IFileStore` (Save, Open, Delete) with two implementations: `LocalFileStore` (folder `dev/files`, default) and `BlobFileStore` (Azure.Storage.Blobs; works against **Azurite** locally and Azure Blob later). Azurite installed via npm (`npm i -g azurite`, runs without Docker) only when F2 attachments are done, to test `BlobFileStore`. DB stores `file_key`, name, content type, size, never the bytes. Uploads: size limit (5 MB), allow-list (PDF, PNG, JPG), content-type sniff, random key, download only through an authorized API endpoint (never public URLs).

### 1.4 Authentication (MVP) and the Entra ID path

- `app_user` table: username, password hash (ASP.NET `PasswordHasher<T>`), `employee_id`, active flag, preferences. Login `POST /api/v1/auth/login` -> short-lived JWT (60 min, HS256, signing key from user-secrets) + refresh by simply logging in again (no refresh token in MVP). Token kept in memory + `sessionStorage` (acceptable for fake data; documented).
- The JWT carries only `sub` (app_user id) and `employee_id`. **Roles and scopes are NOT put in the token**: they are loaded per request from the DB (cached ~30 s) so role changes by Admin take effect fast.
- A single `ICurrentUser` service exposes employee id, permissions and scopes. Nothing else reads the token. To move to Entra ID later: switch the bearer scheme to Microsoft Entra (`AddMicrosoftIdentityWebApi`), map the `oid`/`preferred_username` claim to `app_user.external_id`, keep `ICurrentUser` and the whole authorization layer unchanged; the login page becomes an MSAL redirect.
- Test users are shown on the login page only when `Environment=Development` ("Sign in as..." quick-pick). Shared dev password stored only in seed code and README.
- Basic hardening even for fake data: rate limit on login, lockout after 5 failures, CORS limited to the Vite origin, security headers, no secrets in the repo.

### 1.5 Secrets and config

`dotnet user-secrets` locally: JWT key, Blob connection string (the SQL connection string has no secret, see 1.2). `appsettings.Development.json` holds non-secret defaults. Key Vault + App Insights only on deploy (section 11). Frontend `.env` holds only the API base URL (proxy in dev, so usually empty).

### 1.6 Repository / folder structure (monorepo)

Root: `C:\Users\YulCardenasCaso\Sandbox\Workday\` (outside OneDrive). Name of the product folder inside can stay `Workday` for the sandbox; the repo name later is the user's choice.

```
Workday/
  PLAN.md
  README.md                    how to run, test users, dev password, commands
  global.json                  pins .NET SDK 10.0.x
  PeopleHub.slnx
  .editorconfig  .gitignore
  tools/
    allow-my-ip.ps1            adds the current public IP to the Azure SQL firewall
    gen-api-client.ps1         dumps openapi json -> web/src/api/schema.d.ts
    check-i18n.mjs             compares en/es keys, fails on missing
  src/
    PeopleHub.Core/            domain + business logic, no web/EF-provider dependency
      Common/                  BaseEntity, EffectiveDated, IAuditable, ICurrentUser, Result types
      Hcm/                     Employee, Assignment, Position, JobProfile, Org, CostCenter, Location, Dependent
      Security/                Role, Permission, UserRole, ScopeService
      Workflow/                BP engine (definitions, instances, tasks, delegation, handler contract)
      Time/  Absence/  Compensation/  Payroll/  Learning/  Performance/  Recruiting/  Insights/   (added per phase)
    PeopleHub.Data/            DbContext, entity configurations, Migrations/, seeder, interceptors (audit, version)
    PeopleHub.Api/             Program.cs, endpoint groups per module, auth, OpenAPI, ProblemDetails, IFileStore impls
  tests/
    PeopleHub.Tests/           xUnit: engine, authorization matrix, effective dating, time rules
  web/
    package.json  vite.config.ts  tsconfig*.json
    src/
      config/brand.ts          app name + logo (single place)
      app/                     router, providers, layouts (AppShell, AuthLayout), error boundary
      api/                     generated schema.d.ts + client.ts + query hooks per module
      components/ui/           button, input, dialog, table, tabs, badge, toast, ...
      components/              shared composites (PersonChip, EmptyState, DateField, PageHeader, DataTable)
      features/
        auth/ home/ inbox/ search/ employees/ org/ admin/
        time/ absence/ compensation/ payroll/ learning/ performance/ recruiting/ insights/   (per phase)
      lib/                     auth, permissions (can()), format (Intl), theme, i18n setup
      locales/{en,es}/*.json   one file per feature namespace
      styles/tokens.css        design tokens, light/dark
    e2e/                       Playwright specs
  dev/                         local files (git-ignored)
```

Dev run: `dotnet run --project src/PeopleHub.Api` (API on https://localhost:7xxx) and `npm run dev` in `web/` (Vite proxies `/api`). Build: `dotnet build` and `npm run build` (output `web/dist`).

## 2. Data model

Conventions:
- Every table: `id` (int identity), `created_at`, `created_by`, `updated_at`, `updated_by`, `version` (int concurrency token). Omitted below.
- **Effective-dated** tables (marked `[ED]`) carry `effective_from` (date, required), `effective_to` (date, nullable = open-ended), `reason_code`, `bp_instance_id` (nullable: the process that created the row). Rows are **never updated in place and never deleted**: a change closes the current row (`effective_to = new.effective_from - 1 day`) and inserts a new one. Future-dated rows are allowed; "current as of D" = `effective_from <= D and (effective_to is null or effective_to >= D)`. Invariant (tested): no overlapping rows per key. A generic `EffectiveDatedService<T>.Apply(key, newValues, effectiveFrom)` does the close-and-insert; a query helper `.AsOf(date)` is the only way screens read these tables. Corrections (fixing a mistake) = a new row with `reason_code=Correction` plus the audit trail; history screens show both.
- **Audit:** `audit_log` is written by a `SaveChanges` interceptor for every insert/update on non-log tables (who, when, entity, id, changed columns old/new JSON). Reading sensitive data (payslip, salary, bank account) also writes an `access_log` row (employee, target employee, resource, at). Business decisions are additionally in `bp_event` (section 4).
- Lookups that Admin edits and users see in two languages carry `name_en`, `name_es`. Master data (job titles, org names) is single-language content.
- Delete policy: soft status (`is_active`, `status`) for master data; no hard deletes of HR data.

### F1 - Core

Organization and people
- `location`: code, name, country, city, time_zone (IANA), holiday_calendar_id.
- `cost_center`: code, name, is_active.
- `supervisory_org` (team/organization tree): code, name, parent_org_id, is_active. Hierarchy = parent pointers (recursive CTE / in-memory tree for 50 rows).
- `job_profile`: code, title, job_family, management_level (IC/Manager/Director), is_manager_role, is_active.
- `position`: code, title, job_profile_id, supervisory_org_id, headcount (default 1), status (Open/Filled/Closed). Position-management lite; not effective-dated in MVP.
- `employee`: employee_number, legal_first_name, legal_last_name, preferred_name, work_email, personal_phone, birth_date, hire_date, termination_date (nullable), status (Active/OnLeave/Terminated), photo_file_key (nullable). Identity data that rarely changes; no salary or org here.
- `employee_assignment` **[ED]**: employee_id, position_id, supervisory_org_id, **manager_id (-> employee)**, cost_center_id, location_id, worker_type (Employee/Contractor/Intern), fte (decimal), job_profile_id (copied from position at the time, so history is stable). This is the Workday-style "job" slice. The txt asks for `manager_id` on employee; here it lives on the effective-dated assignment (the API still exposes `employee.managerId` for the current date) so manager changes have history. See open decision D2.
- `dependent`: employee_id, first_name, last_name, relationship (Spouse/Child/Other), birth_date, is_beneficiary. Edited by the employee; every edit audited.
- `app_user`: employee_id (unique), username (unique), password_hash, external_id (null; Entra later), is_active, failed_count, locked_until, preferred_locale (en/es), preferred_theme (system/light/dark).

Security
- `role`: key (Employee, Manager, Hr, AdminHris), name_en, name_es.
- `permission`: key (e.g. `time.approve`), module, description.
- `role_permission`: role_id, permission_id, **scope_kind** (Self / Team / Org / All) - how far the permission reaches for that role. Seeded; Admin HRIS can view it (editing = F1 stretch, see D6).
- `user_role` **[ED]**: employee_id, role_id, scope_org_id (nullable), include_sub_orgs (bool). Rules: Employee role is implicit and automatic for every active employee (row seeded/created at hire); Manager is **derived** (anyone who is `manager_id` of at least one active assignment holds Manager automatically, with Team scope = their reports, direct and indirect) but can also be granted explicitly; Hr and AdminHris are explicit rows, Hr scoped to an org subtree or `scope_org_id = null` meaning global. Multiple rows per person are allowed (the combination is the union).

Business process engine (section 4)
- `bp_definition`: key (e.g. `time_off.request`), module, name_en, name_es, is_active, version.
- `bp_step_definition`: definition_id, order, key, name_en, name_es, kind (Approval/Todo), assignee_rule (InitiatorManager / ManagerOfManager / RoleInScope(Hr) / SpecificRole(AdminHris) / Employee(id)), allow_delegation, due_in_days (nullable), skip_if_same_person (bool).
- `bp_instance`: definition_id, subject_type, subject_id, subject_employee_id (whose data), initiated_by, effective_date, status (InProgress/Completed/Denied/Cancelled), outcome_json, started_at, completed_at, current_step_order.
- `bp_task`: instance_id, step_definition_id, assigned_to_employee_id (nullable), assigned_role_key + scope_org_id (for role pools), status (Pending/Approved/Denied/SentBack/Cancelled/Skipped), acted_by, acted_at, comment, due_at, delegated_from_employee_id, is_archived.
- `bp_delegation`: delegator_id, delegate_id, from_date, to_date, definition_key (nullable = all), is_active.
- `bp_event`: instance_id, at, actor_id, type (Started/StepAssigned/Approved/Denied/SentBack/Delegated/Cancelled/Completed/Reassigned), data_json. Append-only timeline shown in the UI.
- `notification`: recipient_id, type, title_key, params_json, link, created_at, read_at. (Inbox "Notifications" tab; no email in MVP.)

Admin config used by F2 but configured in F1
- `holiday_calendar`: code, name, country.
- `holiday`: calendar_id, date, name_en, name_es, is_half_day.
- `absence_type`: code, name_en, name_es, unit (Days/Hours), annual_entitlement (decimal), allow_negative (bool), requires_approval (bool), requires_attachment (bool), counts_working_days_only (bool), color_token, is_active.
- `loa_type` (F1 config, used F2): code, name_en, name_es, requires_attachment, is_active.

Cross-cutting
- `audit_log` (entity, entity_id, action, changes_json, actor_id, at) and `access_log` (actor_id, target_employee_id, resource, at). The generic `attachment` table is created in F2.

### F2 - Time + Absences
- `time_entry`: employee_id, work_date (date, in the location's time zone), check_in_at (UTC), check_out_at (UTC, null while open), source (Web/Mobile/Manual), break_minutes, note, manual_reason (required when Manual or edited), timesheet_id (nullable), status (Open/Submitted/Approved). Rules: at most one open entry per employee; edits keep audit; entries overlapping are rejected.
- `timesheet`: employee_id, week_start (Monday), status (Draft/Submitted/Approved/Rejected), total_minutes, submitted_at, bp_instance_id. Unique (employee_id, week_start). Contents = the week's entries; a snapshot of totals is stored at submission.
- `time_period`: year, month, status (Open/Locked), locked_at, locked_by, reopened_by, reopened_until. A hosted background service locks month M on day 8 of month M+1 (using each employee's location date); HR can reopen a period for corrections (audited).
- `absence_request`: employee_id, absence_type_id, start_date, end_date, start_half (bool), end_half (bool), days (decimal, computed from the calendar: working days minus holidays), comment, status (Draft/Pending/Approved/Denied/Cancelled), bp_instance_id.
- `absence_ledger` (append-only balance ledger): employee_id, absence_type_id, year, entry_type (Accrual/CarryOver/Taken/Pending/Release/Adjustment), amount (signed decimal), absence_request_id (nullable), note. **Balance = SUM(amount)**; pending days are reserved on submit and released on deny/cancel. Seed creates yearly accrual entries.
- `leave_of_absence`: employee_id, loa_type_id, start_date, expected_end_date, actual_return_date, reason, status (Draft/Pending/Approved/Denied/Active/Returned/Cancelled), bp_instance_id; attachments through `attachment` (owner_type=`leave_of_absence`). When approved and started, assignment status flows to OnLeave through an effective-dated change handled by the BP handler.
- `attachment` (see above).

### F3 - Compensation + Payroll view
- `compensation` **[ED]**: employee_id, base_salary (decimal), currency, pay_frequency (Annual/Monthly), grade (text), reason_code. Changes only through BP `compensation.change`.
- `bonus_plan`: code, name, year, target_pct_default.
- `bonus_award`: employee_id, bonus_plan_id, year, target_amount, awarded_amount (nullable), status (Target/Proposed/Approved/Paid), paid_date.
- `reward_item` (Total Rewards): employee_id, year, category (BaseSalary/Bonus/Benefit/Allowance/Equity/Other), name_en, name_es, annual_value, currency, is_employer_cost.
- `payslip`: employee_id, period_year, period_month, gross, net, currency, file_key, issued_at. Fake PDFs generated at seed time; viewable/downloadable only by the owner (and HR with access_log).
- `bank_account` **[ED]**: employee_id, bank_name, account_holder, iban (fake; stored fully but returned masked except last 4 to everyone but the owner and HR), status (Active/PendingApproval/Rejected). New row created `PendingApproval` on request; becomes Active (and closes the previous one) when the BP completes.

### F4 - Learning, Performance, Recruiting, Insights
- `course`: code, title_en, title_es, description_en/es, duration_minutes, is_mandatory_default, content_url (fake link), is_active.
- `course_assignment`: employee_id, course_id, assigned_by, assigned_on, due_date, status (Assigned/InProgress/Completed/Overdue), completed_on, score (nullable), certificate_file_key (nullable). Learning history = completed rows (view, no extra table). Overdue is computed (due_date < today and not completed), not stored.
- `review_cycle`: name, type (MidYear/AnnualFuture), year, start_date, self_due, manager_due, status (Draft/Open/Closed), created_by (HR).
- `review`: cycle_id, employee_id, reviewer_id, status (NotStarted/SelfSubmitted/ManagerSubmitted/Shared), self_comments, manager_comments, overall_rating (1-5, nullable), shared_at, bp_instance_id (manager review sign-off by HR optional).
- `review_goal`: review_id, title, description, weight_pct, self_rating, manager_rating.
- `job_requisition`: position_id, hiring_manager_id, recruiter_id (HR), openings, status (Draft/PendingApproval/Open/OnHold/Filled/Closed), is_internal_posting, posted_on, closing_date, description, bp_instance_id (BP `recruiting.requisition`).
- `candidate`: first_name, last_name, email, phone, source (Internal/Referral/Agency/Web), employee_id (nullable, set for internal applicants), resume attachment.
- `job_application`: requisition_id, candidate_id, stage (Applied/Screening/Interview/Offer/Hired/Rejected), applied_on, rating, notes; history in `application_stage_event` (application_id, from_stage, to_stage, by, at, note).
- Insights: no new tables; aggregate queries over the above (cached 60 s).

### Relationships (summary)
`employee 1-N employee_assignment[ED]`; assignment N-1 `position`, `supervisory_org`, `cost_center`, `location`, `job_profile`, N-1 `employee`(manager); `supervisory_org` self-tree; `position` N-1 `job_profile`, `supervisory_org`; `employee 1-1 app_user`; `employee N-M role` via `user_role[ED]`; `role N-M permission` via `role_permission`; `bp_definition 1-N bp_step_definition`; `bp_definition 1-N bp_instance 1-N bp_task`; `bp_instance 1-N bp_event`; module tables point to `bp_instance` (nullable FK) and `bp_instance.subject_type/subject_id` points back (polymorphic by design - the engine does not know module tables).

## 3. Security model

### 3.1 Concepts
- **Permission**: a string `module.action` (e.g. `time.approve`, `absence.request`, `employee.view_private`). The code defines the constants once.
- **Role**: a named bundle of permissions, each with a **scope kind**: `Self` (own records), `Team` (people who report to me, direct and indirect), `Org` (the organizations in the user's `user_role` scope, with sub-orgs if flagged), `All`.
- **User** = employee with several role rows. Effective access = **union** of permissions; for the same permission the **widest scope wins**. Scopes are evaluated per target employee: `ScopeService.CanAccess(permission, targetEmployeeId)` resolves Self -> same id, Team -> target's manager chain contains me (as of today), Org -> target's current org is inside any of my scope orgs.
- Separation of duties: Admin HRIS configures the system, assigns roles and monitors processes but has **no access to compensation, payroll, bank accounts, performance ratings or LoA reasons** unless the same person also holds Hr. Nobody approves their own request: a step assigned to the initiator is reassigned to the next level (`skip_if_same_person`) and the rule is covered by tests.

### 3.2 Permission matrix (role x feature; value = scope kind; "-" = no access)

| Feature | Employee | Manager | HR | Admin HRIS | Phase |
|---|---|---|---|---|---|
| View own profile, dependents (edit own dependents/contact) | Self | Self | Self | Self | F1 |
| Company directory (name, title, org, email, location) | All | All | All | All | F1 |
| Org chart | All | All | All | All | F1 |
| View employee details (job, hire date, manager) | Self | Team | Org/All | - (Org chart only) | F1 |
| View private data (birth date, phone, dependents of others) | Self | - | Org/All | - | F1 |
| Hire / terminate / change job (initiate) | - | Request job change for Team | Org/All | - | F1 |
| Approve hire/change/terminate | - | - | Org/All | - | F1 |
| Task inbox (own tasks, delegate) | Self | Self | Self | Self | F1 |
| Monitor all processes (read-only, reassign) | - | - | Org | All | F1 |
| Security roles: assign/remove, view matrix | - | - | - | All | F1 |
| Absence types, LoA types, holiday calendars config | - | - | view | All | F1 |
| Audit log | - | - | HR data only (Org) | All | F1 |
| Check in / out; own time entries | Self | Self | Self | Self | F2 |
| Submit timesheet | Self | Self | Self | Self | F2 |
| Approve timesheets (single and batch) | - | Team | Org (as fallback) | - | F2 |
| View team time | - | Team | Org/All | - | F2 |
| Reopen locked period | - | - | All | - | F2 |
| Request time off, see own balance | Self | Self | Self | Self | F2 |
| Approve time off (single and batch) | - | Team | - | - | F2 |
| Team absence calendar | - | Team | Org/All | - | F2 |
| Request Leave of Absence | Self | Self | Self | Self | F2 |
| Approve Leave of Absence, view justification | - | - | Org/All | - | F2 |
| Adjust balances | - | - | Org/All | - | F2 |
| View own salary, bonus, Total Rewards | Self | Self | Self | Self | F3 |
| View/change others' compensation | - | - (D3) | Org/All | - | F3 |
| View/download own payslips | Self | Self | Self | Self | F3 |
| View others' payslips (logged) | - | - | Org/All | - | F3 |
| Request bank account change | Self | Self | Self | Self | F3 |
| Approve bank account change | - | - | Org/All | - | F3 |
| My learning, history | Self | Self | Self | Self | F4 |
| Team learning status | - | Team | Org/All | - | F4 |
| Assign courses, manage catalog | - | - | Org/All | - | F4 |
| My performance review | Self | Self | Self | Self | F4 |
| Team reviews (manager part) | - | Team | Org/All | - | F4 |
| Manage review cycles | - | - | All | - | F4 |
| Internal job postings: view, apply | All | All | All | All | F4 |
| Create requisition; see own candidates | - | Own reqs | Org/All | - | F4 |
| Manage recruiting (all reqs, candidates, hire) | - | - | Org/All | - | F4 |
| Manager Insights dashboards | - | Team | Org/All | System usage only | F4 |

Every Hr grant is a `user_role` row scoped to an org subtree or global, so one HR partner can serve only Engineering while another is global.

### 3.3 How menus and API derive from the same source
1. Permissions + role bundles are seeded from one C# file (`Security/Permissions.cs`, `Security/RoleDefaults.cs`). Admin HRIS sees them on `/admin/security`.
2. **API:** every endpoint declares `.RequirePermission(Permissions.TimeApprove)` (a policy). The filter checks the user has the permission with any scope; handlers that act on a specific employee call `ScopeService.CanAccess(...)` or, for lists, apply `ScopeService.Filter(query, permission)` so out-of-scope rows are never fetched. Out-of-scope = `404` for single resources (do not reveal existence), `403` for missing permission.
3. **UI:** `GET /api/v1/me/context` returns `{ employee, roles[], permissions[{key, scope}], pendingTasksCount, locale, theme }`. The frontend `can('time.approve')` hook and a static menu config `{ labelKey, route, permission, phase }` decide which menu items and home cards render. The menu config is the only UI-side list; the API is always the final authority (UI hiding is cosmetic).
4. **Role switcher (D1):** the user picks an *active role view* (Employee / Manager / HR / Admin HRIS - only those they hold). It changes the home cards, the default menu section and the inbox filter, and is remembered per user. The API authorizes by the **union** of roles, not by the active view, so switching never breaks access to something the user legitimately holds; the switcher is a focus aid, like Workday's menus. Alternative (stricter): send `X-Active-Role` and limit permissions to that role (least privilege, extra complexity).
5. Tests: a generated matrix test iterates `(test user x endpoint)` and asserts 200/403/404 against an expected table checked into the repo.

## 4. Business process engine

### 4.1 Idea
One engine, no module-specific workflow code. A module (a) owns its domain row (e.g. `absence_request` with status Pending), (b) calls `engine.Start(definitionKey, subject, initiator, effectiveDate, payload)`, (c) implements `IBusinessProcessHandler` to react to the outcome. The engine knows nothing about absences, salaries or timesheets.

```csharp
interface IBusinessProcessHandler {
  string DefinitionKey { get; }
  Task OnCompletedAsync(BpInstance i, CancellationToken ct);  // approved: apply the change (effective-dated rows, ledger entries...)
  Task OnDeniedAsync(BpInstance i, CancellationToken ct);     // release reservations, set status Denied
  Task OnCancelledAsync(BpInstance i, CancellationToken ct);
  Task OnSentBackAsync(BpInstance i, CancellationToken ct);   // back to initiator to fix and resubmit
}
```

### 4.2 Definitions
Seeded in code (one `BpDefinitions.cs`), visible read-only in `/admin/processes` in F1; editing assignees/order is an F1 stretch (D6). A definition = ordered steps. Step kinds: `Approval` (approve / deny / send back) and `Todo` (mark done). Assignee rules: `InitiatorManager`, `ManagerOfManager`, `RoleInScope(Hr)` (a **pool**: any holder of Hr whose scope covers the subject employee can claim and act; first action completes it), `SpecificRole(AdminHris)`, `Employee(id)`. `skip_if_same_person` skips the step when the resolved assignee equals the initiator or the subject (e.g. a manager requesting their own leave goes to their manager). No conditions/branching DSL in the MVP (YAGNI); if a case needs a rule, it is a C# `ResolveSteps(payload)` hook on the handler.

Seeded definitions:

| Key | Module | Steps | Phase |
|---|---|---|---|
| `hcm.hire` | HCM | 1 HR approval (not the initiator) -> 2 Todo for HR: onboarding checklist | F1 |
| `hcm.change_job` | HCM | 1 Subject's manager approval (skipped when that manager is the initiator; also runs when HR initiates - built 2026-10-31) -> 2 HR approval | F1 |
| `hcm.terminate` | HCM | 1 HR approval | F1 |
| `time.timesheet` | Time | 1 Manager approval | F2 |
| `absence.time_off` | Absence | 1 Manager approval | F2 |
| `absence.loa` | Absence | 1 HR approval (attachment visible) | F2 |
| `payroll.bank_account` | Payroll | 1 HR approval | F3 |
| `comp.change` | Compensation | 1 HR approval (initiated by HR; a second HR approves) | F3 |
| `recruiting.requisition` | Recruiting | 1 Hiring manager's manager -> 2 HR approval | F4 |
| `performance.review_signoff` (optional) | Performance | 1 HR todo | F4 |

### 4.3 Lifecycle and states
- Instance: `InProgress -> Completed | Denied | Cancelled`. A **send back** returns the instance to `InProgress` at step 0 awaiting the initiator (a task of kind Todo "Fix and resubmit"), then the same steps run again.
- Task: `Pending -> Approved | Denied | SentBack | Cancelled | Skipped`.
- Start: engine creates the instance, resolves step 1 assignees (as of the effective date and including active delegations), creates tasks, writes `bp_event`, creates notifications.
- Act (`POST /tasks/{id}/approve|deny|send-back` with comment, mandatory for deny/send-back): checked inside a transaction with optimistic concurrency so double-clicks and batch clicks are safe; advances to the next step or completes and calls the handler **in the same transaction** (handler failures roll the whole action back).
- Cancel: initiator (or HR/Admin for monitoring) cancels while InProgress; handler `OnCancelled` runs.
- Escalation/SLA: `due_at` is stored and shown (overdue badge); no automatic escalation in MVP (optional reminder notification in F2 via a hosted service).

### 4.4 Delegation and reassignment
- `bp_delegation`: delegator picks a delegate and a date range (optionally one definition). Tasks created while active are assigned to the delegate with `delegated_from_employee_id` set; tasks pending when the delegation starts are mirrored by a daily sweep (or at delegation creation). The delegate acts "on behalf of"; `bp_event` stores both.
- Admin HRIS (and HR for in-scope HR processes) can **reassign** a pending task (events logged).

### 4.5 Batch approvals
`POST /tasks/batch` `{ taskIds[], action, comment }` runs each task in its own transaction and returns per-item results (partial success is normal). Used by the Manager inbox for time off and timesheets.

### 4.6 How each module plugs in
| Module | Domain row before approval | Handler on approve | On deny / cancel |
|---|---|---|---|
| Hire | `employee` + first assignment created with status `PendingHire` and start date | Activate employee, create app_user + Employee role row | Delete is forbidden: mark `Rejected` |
| Change job | proposed values in `bp_instance.outcome_json` | `EffectiveDatedService.Apply` new assignment row | Nothing applied |
| Terminate | request in payload | Set `termination_date`, close assignment at date, deactivate user from that date | Nothing |
| Timesheet | `timesheet` Submitted | Timesheet + entries Approved | Timesheet Rejected, entries editable again |
| Time off | `absence_request` Pending, ledger "Pending" reserved | Ledger Pending -> Taken, status Approved | Release ledger, status Denied/Cancelled |
| LoA | `leave_of_absence` Pending | Approved; on start date flips employee to OnLeave | Denied |
| Bank account | `bank_account` row `PendingApproval` | Close previous row, activate new | Mark Rejected |
| Comp change | payload | New `compensation` effective-dated row | Nothing |
| Requisition | `job_requisition` PendingApproval | Status Open, posted if internal | Draft/Closed |

Engine tests use a fake module with two-step definition covering: approve path, deny, send back, delegation, same-person skip, pool claim, concurrent double approve, handler failure rollback.

### 4.7 Inbox
The inbox is a read model over `bp_task` (Actions tab: my Pending tasks incl. delegated), `notification` (Notifications tab), and archived/finished tasks plus "My submitted" processes (Archive tab). Detail panel shows subject summary (rendered by a per-definition summary component in the frontend, selected by `definitionKey`), the `bp_event` timeline, comment box and actions.

## 5. Screen inventory

Shell (all authenticated screens): top bar with logo + app name, **app menu** (grid of modules the user can access), global search (Ctrl/Cmd+K), inbox bell with count, language selector (EN/ES), theme toggle (system/light/dark), role view switcher, profile menu (My profile, Delegations, Sign out). Mobile: top bar condensed + bottom tab bar (Home, Time, Inbox, Menu). Profile header (photo/initials, name, job title, org, manager) on `/me` and `/employees/:id`.

### F1
| Route | Roles | Purpose | Main components |
|---|---|---|---|
| `/login` | public | Sign in; dev-only test-user quick pick | LoginForm, TestUserPicker |
| `/` (home) | all | Cards by active role view: Inbox summary, Quick links (Time, Time Off - disabled "coming soon" until phase), My Team (Manager), HR actions (HR), System status (Admin), Announcements (static seeded) | CardGrid, InboxCard, TeamCard |
| `/inbox` | all | Tabs Actions / Notifications / Archive; filter by process; select + batch approve; detail drawer with timeline; delegate/reassign | InboxList, TaskDetail, EventTimeline, ActionBar |
| `/search?q=` + palette | all | People (scope-limited fields), pages, tasks | CommandPalette, ResultGroups |
| `/me` | all | Profile header; tabs Job, Personal, Dependents, History (as-of) | ProfileHeader, JobCard, DependentsTable/Form, AssignmentTimeline |
| `/me/delegations` | all | Create/end delegations | DelegationForm, Table |
| `/people` | all | Directory with filters (org, location), cards/list toggle | DataTable, FilterBar, PersonChip |
| `/people/:id` | all (fields by scope) | Employee view; Manager sees job + team data; HR sees all + actions menu | ProfileHeader, tabs gated by `can()` |
| `/org` | all | Org chart tree (collapsible) + org detail with members | OrgTree, OrgDetail |
| `/team` | Manager | Direct/indirect reports list, request job change | TeamTable, JobChangeDialog |
| `/hr/employees/new` | HR | Hire wizard (identity, job, manager, start date) -> starts `hcm.hire` | Stepper, EmployeeForm |
| `/hr/employees/:id/change-job` | HR | Effective-dated change with date picker and preview of before/after | ChangeJobForm, DiffPreview |
| `/hr/employees/:id/terminate` | HR | Terminate with date and reason | TerminateForm |
| `/hr/processes` | HR/Admin | All in-scope processes, status, cancel/reassign | ProcessTable |
| `/admin/roles` | Admin | Assign/remove roles per person with scope org; role matrix view | UserRoleTable, RoleAssignDialog, MatrixView |
| `/admin/absence-types` | Admin | CRUD absence + LoA types (en/es names, entitlement, flags) | CrudTable, TypeForm |
| `/admin/calendars` | Admin | Holiday calendars and days, assign to location | CalendarList, HolidayGrid |
| `/admin/processes` | Admin | View process definitions and steps (read-only; stretch: edit) | DefinitionViewer |
| `/admin/audit` | Admin/HR | Filterable audit log | AuditTable |
| `/admin/users` | Admin | Test accounts: reset password, lock/unlock | UserTable |
| `*` | all | 403 / 404 pages | ErrorPage |

### F2
| Route | Roles | Purpose | Main components |
|---|---|---|---|
| `/time` | all | **Check-in/out** big button (one tap, mobile-first), today's status/elapsed timer, last entries, "forgot to check out" correction | PunchCard, TodayList |
| `/time/week` | all | Weekly timesheet grid, totals, submit for approval, status badge, locked indicator | TimesheetGrid, SubmitBar |
| `/time/history` | all | Month view, locked months greyed | MonthTable |
| `/time/team` | Manager/HR | Team timesheet status, approve single/batch | TeamTimeTable |
| `/hr/time/periods` | HR | Month locks, reopen | PeriodTable |
| `/absence` | all | Balances per type (cards), my requests, button "Request time off" | BalanceCards, RequestsTable |
| `/absence/new` | all | Request form: type, dates, half-days, computed days, balance preview, comment | AbsenceForm, DateRange |
| `/absence/loa/new` | all | Leave of Absence request with attachment upload | LoaForm, FileDrop |
| `/absence/team` | Manager/HR | Team calendar (month grid, who is off), pending requests, batch approve | TeamCalendar, PendingList |
| `/hr/absence` | HR | LoA queue, balance adjustments, calendar by org | LoaQueue, AdjustDialog |
Home cards added: Check-in widget (works directly from home on mobile), Balance, Team out today.

### F3
| Route | Roles | Purpose | Main components |
|---|---|---|---|
| `/compensation` | all | Base salary, bonus target/award, Total Rewards breakdown (donut/stacked bar), history | CompSummary, RewardsChart, SalaryHistory |
| `/pay` | all | Payslip list by year, open in viewer, download | PayslipTable, PdfViewerDialog |
| `/pay/bank` | all | Current bank account (masked), request change (form), pending status | BankCard, BankChangeForm |
| `/hr/compensation/:id` | HR | View and propose changes to salary/bonus (BP) | CompEditor |
| `/hr/payroll/:id` | HR | View employee payslips (access logged) | PayslipTable |

### F4
| Route | Roles | Purpose | Main components |
|---|---|---|---|
| `/learning` | all | Assigned/mandatory courses with due dates, start/complete (simulated), history | CourseList, HistoryTable |
| `/team/learning` | Manager/HR | Team completion/overdue | TeamLearningTable |
| `/hr/learning` | HR | Catalog CRUD, assign to people/orgs | CatalogTable, AssignDialog |
| `/performance` | all | Current cycle: self review, goals, view shared result | ReviewForm, GoalsEditor |
| `/team/performance` | Manager | Team reviews list, write manager review | ReviewQueue, ManagerReviewForm |
| `/hr/performance` | HR | Create cycle, progress per org | CycleForm, ProgressTable |
| `/jobs` | all | Internal postings list/detail, apply (creates internal candidate) | JobList, JobDetail |
| `/recruiting` | Manager (own)/HR | Requisitions list, create requisition (BP), pipeline board per requisition | ReqTable, PipelineBoard, CandidateDrawer |
| `/insights` | Manager/HR/Admin | Dashboards: headcount by org, absence trend, time submission compliance, overdue learning, review progress, open reqs | ChartCard (Recharts), KpiTile, ScopeSelector |

Empty states, loading skeletons and error states are required on every list/detail screen.

## 6. API endpoint inventory

Base `/api/v1`. JSON. OpenAPI at `/openapi/v1.json`; Scalar UI at `/scalar` in Development. Errors: ProblemDetails `{type,title,status,code,errors{field:[code]}}`. Lists: `?page&pageSize&q&sort&filters`, response `{items,total}`. Dates ISO 8601 (`date` for dates, UTC for instants). Every endpoint lists the required permission in the OpenAPI description.

### F1
- Auth/me: `POST /auth/login`, `GET /me`, `GET /me/context`, `PUT /me/preferences` (locale, theme), `GET /dev/test-users` (Development only), `POST /auth/change-password`.
- Employees: `GET /employees` (directory), `GET /employees/{id}`, `GET /employees/{id}?asOf=date`, `GET /employees/{id}/assignments` (history), `GET /employees/{id}/dependents`, `POST/PUT/DELETE /employees/{id}/dependents[/{depId}]`, `PUT /employees/{id}/contact`, `GET /employees/{id}/reports`, `GET /employees/search?q=`.
- HR processes: `POST /employees/hire`, `POST /employees/{id}/change-job`, `POST /employees/{id}/terminate` (each starts a BP and returns the instance).
- Org: `GET /orgs` (tree), `GET /orgs/{id}`, `GET /orgs/{id}/members`, `GET /positions`, `GET /job-profiles`, `GET /cost-centers`, `GET /locations`.
- Business processes: `GET /processes` (monitoring, scoped), `GET /processes/{id}` (with events), `POST /processes/{id}/cancel`, `GET /bp/definitions`, `GET /bp/definitions/{key}`.
- Tasks: `GET /tasks?status=&definition=`, `GET /tasks/{id}`, `POST /tasks/{id}/approve|deny|send-back`, `POST /tasks/{id}/reassign`, `POST /tasks/batch`, `GET /tasks/count`.
- Delegations: `GET/POST /delegations`, `DELETE /delegations/{id}`.
- Notifications: `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`.
- Search: `GET /search?q=` (people, tasks; pages handled in the UI).
- Admin: `GET /admin/roles`, `GET /admin/permissions`, `GET /admin/user-roles?employeeId=`, `POST /admin/user-roles`, `DELETE /admin/user-roles/{id}` (end-dates the row), `GET/POST/PUT /admin/absence-types[/{id}]`, `GET/POST/PUT /admin/loa-types[/{id}]`, `GET/POST/PUT /admin/holiday-calendars[/{id}]`, `PUT /admin/holiday-calendars/{id}/holidays`, `PUT /locations/{id}/calendar`, `GET /admin/users`, `POST /admin/users/{id}/reset-password|unlock`, `GET /admin/audit`.
- Ops: `GET /health`.

### F2
- Time: `GET /time/today`, `POST /time/check-in`, `POST /time/check-out`, `GET /time/entries?from&to&employeeId`, `POST /time/entries` (manual, reason required), `PUT/DELETE /time/entries/{id}` (only unlocked/unsubmitted), `GET /time/timesheets?week=`, `POST /time/timesheets/{week}/submit`, `GET /time/team/timesheets?week=`, `GET /time/periods`, `POST /time/periods/{year}/{month}/reopen`.
- Absences: `GET /absence/types`, `GET /absence/balances?employeeId`, `GET /absence/requests`, `POST /absence/requests`, `POST /absence/requests/{id}/cancel`, `POST /absence/preview` (days + balance impact), `GET /absence/team-calendar?from&to&orgId`, `GET /absence/loa`, `POST /absence/loa`, `POST /absence/loa/{id}/attachments`, `POST /absence/loa/{id}/return`, `POST /absence/balances/adjust` (HR).
- Files: `GET /attachments/{id}/download`, `DELETE /attachments/{id}`.

### F3
- Compensation: `GET /compensation/me`, `GET /compensation/me/history`, `GET /compensation/me/rewards?year`, `GET /compensation/{employeeId}` (HR), `POST /compensation/{employeeId}/change` (starts BP).
- Payroll: `GET /payslips?year`, `GET /payslips/{id}/pdf` (stream, inline or attachment), `GET /payroll/bank-account`, `POST /payroll/bank-account/change`.

### F4
- Learning: `GET /learning/assignments` (mine), `POST /learning/assignments/{id}/start|complete`, `GET /learning/history`, `GET /learning/team`, `GET/POST/PUT /learning/courses`, `POST /learning/assignments` (bulk assign by employee ids or org).
- Performance: `GET /performance/cycles`, `POST /performance/cycles` (HR), `GET /performance/reviews/me`, `PUT /performance/reviews/{id}/self`, `GET /performance/team`, `PUT /performance/reviews/{id}/manager`, `POST /performance/reviews/{id}/share`.
- Recruiting: `GET /jobs` (internal postings), `GET /jobs/{id}`, `POST /jobs/{id}/apply`, `GET/POST /requisitions`, `PUT /requisitions/{id}`, `POST /requisitions/{id}/submit` (starts BP), `GET /requisitions/{id}/applications`, `POST /applications/{id}/stage`, `POST /applications/{id}/hire` (starts `hcm.hire`), `GET/POST /candidates`.
- Insights: `GET /insights/headcount`, `/insights/absence`, `/insights/time-compliance`, `/insights/learning`, `/insights/performance`, `/insights/recruiting` (all accept `orgId`).

## 7. Fake data seed plan

Generated at API start in Development (`dotnet run -- --seed` to reset). Deterministic (fixed Bogus seed), idempotent, locale mix of Spanish and international names, all emails `@peoplehub.test` (reserved TLD, never real). No real company, person or Workday data. Currency EUR.

- **Locations (3):** Madrid, Sevilla, Remote (each with time zone Europe/Madrid; calendars: one national Spain 2026 fake-ish holiday list + one regional).
- **Organizations (4 top + 3 sub = 7):** Engineering (Backend, Frontend/QA), Operations, Sales and Marketing, People and Finance. Root "PeopleHub Demo Co".
- **Job profiles (~14)** and **positions (~55)**, 3 cost centers.
- **Employees: 52** (1 CEO-level, 4 directors, 6 team leads, ~41 individuals). Manager chain 3 levels deep. 3 employees on leave, 2 terminated (history), 2 future hires (effective-dated demo).
- **Effective-dating demo data:** 6 employees with 2-3 assignment rows (promotion, transfer, manager change) incl. one future-dated change.
- **Roles / test users** (password shared, dev-only; shown on login in Development). Names are deliberately self-describing:

| Username | Person | Roles |
|---|---|---|
| `emp.ana` | Individual contributor, Engineering | Employee |
| `emp.luis` | Individual contributor, Sales | Employee |
| `mgr.marta` | Team lead (7 reports) | Employee + Manager (derived) |
| `dir.pablo` | Director (managers of managers) | Employee + Manager (indirect scope) |
| `hr.sofia` | HR partner | Employee + Hr (scope: Engineering + Operations) |
| `hr.global` | HR lead | Employee + Hr (global) |
| `hrmgr.carla` | HR team lead | Employee + Manager + Hr (global) - combination case |
| `admin.hris` | HRIS administrator | Employee + AdminHris |
| `admin.mgr` | Combination | Employee + Manager + AdminHris |
| `new.joiner` | Starts next week | Employee (future-dated) |
| `term.user` | Terminated (login blocked) | none |
- **F1 data:** the above, 2 delegations (one active), ~10 pending tasks across users (3 hires/changes in various states), 6 notifications, audit entries from seeding skipped (audit starts after seed).
- **F2 data:** 6 months of time entries for everyone (weekday 8-9 h with variation; 3 forgotten check-outs; one employee mobile source); timesheets Approved for past weeks, Submitted for last week, Draft for this week; current month open, older locked; absence types (Annual leave 22 days, Personal days 3, Sick, Training, Unpaid) with accrual ledger entries and ~60 historic requests, 8 pending for `mgr.marta`'s team (batch demo); 2 LoA (one pending with PDF attachment, one active).
- **F3 data:** salary bands by profile, bonus plans, 12 monthly payslips per employee for the last year (generated PDFs ~600 files, ~15 KB each, with fake IBANs `ES00 0000 ...`), one pending bank change, reward items (benefits, allowance).
- **F4 data:** ~25 courses (mandatory: security awareness, code of conduct, health and safety), ~300 assignments with mixed statuses incl. overdue; a mid-year cycle (open) with partly filled reviews and goals; 6 requisitions (2 internal postings, 1 pending approval), ~25 candidates (3 internal) across stages.

## 8. i18n, theming, accessibility, responsive

### 8.1 i18n
- Languages `en` (default fallback) and `es`; selector in top bar and on login; stored in `app_user.preferred_locale` and `localStorage` before login; `<html lang>` updated on change.
- Rules: no literal user-facing strings in code. API returns codes, never text; localized fields only for admin-editable lookups (`name_en`/`name_es`). Keys namespaced by feature (`time.checkIn.button`); plurals and interpolation via ICU-style i18next; dates, numbers, currency, relative time via `Intl` with the active locale (Spanish: dd/MM/yyyy, comma decimal).
- `tools/check-i18n.mjs` (run in CI/pre-commit and in the F1 done check) fails if a key exists in one language only or if `t('...')` uses an unknown key. Pseudo-locale (`en-XA`) optional for layout overflow testing in the Spanish-longer-text case.
- PDF payslips and any API-generated text follow the user's locale.

### 8.2 Theming (design tokens)
- User choice (2026-10-30): **Workday-like layout** (home of cards, app menu, global search, inbox, profile header) but more modern and clean, with PeopleHub's own palette, logo and wording; no Workday assets. Calm, modern, slightly warm. Brand: deep teal (`--color-brand-600` around #0F766E range) with a warm amber accent for highlights, neutral slate greys; logo = simple SVG wordmark "PeopleHub" with a three-node "hub" mark, created by us, in `brand.ts`. Final colors chosen during step 9 with `frontend-design` skill and checked for contrast.
- Tokens in `styles/tokens.css` as CSS custom properties: color roles (`--bg`, `--surface`, `--surface-raised`, `--text`, `--text-muted`, `--border`, `--brand`, `--accent`, `--success`, `--warning`, `--danger`, `--info`), spacing scale 4/8/12/16/24/32/48/64, radius (6/10/16), shadows (2 levels), type scale with `clamp()` for headings, motion durations. Tailwind v4 `@theme inline` maps utilities to these variables.
- Light + dark: `data-theme="light|dark"` on `<html>`; default from `prefers-color-scheme`; user choice stored (`system/light/dark`); inline script in `index.html` sets the attribute before paint (no flash). Charts and status colours have dark variants.
- `prefers-reduced-motion`: disables non-essential transitions and the check-in pulse animation.

### 8.3 Accessibility (WCAG 2.2 AA)
- Semantic landmarks (header, nav, main, footer), skip link, one `h1` per route, route change moves focus to `h1` and announces title (`document.title` per route).
- Contrast: text 4.5:1, UI components 3:1, verified for both themes (token table checked with a script in step 14).
- Keyboard: every action reachable; visible `:focus-visible` ring (2 px, offset); Radix handles dialog/menu/tab focus management; tables sortable via buttons; command palette follows combobox pattern.
- Forms: visible label per input, error text linked with `aria-describedby`, `aria-invalid`, error summary on submit; do not rely on color only for status (icon + text badge).
- Targets min 24x24 CSS px (WCAG 2.5.8), 44 px for primary mobile actions (check-in).
- Live regions for toasts and inbox count changes; dragging alternatives (pipeline board has a "move to stage" menu).
- Test: `axe-core` in Playwright on key pages and both themes; manual keyboard pass and screen-reader smoke test (NVDA) per phase.

### 8.4 Responsive
- Mobile-first, breakpoints 640 / 1024 / 1280. Shell: desktop = top bar + collapsible left nav for the current module; tablet = collapsed nav; mobile = bottom tab bar + app menu as full-screen sheet.
- Tables become stacked cards under 640 px. Check-in/out: single large thumb-reachable button (min 56 px), shows state and time, works as home card, handles offline/failed request with clear retry (no silent loss), uses server time for the stored instant. Geolocation is NOT collected (D5).
- PWA-lite (manifest + icons so "Add to home screen" works) in F2; no service-worker offline sync in MVP.

## 9. Phase plan

Sizes are relative (S/M/L) and not tied to dates. Each phase ends with its "done check" (run on Azure SQL) and a short README update.

Build split (user decision 2026-10-30): backend (.NET API, EF, tests) in the main session with skills `dotnet-webapi` and `optimizing-ef-core-queries`; frontend (`web/`) by the web-dev agent from the OpenAPI contract; independent reviewer at the end of F1.

### F1 - Core (L)

Deliverables: Core HCM, test login, 4 combinable roles with scopes, role switcher and menus, business process engine, task inbox, org/people screens, HR hire/change/terminate through BP, Admin HRIS screens (roles, absence types, calendars, process viewer, audit), bilingual UI, light/dark, responsive shell.

Steps (each with a verify check):

0. **Preflight** (S). Azure SQL done (section 1.2: 1433 open, Entra login as the user verified 2026-10-30). Remaining: npm/NuGet registry reachability. *Verify:* `dotnet new webapi` and `npm create vite` can restore packages.
1. **Scaffold** (S). Solution + 4 projects + tests, `global.json`, Vite app, proxy, health endpoint, `brand.ts`, lint/format, `.gitignore`. *Verify:* `dotnet build` and `npm run build` pass; web page shows API `/health` result through the proxy.
2. **Data foundation** (M). DbContext, base entity, audit and version interceptors, `EffectiveDated` helpers (`AsOf`, `Apply`), SQL Server provider against Azure SQL (retry on failure), first migration applied to `peoplehub-dev` and `peoplehub-test`, seeder framework. *Verify:* unit tests: close-and-insert, no overlap, future-dated row, as-of query, audit rows written.
3. **HCM model + seed** (M). Org, positions, profiles, employees, assignments, dependents, calendars, seed of 52 employees. *Verify:* seed is idempotent (run twice, same counts); org tree and manager chain test; test users exist.
4. **Auth** (S). Login endpoint, password hashing, lockout, JWT, `ICurrentUser`, `/me`, login page with test-user picker. *Verify:* login ok/ko tests; locked account; token expiry; no roles inside token.
5. **Security layer** (M). Permissions, role defaults, `user_role[ED]`, derived Manager, `ScopeService`, `RequirePermission` filter, list scope filtering, `/me/context`. *Verify:* matrix test (test users x endpoints) green; scoped HR sees only own orgs; out-of-scope returns 404.
6. **OpenAPI + client pipeline** (S). OpenAPI doc, Scalar, `gen-api-client.ps1`, typed `client.ts`. *Verify:* regenerate -> `tsc` passes; a type-breaking API change makes the web build fail.
7. **Business process engine** (L). Entities, definition seeding, start/act/cancel/send back, assignee resolution, pools, same-person skip, delegation, events, notifications, batch. *Verify:* engine tests with a fake module (all cases listed in 4.6) green, including concurrency.
8. **HCM processes** (M). Hire, change job, terminate handlers and endpoints. *Verify:* API tests: hire -> approve by another HR -> employee Active with login; change job with future date -> as-of query shows old then new; deny leaves no change.
9. **App shell** (M). Layout, theme tokens and toggle, i18n infra + EN/ES, app menu, role switcher, menu config with `can()`, home cards, command palette, error pages, mobile bottom bar. *Verify:* log in as each test user: menus/cards match the matrix; EN/ES switch works; dark mode; 390 px viewport has no horizontal scroll; keyboard tour works.
10. **People screens** (M). Directory, profile, dependents CRUD, assignment history timeline with as-of date picker, org chart. *Verify:* Playwright: employee edits own dependent; cannot open private data of others (UI + API).
11. **Inbox UI** (M). Actions/Notifications/Archive, detail drawer with timeline, approve/deny/send back, delegate, batch select. *Verify:* e2e: hire flow from HR to approver; delegation routes a task to the delegate; badge count updates.
12. **HR screens** (M). Hire wizard, change job (before/after preview), terminate, process monitor. *Verify:* e2e covering step 8 scenarios through the UI.
13. **Admin HRIS screens** (M). Roles assignment + matrix view, absence/LoA types CRUD, calendars, process definition viewer, audit log, user admin. *Verify:* Admin grants Manager/Hr scope to a user; that user's menus change after reload; Admin cannot see salary endpoints (403); audit shows the change.
14. **Hardening** (S). a11y pass (axe both themes, contrast script), `check-i18n`, responsive pass, README (run, users, commands), Azure SQL run if possible. *Verify:* section "F1 done" below.

**F1 done check:** (a) all 10 login users show correct menus/home per matrix; (b) authorization matrix test passes; (c) hire, change-job, terminate run end-to-end with approval, denial and send-back; (d) history screen shows effective-dated changes and the as-of view works; (e) delegation works; (f) `check-i18n` passes (0 missing keys) and every screen works in EN and ES; (g) axe: 0 serious/critical issues on home, inbox, profile, admin pages in light and dark; (h) 390 px layout OK; (i) `dotnet test` and `npm test` green; fresh clone -> README steps -> running app in under 15 minutes.

### F2 - Time + Absences (L)
Deliverables: check-in/out (mobile-first), manual corrections, weekly timesheet submit/approve, month lock on day 8 with HR reopen, time off requests with computed days and balances ledger, LoA with attachment (HR approval), manager team calendar, batch approvals, blob file store with Azurite, installable PWA-lite.
Steps: time entries API + rules (S/M) -> punch UI home + `/time` (M) -> timesheet + BP + lock service (M) -> absence types/ledger/day calculator with holidays and half-days (M) -> request UI + preview (M) -> LoA + attachments + `IFileStore` (M) -> team calendar + batch approve (M) -> reminders (optional) -> hardening.
**Done check:** check-in then check-out from a 390 px viewport with correct stored instants; second open entry rejected; timesheet submit -> manager approve -> entries locked; clock test (`TimeProvider`) proves month M is editable on day 7 and locked on day 8 of M+1 and HR reopen works; request exceeding balance blocked or warned per type; deny/cancel restores balance exactly (ledger sums verified); LoA with PDF reaches HR and attachment downloads only for authorized roles; manager batch-approves 5 requests with partial failure reported; Azurite blob store passes the same file tests as the local store.

### F3 - Compensation + Payroll view (M)
Deliverables: compensation view/history, bonus, Total Rewards chart, HR comp changes via BP, payslip list + viewer + download, bank account change via approval, access logging for sensitive reads.
Steps: model + seed + payslip PDF generator -> compensation API/UI -> rewards chart -> payslip API/viewer (mobile check) -> bank account BP + masking -> HR views + access log.
**Done check:** each employee sees only own pay data (matrix test incl. Manager and Admin = 403); PDFs open in desktop and mobile viewer and download with a sensible file name; bank change keeps old account Active until approval, then history shows both; every HR read of pay data creates an `access_log` row; no payroll calculation anywhere (documented non-goal).

### F4 - Learning, Performance, Recruiting, Insights (L)
Deliverables: courses + assignments + overdue + history, mid-year review cycle with self + manager review, internal job postings and apply, requisitions (BP) and candidate pipeline for hiring managers, Manager Insights dashboards.
Steps: learning (M) -> performance (M) -> requisitions + postings (M) -> candidates/pipeline + hire handoff to `hcm.hire` (M) -> insights queries + charts (M) -> hardening.
**Done check:** HR assigns a mandatory course to an org and overdue items show for employee, manager and in Insights; review cycle: employee self-review, manager review, share, employee sees result and cannot see before sharing; internal application creates a candidate linked to the employee and a hiring manager sees it only for own requisitions; "hire" candidate starts the same `hcm.hire` process; dashboards respect scope (manager sees own team only; test by switching users) and are accessible (chart data also available as a table).

Order inside phases may change if the user wants an earlier demo (for example F2 time tracking first because it is the most used by employees per the scope file).

## 10. Risks and open decisions

### Risks
| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | Another network (office, VPN) blocks outbound 1433 or changes the public IP | Cannot reach Azure DB | 1433 verified open on 2026-10-30; `tools/allow-my-ip.ps1` for new IPs; if 1433 is blocked somewhere, work from another network |
| R2 | Azure for Students limits: credit about USD 100/year, no commercial use, free-offer availability and region restrictions, free serverless DB limits (monthly vCore-second allowance, auto-pause, resume latency of tens of seconds) | Demo URL slow on first hit; budget/limits surprises | Verify current offer limits on Microsoft Learn before creating anything; keep a spending alert; document cold-start in README; only deploy when the user says so |
| R3 | .NET is new to the user | Slower F1 backend | Few layers, conventional structure, tests as documentation; each step has a small verify; backend contract is OpenAPI so it can be swapped later |
| R4 | Scope is large for one person | Never finishes | Phases are independently demoable; F1 alone is a coherent portfolio piece; F4 only after F1-F3 done |
| R5 | Free-offer allowance (100,000 vCore-s per DB per month) used up by long dev sessions or open connections | Database paused until next month | Stop the API and SQL tools when done; tests on the separate `peoplehub-test` DB; check "Free amount remaining" in the portal; AutoPause kept (no charges) |
| R6 | Work laptop and corporate network: package registries (NuGet, npm), proxy/SSL inspection, antivirus or policy on running local servers and on personal projects/IP ownership | Blocked installs; policy issues | Step 0 checks registries; project outside OneDrive; user should confirm the employer's policy on side projects (the scope file already plans to tell the sponsor first as a proof of concept) |
| R7 | Resemblance to a commercial product | Trademark/IP concerns | Own name, colors, logo, wording; concepts only; no scraped assets or screenshots |
| R8 | Time zones and day-8 lock boundary | Wrong lock/stored times | Store UTC + location time zone; `work_date` derived server-side; `TimeProvider` tests at boundaries and DST changes |
| R9 | Payslip PDFs and sensitive-looking data | Even fake data trains bad habits | Same protections as real: authorized download only, access log, masked IBAN, no real data ever; seed generator refuses non-`.test` emails |
| R10 | QuestPDF licence terms | Compliance | Community licence is intended for small/individual use; verify at scaffold; alternative PdfSharp/MigraDoc (MIT) |
| R11 | Library versions in this plan are not verified | Breaking changes | Pin at scaffold after checking docs (context7 / official docs) |
| R12 | Audit rows are written by a second SaveChanges; endpoints not wrapped in a transaction could commit a change without its audit row if that second save fails | Incomplete audit trail | Acceptable for the MVP; multi-save processes run inside `InTransactionAsync`; revisit before real data |
| R13 | `AccessService` loads every current manager link on a cache miss (fine for 52 people) | Slower with thousands | Cache the manager map or use a recursive CTE when data grows |

### Decisions (user answers 2026-10-30)
D1 (a) UI-only focus. D2 (a) effective-dated assignment. D3 (a) HR only. D4 changed: **Azure SQL only** (section 1.2). D5 (a) no geolocation. D6 (a) view-only matrix and steps; roles and types editable. D7 (a) Tailwind v4 + Radix. D8 (2026-10-31) **QuestPDF Community** (user accepts: free for an individual; a company adoption needs a paid licence), PDFs generated on download instead of ~600 stored files. D9 F2, F3, F4.
Build notes F2-F4 (2026-10-31, simplifications against this plan): month lock is computed from the date (no lock job); `time_period` became `time_period_reopen` (rows only for HR reopens); an hourly hosted service only starts approved leaves of absence; `bank_account` keeps ValidFrom/ValidTo and a status instead of full effective dating; insights are one `GET /insights` (people, scoped) plus `GET /insights/usage` (Admin, no personal data); `GET /candidates` was not built (candidates are listed per requisition); pay values, IBANs, review texts and process payloads are redacted in the audit log, and pay processes need comp.view to be monitored (Admin HRIS never sees them).
F2 change (2026-10-31, follows D4): attachments live in Azure SQL (`attachment.content` varbinary behind `IFileStore`), no Azurite/blob store; the "Azurite passes the same file tests" check is dropped.

### Original options (for reference)
- **D1 Role switcher semantics.** (a) UI-only focus, API uses union of roles **(recommended)**, (b) strict: API limited to the active role via `X-Active-Role`.
- **D2 `manager_id` location.** (a) On the effective-dated assignment (history of manager changes; API exposes current manager) **(recommended)**, (b) literally on `employee` as in the scope file (simpler, no manager history).
- **D3 Can managers see their reports' compensation?** (a) No in MVP, HR only **(recommended, as the scope file lists comp under Employee and HR)**, (b) yes for Team scope.
- **D4 Dev database.** (a) SQLite default + Azure SQL verified later **(recommended)**, (b) Azure SQL only (needs 1433 open and internet), decided after the Step 0 test.
- **D5 Geolocation on check-in.** (a) Not collected **(recommended: privacy, GDPR)**, (b) optional location tag.
- **D6 Admin HRIS editing of permissions and process definitions in F1.** (a) View-only in F1, edit assignments of roles and config types only **(recommended)**, (b) editable permission matrix and step assignees now (extra work, closer to the real thing; could be F1.5).
- **D7 UI component approach.** (a) Tailwind v4 + Radix/shadcn-style **(recommended)**, (b) plain CSS modules with tokens, (c) a full component library (MUI/Mantine) - fastest start but less own identity.
- **D8 Payslip generation library.** (a) QuestPDF **(recommended)**, (b) MIT-licensed alternative.
- **D9 Phase order.** F1 first is fixed; confirm F2 before F3/F4 (recommended) or reorder.

## 11. Promoting it later (brief, no costs)

Not part of the sandbox work; only on the user's explicit order.
1. **Personal demo URL:** deploy API and SPA on Azure for Students (App Service F1 or Static Web Apps for the SPA, API on App Service), Azure SQL free offer, Blob Storage, Key Vault for secrets, Application Insights; CI from a private repo. Fake data only; no commercial use.
2. **Company adoption (only if the company wants it):** move to a corporate Azure subscription and Entra App Registration owned by the cloud/identity team; replace the login with Entra ID SSO (section 1.4), map Entra groups to `user_role` rows; transfer the code to the company's source control (Bitbucket per the scope file); security review and data-protection assessment (GDPR) before any real data; remove the dev test-user picker and shared password.
3. **Workday integration:** agreement and API access from the HRIS team (integration system user, scoped permissions), start read-only (workers, org, time off) behind an `IWorkerDirectory` adapter, so the PeopleHub model becomes a cache/complement; no write-back without a business owner; payroll data would come from ADP/Workday outputs, not computed here.
4. **Approval path:** follow the company's change/project procedure referenced in the scope file (business case, project charter, cost-benefit analysis), and present it as a complementary module and proof of concept, not a replacement. The scope file says to tell the sponsor beforehand.
5. **Future option, out of scope now:** an AI assistant for HR questions; it would be built on the same API (read-only tools respecting the user's permissions) and a vetted knowledge base, after F1-F4 and a security review.
