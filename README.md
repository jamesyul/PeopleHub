# PeopleHub (sandbox)

Personal learning project: an HR portal that works like a Workday-style system: Core HCM, roles, approvals and inbox (F1); time tracking and absences (F2); compensation and payroll view (F3); learning, performance, recruiting and insights (F4).
**Fake data only** - every person, email (`@peoplehub.test`) and number is invented. Not connected to Workday or any company system.
Design and decisions: [PLAN.md](PLAN.md).

## Stack

- `src/PeopleHub.Api` - ASP.NET Core 10 minimal APIs, OpenAPI at `/openapi/v1.json`, Scalar UI at `/scalar` (Development).
- `src/PeopleHub.Core` - entities and rules (no EF dependency). `src/PeopleHub.Data` - EF Core 10, migrations, approval engine, seed.
- `tests/PeopleHub.Tests` - xUnit, runs against the `peoplehub-test` database.
- `web/` - React 19 + TypeScript + Vite, Tailwind v4 + Radix, i18next (EN/ES). See [web/README.md](web/README.md).
- Database: Azure SQL free offer, server `peoplehub-sql-se-x5dtip.database.windows.net` (Sweden Central), databases `peoplehub-dev` and `peoplehub-test`, Microsoft Entra authentication only (no passwords).

## Run it

Prerequisites: .NET SDK 10, Node 22, Azure CLI signed in to the Azure for Students subscription.

```powershell
az login                                # the API uses your Azure CLI sign-in to reach Azure SQL
.\tools\allow-my-ip.ps1                 # only when you are on a new network

# First time on a machine: JWT signing key and local tools
$key = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
dotnet user-secrets set "Jwt:Key" $key --project src/PeopleHub.Api
dotnet tool restore

# Empty database only (peoplehub-dev already has the schema)
dotnet ef database update --project src/PeopleHub.Data --startup-project src/PeopleHub.Data

dotnet run --project src/PeopleHub.Api --launch-profile https      # https://localhost:7180 (seeds an empty DB)
cd web; npm install --legacy-peer-deps; npm run dev                # http://localhost:5173
```

`--legacy-peer-deps` is needed until `openapi-typescript` and `typescript-eslint` accept TypeScript 6/7.

Reset the demo data: `dotnet run --project src/PeopleHub.Api --launch-profile https -- --seed`. Do it once after `dotnet ef database update` for a new phase: process definitions and demo data are seeded only into an empty database.

**Stop the API (Ctrl+C) and close SQL tools when done**: the free database pauses after 15 minutes without connections and has a monthly allowance of 100,000 vCore-seconds. The first request after a pause can take up to a minute.

## Test users

Password for every account: `PeopleHub!2026` (development only). The login page shows a quick sign-in list.

| User | Roles |
|---|---|
| `emp.ana`, `emp.luis` | Employee |
| `mgr.marta` (7 reports), `dir.pablo` (director) | Employee + Manager |
| `hr.sofia` | Employee + HR for Engineering and Operations |
| `hr.global` | Employee + HR (global) |
| `hrmgr.carla` | Employee + Manager + HR (global) |
| `admin.hris` | Employee + HRIS Admin |
| `admin.mgr` | Employee + Manager + HRIS Admin |
| `new.joiner` | Starts next week |
| `term.user` | Terminated (cannot sign in) |

## Tests

```powershell
dotnet test PeopleHub.slnx              # backend, needs az login (uses peoplehub-test)
cd web; npm test; npm run lint; npm run build; node ..\tools\check-i18n.mjs
```

After an API change: start the API and run `.\tools\gen-api-client.ps1` to refresh `web/openapi.json` and the TypeScript types.

Backend tests (98) cover, per phase: the effective-dating and audit rules, the approval engine, the user x endpoint authorization matrix, F2 check-in/out, manual entries, month lock and HR reopen, timesheet approval, balance ledger (deny and cancel restore it exactly), batch approval with a partial failure, leave justification access; F3 payslip PDF (inline, download, owner or HR only, HR reads logged), bank change kept pending until HR approves, compensation change by a second HR person with values kept out of the audit log; F4 overdue mandatory courses, the self, manager and shared review flow, internal applications visible to the hiring manager only, hire handoff to `hcm.hire`, requisition approval chain and scoped insights.

## Notes per phase

- Time: months lock on day 8 of the next month (computed with the server clock; HR reopens a month until a date). Work dates use the location time zone.
- Absences: balances come only from an append-only ledger (accrual, carry-over, pending, release, taken, adjustment). Justification files are stored in Azure SQL (PDF, PNG, JPEG up to 5 MB, type checked from the content).
- Pay: PeopleHub never calculates pay; payslips are seeded figures and the PDF is rendered on download with QuestPDF (Community licence: free for individuals and companies under USD 1 M revenue; a company adoption needs a paid licence). Pay amounts, IBANs and review texts are redacted in the audit log; Admin HRIS never sees pay processes.

## Secrets

The JWT signing key lives in `dotnet user-secrets` (`Jwt:Key`) of `src/PeopleHub.Api`. The SQL connection string contains no secret.
