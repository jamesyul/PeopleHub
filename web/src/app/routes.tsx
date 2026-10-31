import type { ComponentType } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { ForbiddenPage, NotFoundPage, RouteErrorPage } from '@/features/errors/ErrorPages'
import { AppShell } from './AppShell'

/** Read by RouteGate in the shell. `permission` is a key from /me/context. */
export interface RouteHandle {
  permission?: string
  roles?: readonly string[]
  anyOf?: readonly string[]
}

/** Lazy route helper: loads the module on first visit and uses one named export as the page. */
function page<M, K extends keyof M>(
  load: () => Promise<M>,
  name: K,
  handle?: RouteHandle,
): { handle?: RouteHandle; lazy: () => Promise<{ Component: ComponentType }> } {
  return {
    handle,
    lazy: async () => ({ Component: (await load())[name] as ComponentType }),
  }
}

const people = () => import('@/features/people/ProfilePage')
const hr = () => import('@/features/hr/EmployeeActionPages')
const time = () => import('@/features/time/TimePage')
const time2 = {
  week: () => import('@/features/time/WeekPage'),
  history: () => import('@/features/time/HistoryPage'),
  team: () => import('@/features/time/TeamTimePage'),
  periods: () => import('@/features/time/PeriodsPage'),
}
const abs = {
  home: () => import('@/features/absence/AbsencePage'),
  request: () => import('@/features/absence/RequestPage'),
  loa: () => import('@/features/absence/LoaPage'),
  team: () => import('@/features/absence/TeamAbsencePage'),
  hr: () => import('@/features/absence/HrAbsencePage'),
}
const admin = {
  roles: () => import('@/features/admin/RolesPage'),
  types: () => import('@/features/admin/AbsenceTypesPage'),
  calendars: () => import('@/features/admin/CalendarsPage'),
  processes: () => import('@/features/admin/AdminProcessesPage'),
  audit: () => import('@/features/admin/AuditPage'),
  users: () => import('@/features/admin/UsersPage'),
}

const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      { path: '/login', ...page(() => import('@/features/auth/LoginPage'), 'LoginPage') },
      {
        element: <AppShell />,
        children: [
          { index: true, ...page(() => import('@/features/home/HomePage'), 'HomePage') },
          {
            path: 'inbox',
            ...page(() => import('@/features/inbox/InboxPage'), 'InboxPage', {
              permission: 'inbox.use',
            }),
          },
          { path: 'search', ...page(() => import('@/features/search/SearchPage'), 'SearchPage') },
          { path: 'me', ...page(people, 'MePage', { permission: 'profile.self' }) },
          {
            path: 'me/delegations',
            ...page(() => import('@/features/me/DelegationsPage'), 'DelegationsPage', {
              permission: 'inbox.use',
            }),
          },
          {
            path: 'people',
            ...page(() => import('@/features/people/DirectoryPage'), 'DirectoryPage', {
              permission: 'directory.view',
            }),
          },
          { path: 'people/:id', ...page(people, 'PersonPage', { permission: 'directory.view' }) },
          {
            path: 'org',
            ...page(() => import('@/features/people/OrgPage'), 'OrgPage', {
              permission: 'org.view',
            }),
          },
          {
            path: 'team',
            ...page(() => import('@/features/people/TeamPage'), 'TeamPage', { roles: ['Manager'] }),
          },
          {
            path: 'hr/employees/new',
            ...page(() => import('@/features/hr/HirePage'), 'HirePage', { permission: 'hcm.hire' }),
          },
          {
            path: 'hr/employees/:id/change-job',
            ...page(hr, 'ChangeJobPage', { permission: 'hcm.change_job' }),
          },
          {
            path: 'hr/employees/:id/terminate',
            ...page(hr, 'TerminatePage', { permission: 'hcm.terminate' }),
          },
          {
            path: 'hr/processes',
            ...page(() => import('@/features/hr/ProcessMonitorPage'), 'ProcessMonitorPage', {
              permission: 'process.monitor',
            }),
          },
          {
            path: 'admin/roles',
            ...page(admin.roles, 'RolesPage', { permission: 'security.manage' }),
          },
          {
            path: 'admin/absence-types',
            ...page(admin.types, 'AbsenceTypesPage', { permission: 'config.view' }),
          },
          {
            path: 'admin/calendars',
            ...page(admin.calendars, 'CalendarsPage', { permission: 'config.view' }),
          },
          {
            path: 'admin/processes',
            ...page(admin.processes, 'AdminProcessesPage', { permission: 'config.view' }),
          },
          { path: 'admin/audit', ...page(admin.audit, 'AuditPage', { permission: 'audit.view' }) },
          {
            path: 'admin/users',
            ...page(admin.users, 'UsersPage', { permission: 'users.manage' }),
          },
          { path: 'time', ...page(time, 'TimePage', { permission: 'time.self' }) },
          { path: 'time/week', ...page(time2.week, 'WeekPage', { permission: 'time.self' }) },
          {
            path: 'time/history',
            ...page(time2.history, 'HistoryPage', { permission: 'time.self' }),
          },
          {
            path: 'time/team',
            ...page(time2.team, 'TeamTimePage', { permission: 'time.view_team' }),
          },
          {
            path: 'hr/time/periods',
            ...page(time2.periods, 'PeriodsPage', { permission: 'time.reopen' }),
          },
          { path: 'absence', ...page(abs.home, 'AbsencePage', { permission: 'absence.self' }) },
          {
            path: 'absence/new',
            ...page(abs.request, 'RequestPage', { permission: 'absence.self' }),
          },
          {
            path: 'absence/loa/new',
            ...page(abs.loa, 'LoaPage', { permission: 'absence.self' }),
          },
          {
            path: 'absence/team',
            ...page(abs.team, 'TeamAbsencePage', { permission: 'absence.view_team' }),
          },
          {
            path: 'hr/absence',
            ...page(abs.hr, 'HrAbsencePage', { permission: 'absence.manage' }),
          },
          {
            path: 'compensation',
            ...page(() => import('@/features/pay/CompensationPage'), 'CompensationPage', {
              permission: 'comp.self',
            }),
          },
          {
            path: 'pay',
            ...page(() => import('@/features/pay/PayslipsPage'), 'PayslipsPage', {
              permission: 'pay.self',
            }),
          },
          {
            path: 'pay/bank',
            ...page(() => import('@/features/pay/BankPage'), 'BankPage', {
              permission: 'pay.self',
            }),
          },
          {
            path: 'hr/compensation',
            ...page(() => import('@/features/pay/HrLookupPage'), 'HrLookupPage', {
              permission: 'comp.view',
            }),
          },
          {
            path: 'hr/compensation/:id',
            ...page(() => import('@/features/pay/HrCompensationPage'), 'HrCompensationPage', {
              permission: 'comp.view',
            }),
          },
          {
            path: 'hr/payroll/:id',
            ...page(() => import('@/features/pay/PayslipsPage'), 'HrPayrollPage', {
              permission: 'pay.view',
            }),
          },
          {
            path: 'learning',
            ...page(() => import('@/features/learning/LearningPage'), 'LearningPage', {
              permission: 'learning.self',
            }),
          },
          {
            path: 'team/learning',
            ...page(() => import('@/features/learning/TeamLearningPage'), 'TeamLearningPage', {
              permission: 'learning.view_team',
            }),
          },
          {
            path: 'hr/learning',
            ...page(() => import('@/features/learning/HrLearningPage'), 'HrLearningPage', {
              permission: 'learning.manage',
            }),
          },
          {
            path: 'performance',
            ...page(() => import('@/features/performance/PerformancePage'), 'PerformancePage', {
              permission: 'performance.self',
            }),
          },
          {
            path: 'team/performance',
            ...page(
              () => import('@/features/performance/TeamPerformancePage'),
              'TeamPerformancePage',
              { permission: 'performance.team' },
            ),
          },
          {
            path: 'hr/performance',
            ...page(() => import('@/features/performance/HrPerformancePage'), 'HrPerformancePage', {
              permission: 'performance.manage',
            }),
          },
          {
            path: 'jobs',
            ...page(() => import('@/features/recruiting/JobsPage'), 'JobsPage', {
              permission: 'jobs.view',
            }),
          },
          {
            path: 'recruiting',
            ...page(() => import('@/features/recruiting/RecruitingPage'), 'RecruitingPage', {
              permission: 'recruiting.use',
            }),
          },
          {
            path: 'insights',
            ...page(() => import('@/features/insights/InsightsPage'), 'InsightsPage', {
              anyOf: ['insights.people', 'insights.system'],
            }),
          },
          { path: '403', element: <ForbiddenPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
