# PeopleHub web (F1 to F4)

React 19 + TypeScript (strict) + Vite + Tailwind v4 + Radix UI. Fake data only.

## Run

Start the API first (it uses the seeded Azure SQL dev database; the first request after idle can take 10-60 s). Stop it when done so the free database can pause.

```
dotnet run --project ../src/PeopleHub.Api --launch-profile https   # https://localhost:7180
npm install --legacy-peer-deps   # needed: openapi-typescript and typescript-eslint pin different TypeScript peers
npm run dev        # http://localhost:5173, /api is proxied to the API
```

| Command                           | What it does                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                     | Vite dev server. `/api` is proxied to the API (`API_TARGET` in `vite.config.ts`, default `https://localhost:7180`)                          |
| `npm run build`                   | `tsc -b` + production build to `dist/`                                                                                                      |
| `npm run lint` / `npm run format` | ESLint / Prettier                                                                                                                           |
| `npm test`                        | Vitest: permissions, role view, home cards, API client and error codes, inbox action bar, i18n parity, axe (light and dark), token contrast |
| `npm run check:i18n`              | Fails if `en` and `es` keys differ (`../tools/check-i18n.mjs`)                                                                              |
| `npm run gen:api`                 | Regenerates `src/api/schema.d.ts` from `openapi.json` (openapi-typescript)                                                                  |

390 px check (2026-10-31, Chrome against the real API, 390 px iframe, as `hrmgr.carla`, `mgr.marta`, `emp.ana` and `admin.hris`): 31 user pages plus the 6 Admin pages have no horizontal page scroll; wide tables and charts scroll inside their own container. Fixed during the check: `/absence/team` (flex ancestors `min-w-0`, and the calendar box is `relative` so the visually hidden labels inside the table cannot widen the page), `/insights` (`grid-cols-1` below `lg`, chart cards `min-w-0`) and `/inbox` rows (the row button needs `min-w-0` to truncate long process names).

## F2: time and absence

| Route              | Who                 | What                                                                                                                                                  |
| ------------------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/time`            | `time.self`         | Punch card (min 64 px button, live timer from server time, source Mobile below 640 px), today list, manual entry, correction of a forgotten check-out |
| `/time/week`       | `time.self`         | 7-day grid, entries (edit/delete when `editable`), submit, status, lock badge, `?week=`                                                               |
| `/time/history`    | `time.self`         | Months from `/time/periods`, locked months greyed, entries per day                                                                                    |
| `/time/team`       | `time.view_team`    | Team timesheets of a week, select + batch approve (`/tasks/batch`, per-item result)                                                                   |
| `/hr/time/periods` | `time.reopen`       | Month locks and reopen dialog (until <= today + 31 days, reason)                                                                                      |
| `/absence`         | `absence.self`      | Balance cards, my requests (cancel, add file)                                                                                                         |
| `/absence/new`     | `absence.self`      | Request form with live preview and file upload after creation                                                                                         |
| `/absence/loa/new` | `absence.self`      | Leave of absence form, file drop, my leaves                                                                                                           |
| `/absence/team`    | `absence.view_team` | Pending time off batch approve, month grid calendar + list view, org filter for HR                                                                    |
| `/hr/absence`      | `absence.manage`    | Leave queue (view files, review, record return), balance adjustment                                                                                   |

Home has check-in, balance and team-out-today cards. Files are fetched with the bearer token as blobs (`src/api/attachments.ts`), never plain links. PWA-lite: `public/manifest.webmanifest` and `public/icons/` (made by `node scripts/gen-icons.mjs`), no service worker; manifest and icons are linked with absolute paths so deep links work.

## F3 and F4: pay, learning, performance, recruiting, insights

`CURRENT_PHASE` is 4: no module is "coming soon" any more. Menu items and routes use the real permission keys from `/me/context` (Insights accepts either `insights.people` or `insights.system` through the `anyOf` gate).

| Route                                      | Who                                   | What                                                                                                                                            |
| ------------------------------------------ | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/compensation`                            | `comp.self`                           | Current and upcoming salary, bonus, Total Rewards donut + table, salary history                                                                 |
| `/pay`                                     | `pay.self`                            | Payslips by year, inline PDF viewer (blob from the bearer-token fetch, in the UI language), download                                            |
| `/pay/bank`                                | `pay.self`                            | Masked current account, pending change, change form (IBAN checksum checked client-side), history                                                |
| `/hr/compensation`, `/hr/compensation/:id` | `comp.view`                           | Pick a person, view compensation, propose a change (`comp.change`); the "this view is logged" note is always shown                              |
| `/hr/payroll/:id`                          | `pay.view`                            | Payslips of a person (logged)                                                                                                                   |
| `/learning`                                | `learning.self`                       | To-do courses (start, complete with optional score, overdue badge), history                                                                     |
| `/team/learning`                           | `learning.view_team`                  | Per person assigned / in progress / completed / overdue and open courses                                                                        |
| `/hr/learning`                             | `learning.manage`                     | Catalog create/edit (EN+ES), assign to people or to an organization                                                                             |
| `/performance`                             | `performance.self`                    | Self review form (goals with weights that must total 100) or the read-only result                                                               |
| `/team/performance`                        | `performance.team`                    | Review queue, manager review dialog, share (driven by `canEditManager` / `canShare`)                                                            |
| `/hr/performance`                          | `performance.manage`                  | Open and close cycles, progress per status                                                                                                      |
| `/jobs`                                    | `jobs.view`                           | Internal postings and apply                                                                                                                     |
| `/recruiting`                              | `recruiting.use`                      | Requisitions (create, edit, submit), pipeline board (drag, or the "Move to" select on every card), candidate drawer, HR: add candidate and hire |
| `/insights`                                | `insights.people` / `insights.system` | People dashboards (Manager/HR) and system usage (Admin HRIS); every chart also has a data table                                                 |

Home gets a learning card, a latest payslip card and (managers) a team reviews card. Inbox details now summarize `payroll.bank_account` (IBAN masked, reveal toggle), `comp.change` (before / after / % change) and `recruiting.requisition`.

Charts are plain SVG/CSS in `src/components/charts` (no chart library: fewer dependencies and no React 19 peer-dependency risk). Rules used: one hue for magnitude, fixed series order from the design tokens, values written on or beside every mark, legend with counts, a data table behind every chart (`ChartCard`), no dual axes. The categorical token order was not run through the dataviz palette validator (it validates hex palettes; this app uses CSS tokens that switch with the theme).

## API types

`openapi.json` is exported from the running API. To refresh it and the types in one step run `..\tools\gen-api-client.ps1` (API on http://localhost:5180). A breaking API change then makes `npm run build` fail. `scripts/gen-api.mjs` narrows the API's `["integer","string"]` parameter types to `number` before generating.

## Offline mock (MSW)

`VITE_USE_MOCKS=false` is the default (`.env`). Put `VITE_USE_MOCKS=true` in `.env.local` to answer only login, `/me/context`, `/me/preferences`, `/tasks/count` and `/dev/test-users` in the browser (shell work without the API); every other request goes to the proxy. The MSW worker lives in `dev-assets/` and is served only by the dev server (Vite plugin in `vite.config.ts`), so `dist/` never contains it.

## Test users

Login page, "Developer quick sign-in" (dev only). Shared dev password: `PeopleHub!2026` (override with `VITE_DEV_PASSWORD`; must match the API seed).

| Username                                  | Roles                                                |
| ----------------------------------------- | ---------------------------------------------------- |
| `emp.ana`, `emp.luis`, `new.joiner`       | Employee                                             |
| `mgr.marta`, `dir.pablo`                  | Employee + Manager                                   |
| `hr.sofia` (scope Org), `hr.global` (All) | Employee + Hr                                        |
| `hrmgr.carla`                             | Employee + Manager + Hr                              |
| `admin.hris`                              | Employee + AdminHris                                 |
| `admin.mgr`                               | Employee + Manager + AdminHris                       |
| `term.user`                               | none (login refused: 401 `auth.invalid_credentials`) |

## Structure

```
src/config/brand.ts      app name (single place) ; menu.ts = static menu config ; dev.ts = dev password
src/api/                 schema.d.ts (generated), types.ts (aliases), client.ts (openapi-fetch + ApiError), queries.ts (TanStack hooks)
src/app/                 routes.tsx (lazy routes), AppShell.tsx (auth guard, /me/context, landmarks)
src/components/ui/       shadcn-style primitives (Radix) ; shell/ top bar, app menu, palette, tab bar
src/components/          shared pieces: DataTable, QueryBoundary, FormField, EmployeePicker, DiffTable, StatusBadge...
src/features/            auth, home, inbox, people, hr, admin, me, search, errors
src/lib/                 auth/, permissions.ts (can(), useAccess), roleView.tsx, theme.tsx, i18n.ts, format.ts
src/locales/{en,es}/     one JSON per namespace, loaded lazily
src/mocks/               MSW handlers + fake users (offline only)
src/styles/tokens.css    design tokens (light/dark via data-theme on <html>)
```

## Notes

- Active role view (top bar) only changes home cards and menu order; authorization is the union of roles decided by the API. `can('key')` and the route gates only hide UI.
- `My team` (`/team`) is shown to users holding the Manager role; the other menu items use the real permission keys from `/me/context`.
- Menu items of phases above `CURRENT_PHASE` (`src/config/menu.ts`, now 4) would render disabled with a "coming soon" badge; none remain.
- API errors arrive as ProblemDetails with a `code`; the UI translates `errors:api.<code>` and falls back to a generic message.
- Add a language string: add the key to both `src/locales/en/<ns>.json` and `es/<ns>.json`, then run `npm run check:i18n`.
