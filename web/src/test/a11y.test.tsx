// Accessibility smoke tests (PLAN F1 done check g): axe-core on key screens, light and dark.
// jsdom does not load the Tailwind CSS, so colour contrast is covered separately by contrast.test.ts
// (token pairs). Here axe checks structure: names, roles, labels, landmarks, headings, ARIA.
import axe from 'axe-core'
import { cleanup, render, waitFor } from '@testing-library/react'
import { Suspense, type ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '@/lib/i18n'
import { RoleViewProvider } from '@/lib/roleView'
import { ThemeProvider } from '@/lib/theme'
import { findUser, permissionsFor } from '@/mocks/data'

const user = findUser('admin.mgr')!
const card = {
  id: 7,
  displayName: 'Ana Ruiz',
  jobTitle: 'Software Engineer',
  orgId: 3,
  orgName: 'Backend',
  locationName: 'Madrid',
  workEmail: 'ana.ruiz@peoplehub.test',
  managerId: 5,
  managerName: 'Marta Ruiz',
  status: 'Active',
}
const task = {
  id: 6,
  instanceId: 5,
  definitionKey: 'hcm.change_job',
  definitionNameEn: 'Change job',
  definitionNameEs: 'Cambio de puesto',
  stepOrder: 1,
  stepNameEn: 'Manager approval',
  stepNameEs: 'Aprobación del responsable',
  kind: 'Approval',
  status: 'Pending',
  subjectEmployeeId: 7,
  subjectName: 'Ana Ruiz',
  initiatedBy: 9,
  initiatorName: 'Andrea Santos',
  assignedToEmployeeId: 5,
  assignedRoleKey: null,
  delegatedFromEmployeeId: null,
  effectiveDate: '2026-11-15',
  createdAt: '2026-10-30T10:00:00Z',
  dueAt: '2026-11-02T10:00:00Z',
  actedAt: null,
  comment: null,
}
const ok = (data: unknown) => ({
  data,
  isPending: false,
  isError: false,
  isFetching: false,
  dataUpdatedAt: Date.now(),
  refetch: vi.fn(),
})
const timeEntry = {
  id: 11,
  employeeId: 7,
  workDate: '2026-10-30',
  checkInAt: '2026-10-30T08:00:00Z',
  checkOutAt: '2026-10-30T16:00:00Z',
  source: 'Web',
  breakMinutes: 30,
  workedMinutes: 450,
  note: null,
  manualReason: null,
  status: 'Draft',
  editable: true,
}
const openEntry = {
  ...timeEntry,
  id: 12,
  workDate: '2026-10-31',
  checkInAt: '2026-10-31T08:00:00Z',
  checkOutAt: null,
  workedMinutes: 0,
}
const balance = {
  absenceTypeId: 1,
  code: 'ANNUAL',
  nameEn: 'Annual leave',
  nameEs: 'Vacaciones',
  colorToken: 'brand',
  entitlement: 22,
  taken: 5,
  pending: 2,
  available: 15,
  allowNegative: false,
}
const attachment = {
  id: 5,
  fileName: 'medical-note.pdf',
  contentType: 'application/pdf',
  sizeBytes: 20480,
  uploadedAt: '2026-10-30T09:00:00Z',
}
const loa = {
  id: 3,
  employeeId: 8,
  employeeName: 'Luis Ortega',
  loaTypeId: 1,
  typeCode: 'MEDICAL',
  typeNameEn: 'Medical leave',
  typeNameEs: 'Baja médica',
  startDate: '2026-11-02',
  expectedEndDate: '2026-11-20',
  actualReturnDate: null,
  reason: 'Surgery',
  status: 'Active',
  processId: 40,
  requiresAttachment: true,
  attachments: [attachment],
}
const compRow = {
  id: 1,
  baseSalary: 60000,
  currency: 'EUR',
  payFrequency: 'Annual',
  grade: 'G5',
  effectiveFrom: '2025-01-01',
  effectiveTo: null,
  reasonCode: 'Hire',
}
const compSummary = {
  employeeId: 7,
  name: 'Ana Ruiz',
  current: compRow,
  upcoming: {
    ...compRow,
    id: 2,
    baseSalary: 63000,
    effectiveFrom: '2026-12-01',
    reasonCode: 'Merit',
  },
  bonuses: [
    {
      id: 1,
      planCode: 'ANN',
      planName: 'Annual bonus',
      year: 2026,
      targetAmount: 6000,
      awardedAmount: null,
      status: 'Target',
      paidDate: null,
    },
  ],
  totalRewards: 72000,
  currency: 'EUR',
}
const compHistory = [compRow]
const rewards = [
  {
    category: 'BaseSalary',
    nameEn: 'Base salary',
    nameEs: 'Salario base',
    annualValue: 60000,
    currency: 'EUR',
    isEmployerCost: false,
  },
  {
    category: 'Bonus',
    nameEn: 'Bonus target',
    nameEs: 'Bonus objetivo',
    annualValue: 6000,
    currency: 'EUR',
    isEmployerCost: false,
  },
  {
    category: 'Benefit',
    nameEn: 'Health insurance',
    nameEs: 'Seguro médico',
    annualValue: 2400,
    currency: 'EUR',
    isEmployerCost: true,
  },
]
const payslip = {
  id: 1,
  periodYear: 2026,
  periodMonth: 9,
  gross: 5000,
  incomeTax: 900,
  socialSecurity: 320,
  net: 3780,
  currency: 'EUR',
  issuedAt: '2026-09-28T10:00:00Z',
  fileName: 'payslip-2026-09.pdf',
}
const bankAccount = {
  id: 1,
  bankName: 'Banco Test',
  accountHolder: 'Ana Ruiz',
  iban: 'ES9121000418450200051332',
  maskedIban: 'ES** **** **** 1332',
  status: 'Active',
  validFrom: '2025-01-01',
  validTo: null,
  processId: null,
}
const courseAssignment = {
  id: 1,
  employeeId: 7,
  courseId: 1,
  courseCode: 'SEC-101',
  titleEn: 'Security basics',
  titleEs: 'Seguridad básica',
  durationMinutes: 90,
  mandatory: true,
  contentUrl: 'https://example.test/course',
  assignedOn: '2026-10-01',
  dueDate: '2026-10-20',
  status: 'Assigned',
  overdue: true,
  completedOn: null,
  score: null,
}
const course = {
  id: 1,
  code: 'SEC-101',
  titleEn: 'Security basics',
  titleEs: 'Seguridad básica',
  descriptionEn: null,
  descriptionEs: null,
  durationMinutes: 90,
  isMandatoryDefault: true,
  contentUrl: null,
  isActive: true,
}
const cycle = {
  id: 1,
  name: '2026 annual review',
  year: 2026,
  startDate: '2026-10-01',
  selfDue: '2026-11-15',
  managerDue: '2026-12-15',
  status: 'Open',
}
const review = {
  id: 1,
  cycleId: 1,
  cycleName: '2026 annual review',
  cycleStatus: 'Open',
  selfDue: '2026-11-15',
  managerDue: '2026-12-15',
  employeeId: 7,
  employeeName: 'Ana Ruiz',
  reviewerId: 5,
  reviewerName: 'Marta Ruiz',
  status: 'NotStarted',
  selfComments: null,
  managerComments: null,
  overallRating: null,
  sharedAt: null,
  goals: [
    {
      id: 1,
      title: 'Ship the API',
      description: null,
      weightPct: 60,
      selfRating: null,
      managerRating: null,
    },
    {
      id: 2,
      title: 'Mentor a junior',
      description: 'Weekly sessions',
      weightPct: 40,
      selfRating: 4,
      managerRating: null,
    },
  ],
  canEditSelf: true,
  canEditManager: false,
  canShare: false,
}
const count = (key: string, value: number) => ({ key, labelEn: key, labelEs: key, value })
const insights = {
  people: 40,
  active: 38,
  onLeave: 2,
  headcountByOrg: [count('Backend', 12), count('Sales', 8)],
  hiresByMonth: [count('2026-09', 2), count('2026-10', 1)],
  absenceDaysByMonth: [count('2026-09', 14), count('2026-10', 9)],
  outToday: 3,
  pendingAbsenceRequests: 4,
  timeCompliance: [{ weekStart: '2026-10-19', expected: 38, submitted: 30, approved: 25 }],
  learningByStatus: [count('Assigned', 10), count('InProgress', 5), count('Completed', 20)],
  overdueMandatoryByCourse: [count('Security basics', 3)],
  reviewCycle: '2026 annual review',
  reviewsByStatus: [count('NotStarted', 10), count('Shared', 5)],
  requisitionsByStatus: [count('Open', 2)],
  applicationsByStage: [count('Applied', 5), count('Interview', 2)],
}
const absenceTask = {
  ...task,
  id: 9,
  instanceId: 41,
  definitionKey: 'absence.time_off',
  definitionNameEn: 'Time off',
  definitionNameEs: 'Ausencia',
  subjectName: 'Ana Ruiz',
}
const idle = {
  data: undefined,
  isPending: true,
  isError: false,
  isFetching: true,
  refetch: vi.fn(),
}
const mutation = { mutate: vi.fn(), isPending: false, isError: false, error: null }

const fixtures: Record<string, unknown> = {
  useInboxCount: ok({ pendingTasks: 2, unreadNotifications: 1 }),
  useTasks: ok([task, absenceTask]),
  useTimeToday: ok({
    workDate: '2026-10-31',
    timeZone: 'Europe/Madrid',
    serverNow: '2026-10-31T10:00:00Z',
    open: openEntry,
    entries: [timeEntry, openEntry],
    workedMinutesToday: 0,
    workedMinutesWeek: 450,
  }),
  useTimeEntries: ok([timeEntry]),
  useTimesheet: ok({
    weekStart: '2026-10-26',
    status: 'Draft',
    totalMinutes: 450,
    days: [
      { date: '2026-10-26', minutes: 0 },
      { date: '2026-10-27', minutes: 0 },
      { date: '2026-10-28', minutes: 0 },
      { date: '2026-10-29', minutes: 0 },
      { date: '2026-10-30', minutes: 450 },
      { date: '2026-10-31', minutes: 0 },
      { date: '2026-11-01', minutes: 0 },
    ],
    entries: [timeEntry],
    locked: false,
    canSubmit: true,
    processId: null,
    submittedAt: null,
  }),
  useTeamTimesheets: ok([
    {
      employeeId: 7,
      name: 'Ana Ruiz',
      jobTitle: 'Software Engineer',
      status: 'Submitted',
      totalMinutes: 2400,
      taskId: 6,
    },
    {
      employeeId: 8,
      name: 'Luis Ortega',
      jobTitle: null,
      status: 'Draft',
      totalMinutes: 600,
      taskId: null,
    },
  ]),
  useTimePeriods: ok([
    { year: 2026, month: 10, locked: false, locksOn: '2026-11-05', reopenedUntil: null },
    { year: 2026, month: 9, locked: true, locksOn: '2026-10-05', reopenedUntil: null },
  ]),
  useRequestableTypes: ok({
    absenceTypes: [
      {
        id: 1,
        code: 'ANNUAL',
        nameEn: 'Annual leave',
        nameEs: 'Vacaciones',
        unit: 'Days',
        annualEntitlement: 22,
        allowNegative: false,
        requiresApproval: true,
        requiresAttachment: false,
        colorToken: 'brand',
      },
    ],
    loaTypes: [
      {
        id: 1,
        code: 'MEDICAL',
        nameEn: 'Medical leave',
        nameEs: 'Baja médica',
        requiresAttachment: true,
      },
    ],
  }),
  useBalances: ok([balance]),
  useAbsenceRequests: ok([
    {
      id: 21,
      employeeId: 7,
      absenceTypeId: 1,
      typeCode: 'ANNUAL',
      typeNameEn: 'Annual leave',
      typeNameEs: 'Vacaciones',
      colorToken: 'brand',
      startDate: '2026-12-21',
      endDate: '2026-12-23',
      startHalf: false,
      endHalf: true,
      days: 2.5,
      comment: null,
      status: 'Pending',
      processId: 41,
      canCancel: true,
      attachments: [],
    },
  ]),
  useAbsencePreview: ok({
    days: 3,
    balanceBefore: 15,
    balanceAfter: 12,
    allowNegative: false,
    exceeds: false,
    holidays: ['2026-12-25'],
  }),
  useTeamCalendar: ok([
    {
      employeeId: 7,
      name: 'Ana Ruiz',
      jobTitle: 'Software Engineer',
      items: [
        {
          kind: 'TimeOff',
          typeCode: 'ANNUAL',
          nameEn: 'Annual leave',
          nameEs: 'Vacaciones',
          colorToken: 'brand',
          startDate: '2026-10-28',
          endDate: '2026-10-30',
          startHalf: false,
          endHalf: true,
          status: 'Approved',
        },
        {
          kind: 'Leave',
          typeCode: null,
          nameEn: null,
          nameEs: null,
          colorToken: 'muted',
          startDate: '2026-10-05',
          endDate: '2026-10-07',
          startHalf: false,
          endHalf: false,
          status: 'Pending',
        },
      ],
    },
  ]),
  useLeaves: ok([loa]),
  useCompSummary: ok(compSummary),
  useCompHistory: ok(compHistory),
  useRewards: ok(rewards),
  useEmployeeComp: ok({ summary: compSummary, history: compHistory, rewards }),
  usePayslips: ok([payslip]),
  useBankAccounts: ok({
    active: bankAccount,
    pending: {
      ...bankAccount,
      id: 2,
      status: 'PendingApproval',
      maskedIban: 'ES** **** **** 9999',
    },
    history: [{ ...bankAccount, id: 1, status: 'Replaced', validTo: '2026-01-01' }],
  }),
  usePayMutations: { changeBank: mutation, changeComp: mutation },
  useMyCourses: ok([courseAssignment, { ...courseAssignment, id: 2, status: 'InProgress' }]),
  useTeamLearning: ok([
    {
      employeeId: 7,
      name: 'Ana Ruiz',
      assigned: 3,
      inProgress: 1,
      completed: 1,
      overdue: 1,
      open: [courseAssignment],
    },
  ]),
  useCourseCatalog: ok([course]),
  useLearningMutations: {
    start: mutation,
    complete: mutation,
    saveCourse: mutation,
    assign: mutation,
  },
  useCycles: ok([cycle]),
  useMyReview: ok(review),
  useTeamReviews: ok([
    { ...review, canEditSelf: false, canEditManager: true, status: 'SelfSubmitted' },
  ]),
  usePerformanceMutations: {
    saveSelf: mutation,
    saveManager: mutation,
    share: mutation,
    openCycle: mutation,
    closeCycle: mutation,
  },
  useJobs: ok([
    {
      id: 1,
      title: 'Senior Engineer',
      orgName: 'Backend',
      description: 'Build things.',
      postedOn: '2026-10-01',
      closingDate: '2026-11-30',
      openings: 2,
      applied: false,
      isMine: false,
    },
  ]),
  useRequisitions: ok([
    {
      id: 4,
      positionId: 9,
      positionTitle: 'Senior Engineer',
      orgId: 3,
      orgName: 'Backend',
      hiringManagerId: 5,
      hiringManagerName: 'Marta Ruiz',
      openings: 2,
      status: 'Draft',
      isInternalPosting: true,
      postedOn: null,
      closingDate: null,
      description: null,
      processId: null,
      applications: 0,
    },
  ]),
  useApplications: ok([]),
  useRecruitingMutations: {
    apply: mutation,
    saveRequisition: mutation,
    submitRequisition: mutation,
    moveStage: mutation,
    hire: mutation,
    addCandidate: mutation,
  },
  useLookups: ok({ orgs: [], positions: [], jobProfiles: [], costCenters: [], locations: [] }),
  useInsights: ok(insights),
  useUsage: ok({
    activeUsers: 40,
    lockedUsers: 1,
    pendingTasks: 7,
    processes: [
      {
        key: 'time.timesheet',
        labelEn: 'Timesheet',
        labelEs: 'Hoja de horas',
        inProgress: 2,
        completed: 9,
        denied: 0,
        cancelled: 1,
      },
    ],
    auditLast30DaysByEntity: [
      { key: 'Employee', labelEn: 'Employee', labelEs: 'Empleado', value: 12 },
    ],
  }),
  useTimeMutations: {
    checkIn: mutation,
    checkOut: mutation,
    add: mutation,
    update: mutation,
    remove: mutation,
    submit: mutation,
    reopen: mutation,
  },
  useAbsenceMutations: {
    request: mutation,
    cancel: mutation,
    createLeave: mutation,
    returnFromLeave: mutation,
    adjust: mutation,
    upload: mutation,
    removeFile: mutation,
  },
  useNotifications: ok([]),
  useProcesses: ok([]),
  useEmployee: ok({
    card,
    asOf: '2026-10-31',
    job: {
      employeeNumber: 'E-007',
      hireDate: '2024-01-15',
      terminationDate: null,
      positionId: 1,
      positionCode: 'ENG-01',
      costCenterName: 'R&D',
      workerType: 'Employee',
      fte: 1,
      effectiveFrom: '2024-01-15',
      reasonCode: 'Hire',
    },
    private: {
      legalFirstName: 'Ana',
      legalLastName: 'Ruiz',
      birthDate: '1990-05-01',
      personalPhone: '600000000',
    },
    can: { viewJob: true, viewPrivate: true, editContact: true, changeJob: true, terminate: true },
  }),
  useReports: ok([card]),
  useAssignments: ok([
    {
      id: 1,
      effectiveFrom: '2024-01-15',
      effectiveTo: null,
      reasonCode: 'Hire',
      jobTitle: 'Software Engineer',
      orgName: 'Backend',
      managerName: 'Marta Ruiz',
      locationName: 'Madrid',
      costCenterName: 'R&D',
      fte: 1,
      isCurrent: true,
      isFuture: false,
    },
  ]),
  useDependents: ok([
    {
      id: 1,
      firstName: 'Leo',
      lastName: 'Ruiz',
      relationship: 'Child',
      birthDate: '2018-03-02',
      isBeneficiary: true,
    },
  ]),
  useAdminRoles: ok([
    {
      key: 'Employee',
      nameEn: 'Employee',
      nameEs: 'Empleado',
      permissions: [
        { key: 'inbox.use', module: 'inbox', description: 'Use the inbox', scope: 'Self' },
      ],
    },
    {
      key: 'Hr',
      nameEn: 'HR',
      nameEs: 'RR. HH.',
      permissions: [
        { key: 'inbox.use', module: 'inbox', description: 'Use the inbox', scope: 'Self' },
      ],
    },
  ]),
  useOrgs: ok([
    {
      id: 3,
      code: 'BE',
      name: 'Backend',
      parentOrgId: null,
      memberCount: 4,
      leadId: 5,
      leadName: 'Marta Ruiz',
    },
  ]),
  useUserRoles: ok([]),
  useEmployees: ok({ items: [], total: 0 }),
  useMarkRead: { one: mutation, all: mutation },
  useDependentMutations: { create: mutation, update: mutation, remove: mutation },
  useUserRoleMutations: { grant: mutation, revoke: mutation },
}

vi.mock('@/api/queries', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  const isMutation = (name: string) => /Action$|Mutations?$|^useCancelProcess$/.test(name)
  return Object.fromEntries(
    Object.keys(actual).map((name) => [
      name,
      () => (name in fixtures ? fixtures[name] : isMutation(name) ? mutation : idle),
    ]),
  )
})
vi.mock('@/lib/auth/useMe', () => ({
  useMeContext: () => ({
    data: {
      employee: {
        id: 5,
        displayName: user.displayName,
        jobTitle: user.jobTitle,
        orgName: user.orgName,
        photoUrl: null,
      },
      roles: user.roles,
      permissions: permissionsFor(user),
      pendingTasksCount: 2,
      locale: 'en',
      theme: 'system',
    },
  }),
}))

async function expectNoSeriousViolations(
  path: string,
  route: string,
  element: ReactElement,
  theme: 'light' | 'dark',
) {
  document.documentElement.setAttribute('data-theme', theme)
  render(
    <ThemeProvider>
      <RoleViewProvider employeeId="5" roles={user.roles}>
        <Suspense fallback={<p>loading</p>}>
          <MemoryRouter initialEntries={[path]}>
            <main>
              <Routes>
                <Route path={route} element={element} />
              </Routes>
            </main>
          </MemoryRouter>
        </Suspense>
      </RoleViewProvider>
    </ThemeProvider>,
  )
  await waitFor(() => expect(document.querySelector('h1')).not.toBeNull(), { timeout: 10000 })
  const results = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } })
  expect(results.passes.length).toBeGreaterThan(10) // axe really ran
  const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(
    bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.html.slice(0, 80)).join(' | ')}`),
  ).toEqual([])
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})
afterEach(cleanup)

describe.each(['light', 'dark'] as const)(
  'axe: no serious or critical issues (%s theme)',
  (theme) => {
    it('Home', async () => {
      const { HomePage } = await import('@/features/home/HomePage')
      await expectNoSeriousViolations('/', '/', <HomePage />, theme)
    })
    it('Inbox', async () => {
      const { InboxPage } = await import('@/features/inbox/InboxPage')
      await expectNoSeriousViolations('/inbox', '/inbox', <InboxPage />, theme)
    })
    it('Profile', async () => {
      const { MePage } = await import('@/features/people/ProfilePage')
      await expectNoSeriousViolations('/me', '/me', <MePage />, theme)
    })
    it('Admin roles', async () => {
      const { RolesPage } = await import('@/features/admin/RolesPage')
      await expectNoSeriousViolations('/admin/roles', '/admin/roles', <RolesPage />, theme)
    })
    it('Time (punch card)', async () => {
      const { TimePage } = await import('@/features/time/TimePage')
      await expectNoSeriousViolations('/time', '/time', <TimePage />, theme)
    })
    it('Weekly timesheet', async () => {
      const { WeekPage } = await import('@/features/time/WeekPage')
      await expectNoSeriousViolations('/time/week', '/time/week', <WeekPage />, theme)
    })
    it('Time history', async () => {
      const { HistoryPage } = await import('@/features/time/HistoryPage')
      await expectNoSeriousViolations('/time/history', '/time/history', <HistoryPage />, theme)
    })
    it('Team timesheets', async () => {
      const { TeamTimePage } = await import('@/features/time/TeamTimePage')
      await expectNoSeriousViolations('/time/team', '/time/team', <TeamTimePage />, theme)
    })
    it('Time periods (HR)', async () => {
      const { PeriodsPage } = await import('@/features/time/PeriodsPage')
      await expectNoSeriousViolations(
        '/hr/time/periods',
        '/hr/time/periods',
        <PeriodsPage />,
        theme,
      )
    })
    it('Absence (balances and requests)', async () => {
      const { AbsencePage } = await import('@/features/absence/AbsencePage')
      await expectNoSeriousViolations('/absence', '/absence', <AbsencePage />, theme)
    })
    it('Request time off', async () => {
      const { RequestPage } = await import('@/features/absence/RequestPage')
      await expectNoSeriousViolations('/absence/new', '/absence/new', <RequestPage />, theme)
    })
    it('Leave of absence', async () => {
      const { LoaPage } = await import('@/features/absence/LoaPage')
      await expectNoSeriousViolations('/absence/loa/new', '/absence/loa/new', <LoaPage />, theme)
    })
    it('Team absence (calendar and pending)', async () => {
      const { TeamAbsencePage } = await import('@/features/absence/TeamAbsencePage')
      await expectNoSeriousViolations('/absence/team', '/absence/team', <TeamAbsencePage />, theme)
    })
    it('HR absence', async () => {
      const { HrAbsencePage } = await import('@/features/absence/HrAbsencePage')
      await expectNoSeriousViolations('/hr/absence', '/hr/absence', <HrAbsencePage />, theme)
    })
    it('Compensation (Total Rewards)', async () => {
      const { CompensationPage } = await import('@/features/pay/CompensationPage')
      await expectNoSeriousViolations('/compensation', '/compensation', <CompensationPage />, theme)
    })
    it('Payslips', async () => {
      const { PayslipsPage } = await import('@/features/pay/PayslipsPage')
      await expectNoSeriousViolations('/pay', '/pay', <PayslipsPage />, theme)
    })
    it('Bank account', async () => {
      const { BankPage } = await import('@/features/pay/BankPage')
      await expectNoSeriousViolations('/pay/bank', '/pay/bank', <BankPage />, theme)
    })
    it('HR compensation of a person', async () => {
      const { HrCompensationPage } = await import('@/features/pay/HrCompensationPage')
      await expectNoSeriousViolations(
        '/hr/compensation/7',
        '/hr/compensation/:id',
        <HrCompensationPage />,
        theme,
      )
    })
    it('HR payroll of a person', async () => {
      const { HrPayrollPage } = await import('@/features/pay/PayslipsPage')
      await expectNoSeriousViolations('/hr/payroll/7', '/hr/payroll/:id', <HrPayrollPage />, theme)
    })
    it('Learning', async () => {
      const { LearningPage } = await import('@/features/learning/LearningPage')
      await expectNoSeriousViolations('/learning', '/learning', <LearningPage />, theme)
    })
    it('Team learning', async () => {
      const { TeamLearningPage } = await import('@/features/learning/TeamLearningPage')
      await expectNoSeriousViolations(
        '/team/learning',
        '/team/learning',
        <TeamLearningPage />,
        theme,
      )
    })
    it('HR learning catalog', async () => {
      const { HrLearningPage } = await import('@/features/learning/HrLearningPage')
      await expectNoSeriousViolations('/hr/learning', '/hr/learning', <HrLearningPage />, theme)
    })
    it('Performance (self review form)', async () => {
      const { PerformancePage } = await import('@/features/performance/PerformancePage')
      await expectNoSeriousViolations('/performance', '/performance', <PerformancePage />, theme)
    })
    it('Team reviews', async () => {
      const { TeamPerformancePage } = await import('@/features/performance/TeamPerformancePage')
      await expectNoSeriousViolations(
        '/team/performance',
        '/team/performance',
        <TeamPerformancePage />,
        theme,
      )
    })
    it('HR review cycles', async () => {
      const { HrPerformancePage } = await import('@/features/performance/HrPerformancePage')
      await expectNoSeriousViolations(
        '/hr/performance',
        '/hr/performance',
        <HrPerformancePage />,
        theme,
      )
    })
    it('Internal jobs', async () => {
      const { JobsPage } = await import('@/features/recruiting/JobsPage')
      await expectNoSeriousViolations('/jobs', '/jobs', <JobsPage />, theme)
    })
    it('Recruiting', async () => {
      const { RecruitingPage } = await import('@/features/recruiting/RecruitingPage')
      await expectNoSeriousViolations('/recruiting', '/recruiting', <RecruitingPage />, theme)
    })
    it('Insights (people and usage, charts with tables)', async () => {
      const { InsightsPage } = await import('@/features/insights/InsightsPage')
      await expectNoSeriousViolations('/insights', '/insights', <InsightsPage />, theme)
    })
  },
)
