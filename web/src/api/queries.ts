import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { call, client } from './client'
import type {
  AbsenceType,
  ApplicationStage,
  AssignCoursesInput,
  BankChangeInput,
  CandidateInput,
  CompChangeInput,
  CourseInput,
  CycleInput,
  HireCandidateInput,
  ManagerReviewInput,
  RequisitionInput,
  SelfReviewInput,
  BpAction,
  AbsenceRequestInput,
  BalanceAdjustInput,
  ChangeJobInput,
  DependentInput,
  GrantRoleInput,
  HireInput,
  Holiday,
  InstanceStatus,
  LoaInput,
  LoaStatus,
  LoaType,
  TerminateInput,
  TimeEntryInput,
  TimeSource,
} from './types'

/* ------------------------------------------------------------------ inbox */

export const useInboxCount = (enabled = true) =>
  useQuery({
    queryKey: ['count'],
    queryFn: () => call(client.GET('/api/v1/tasks/count')),
    enabled,
    refetchInterval: 60_000,
  })

export const useTasks = (archive: boolean) =>
  useQuery({
    queryKey: ['tasks', archive ? 'archive' : 'pending'],
    queryFn: () =>
      call(
        client.GET('/api/v1/tasks', {
          params: { query: archive ? { status: 'Archive' } : {} },
        }),
      ),
  })

export const useTaskDetail = (id: number | null) =>
  useQuery({
    queryKey: ['task', id],
    queryFn: () => call(client.GET('/api/v1/tasks/{id}', { params: { path: { id: id! } } })),
    enabled: id !== null,
  })

export const useProcessDetail = (id: number | null) =>
  useQuery({
    queryKey: ['process', id],
    queryFn: () => call(client.GET('/api/v1/processes/{id}', { params: { path: { id: id! } } })),
    enabled: id !== null,
  })

export const useProcesses = (mine: boolean, status?: InstanceStatus) =>
  useQuery({
    queryKey: ['processes', mine, status ?? 'all'],
    queryFn: () => call(client.GET('/api/v1/processes', { params: { query: { mine, status } } })),
  })

export const useNotifications = () =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () => call(client.GET('/api/v1/notifications')),
  })

/** Invalidate everything a task/process change can affect. */
function useInvalidateWork() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      [
        'tasks',
        'task',
        'count',
        'processes',
        'process',
        'notifications',
        'employees',
        'employee',
        'assignments',
        'time',
        'absence',
        'pay',
        'comp',
        'performance',
        'recruiting',
        'jobs',
        'learning',
        'insights',
      ].map((k) => qc.invalidateQueries({ queryKey: [k] })),
    )
}

export function useTaskAction() {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: ({ id, action, comment }: { id: number; action: BpAction; comment?: string }) => {
      const body = { comment: comment || null }
      const params = { params: { path: { id } }, body }
      switch (action) {
        case 'Approve':
          return call(client.POST('/api/v1/tasks/{id}/approve', params))
        case 'Deny':
          return call(client.POST('/api/v1/tasks/{id}/deny', params))
        case 'SendBack':
          return call(client.POST('/api/v1/tasks/{id}/send-back', params))
        case 'Done':
          return call(client.POST('/api/v1/tasks/{id}/done', params))
      }
    },
    onSettled: invalidate,
  })
}

export function useBatchAction() {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (body: { taskIds: number[]; action: BpAction; comment?: string }) =>
      call(
        client.POST('/api/v1/tasks/batch', { body: { ...body, comment: body.comment || null } }),
      ),
    onSettled: invalidate,
  })
}

export function useReassignTask() {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: ({ id, employeeId }: { id: number; employeeId: number }) =>
      call(
        client.POST('/api/v1/tasks/{id}/reassign', {
          params: { path: { id } },
          body: { employeeId },
        }),
      ),
    onSettled: invalidate,
  })
}

export function useCancelProcess() {
  const invalidate = useInvalidateWork()
  return useMutation({
    mutationFn: (id: number) =>
      call(client.POST('/api/v1/processes/{id}/cancel', { params: { path: { id } } })),
    onSettled: invalidate,
  })
}

export function useMarkRead() {
  const qc = useQueryClient()
  const done = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['notifications'] }),
      qc.invalidateQueries({ queryKey: ['count'] }),
    ])
  return {
    one: useMutation({
      mutationFn: (id: number) =>
        call(client.POST('/api/v1/notifications/{id}/read', { params: { path: { id } } })),
      onSettled: done,
    }),
    all: useMutation({
      mutationFn: () => call(client.POST('/api/v1/notifications/read-all')),
      onSettled: done,
    }),
  }
}

export const useBpDefinitions = () =>
  useQuery({
    queryKey: ['bp', 'definitions'],
    queryFn: () => call(client.GET('/api/v1/bp/definitions')),
  })

/* ------------------------------------------------------------ delegations */

export const useDelegations = () =>
  useQuery({ queryKey: ['delegations'], queryFn: () => call(client.GET('/api/v1/delegations')) })

export function useDelegationMutations() {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries({ queryKey: ['delegations'] })
  return {
    create: useMutation({
      mutationFn: (body: {
        delegateId: number
        fromDate: string
        toDate: string
        definitionKey?: string | null
      }) => call(client.POST('/api/v1/delegations', { body })),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) =>
        call(client.DELETE('/api/v1/delegations/{id}', { params: { path: { id } } })),
      onSuccess: done,
    }),
  }
}

/* ------------------------------------------------------------------ people */

export interface EmployeeQuery {
  q?: string
  orgId?: number
  locationId?: number
  page?: number
  pageSize?: number
}

export const useEmployees = (query: EmployeeQuery, enabled = true) =>
  useQuery({
    queryKey: ['employees', query],
    queryFn: () => call(client.GET('/api/v1/employees', { params: { query } })),
    placeholderData: keepPreviousData,
    enabled,
  })

export const useEmployee = (id: number | null, asOf?: string) =>
  useQuery({
    enabled: id !== null,
    queryKey: ['employee', id, asOf ?? 'today'],
    queryFn: () =>
      call(
        client.GET('/api/v1/employees/{id}', {
          params: { path: { id: id! }, query: asOf ? { asOf } : {} },
        }),
      ),
  })

export const useAssignments = (id: number, enabled: boolean) =>
  useQuery({
    queryKey: ['assignments', id],
    queryFn: () =>
      call(client.GET('/api/v1/employees/{id}/assignments', { params: { path: { id } } })),
    enabled,
  })

/** Direct reports, or direct + indirect with the indirect flag. */
export const useReports = (id: number | undefined, indirect = false) =>
  useQuery({
    queryKey: ['reports', id, indirect],
    queryFn: () =>
      call(
        client.GET('/api/v1/employees/{id}/reports', {
          params: { path: { id: id! }, query: indirect ? { indirect: true } : {} } as {
            path: { id: number }
          },
        }),
      ),
    enabled: id !== undefined,
  })

export const useDependents = (id: number, enabled: boolean) =>
  useQuery({
    queryKey: ['dependents', id],
    queryFn: () =>
      call(client.GET('/api/v1/employees/{id}/dependents', { params: { path: { id } } })),
    enabled,
  })

export function useDependentMutations() {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries({ queryKey: ['dependents'] })
  return {
    create: useMutation({
      mutationFn: (body: DependentInput) => call(client.POST('/api/v1/me/dependents', { body })),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: number; body: DependentInput }) =>
        call(client.PUT('/api/v1/me/dependents/{id}', { params: { path: { id } }, body })),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) =>
        call(client.DELETE('/api/v1/me/dependents/{id}', { params: { path: { id } } })),
      onSuccess: done,
    }),
  }
}

export function useUpdateContact() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { preferredName?: string | null; personalPhone?: string | null }) =>
      call(client.PUT('/api/v1/me/contact', { body })),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['employee'] }),
        qc.invalidateQueries({ queryKey: ['me'] }),
      ]),
  })
}

export const useOrgs = () =>
  useQuery({
    queryKey: ['orgs'],
    queryFn: () => call(client.GET('/api/v1/orgs')),
    staleTime: 5 * 60_000,
  })

export const useLookups = () =>
  useQuery({
    queryKey: ['lookups'],
    queryFn: () => call(client.GET('/api/v1/lookups')),
    staleTime: 5 * 60_000,
  })

/* ---------------------------------------------------------- HCM processes */

export function useHcmMutations() {
  const invalidate = useInvalidateWork()
  return {
    hire: useMutation({
      mutationFn: (body: HireInput) => call(client.POST('/api/v1/employees/hire', { body })),
      onSuccess: invalidate,
    }),
    changeJob: useMutation({
      mutationFn: ({ id, body }: { id: number; body: ChangeJobInput }) =>
        call(client.POST('/api/v1/employees/{id}/change-job', { params: { path: { id } }, body })),
      onSuccess: invalidate,
    }),
    terminate: useMutation({
      mutationFn: ({ id, body }: { id: number; body: TerminateInput }) =>
        call(client.POST('/api/v1/employees/{id}/terminate', { params: { path: { id } }, body })),
      onSuccess: invalidate,
    }),
  }
}

/* ------------------------------------------------------------------- admin */

export const useAdminRoles = () =>
  useQuery({ queryKey: ['admin', 'roles'], queryFn: () => call(client.GET('/api/v1/admin/roles')) })

export const useUserRoles = (employeeId: number | null) =>
  useQuery({
    queryKey: ['admin', 'user-roles', employeeId],
    queryFn: () =>
      call(
        client.GET('/api/v1/admin/user-roles', { params: { query: { employeeId: employeeId! } } }),
      ),
    enabled: employeeId !== null,
  })

export function useUserRoleMutations() {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries({ queryKey: ['admin', 'user-roles'] })
  return {
    grant: useMutation({
      mutationFn: (body: GrantRoleInput) => call(client.POST('/api/v1/admin/user-roles', { body })),
      onSuccess: done,
    }),
    revoke: useMutation({
      mutationFn: (id: number) =>
        call(client.DELETE('/api/v1/admin/user-roles/{id}', { params: { path: { id } } })),
      onSuccess: done,
    }),
  }
}

export const useAbsenceTypes = () =>
  useQuery({
    queryKey: ['admin', 'absence-types'],
    queryFn: () => call(client.GET('/api/v1/admin/absence-types')),
  })

export const useLoaTypes = () =>
  useQuery({
    queryKey: ['admin', 'loa-types'],
    queryFn: () => call(client.GET('/api/v1/admin/loa-types')),
  })

export function useTypeMutations() {
  const qc = useQueryClient()
  const done = (k: string) => () => qc.invalidateQueries({ queryKey: ['admin', k] })
  return {
    saveAbsence: useMutation({
      mutationFn: (t: AbsenceType) =>
        t.id
          ? call(
              client.PUT('/api/v1/admin/absence-types/{id}', {
                params: { path: { id: t.id } },
                body: t,
              }),
            )
          : call(client.POST('/api/v1/admin/absence-types', { body: t })),
      onSuccess: done('absence-types'),
    }),
    saveLoa: useMutation({
      mutationFn: (t: LoaType) =>
        t.id
          ? call(
              client.PUT('/api/v1/admin/loa-types/{id}', {
                params: { path: { id: t.id } },
                body: t,
              }),
            )
          : call(client.POST('/api/v1/admin/loa-types', { body: t })),
      onSuccess: done('loa-types'),
    }),
  }
}

export const useCalendars = () =>
  useQuery({
    queryKey: ['admin', 'calendars'],
    queryFn: () => call(client.GET('/api/v1/admin/holiday-calendars')),
  })

export function useCalendarMutations() {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries({ queryKey: ['admin', 'calendars'] })
  return {
    create: useMutation({
      mutationFn: (body: { code: string; name: string; country: string }) =>
        call(client.POST('/api/v1/admin/holiday-calendars', { body })),
      onSuccess: done,
    }),
    saveHolidays: useMutation({
      mutationFn: ({ id, holidays }: { id: number; holidays: Holiday[] }) =>
        call(
          client.PUT('/api/v1/admin/holiday-calendars/{id}/holidays', {
            params: { path: { id } },
            body: holidays,
          }),
        ),
      onSuccess: done,
    }),
    assignLocation: useMutation({
      mutationFn: ({ locationId, calendarId }: { locationId: number; calendarId: number }) =>
        call(
          client.PUT('/api/v1/admin/locations/{id}/calendar', {
            params: { path: { id: locationId } },
            body: { calendarId },
          }),
        ),
      onSuccess: done,
    }),
  }
}

export interface AuditQuery {
  entity?: string
  entityId?: string
  actorId?: number
  page?: number
  pageSize?: number
}

export const useAudit = (query: AuditQuery) =>
  useQuery({
    queryKey: ['admin', 'audit', query],
    queryFn: () => call(client.GET('/api/v1/admin/audit', { params: { query } })),
    placeholderData: keepPreviousData,
  })

export const useUserAccounts = (q: string) =>
  useQuery({
    queryKey: ['admin', 'users', q],
    queryFn: () => call(client.GET('/api/v1/admin/users', { params: { query: q ? { q } : {} } })),
    placeholderData: keepPreviousData,
  })

export function useUserAccountMutations() {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries({ queryKey: ['admin', 'users'] })
  return {
    resetPassword: useMutation({
      mutationFn: (id: number) =>
        call(client.POST('/api/v1/admin/users/{id}/reset-password', { params: { path: { id } } })),
      onSuccess: done,
    }),
    unlock: useMutation({
      mutationFn: (id: number) =>
        call(client.POST('/api/v1/admin/users/{id}/unlock', { params: { path: { id } } })),
      onSuccess: done,
    }),
  }
}

/* -------------------------------------------------------------------- time */

export const useTimeToday = () =>
  useQuery({
    queryKey: ['time', 'today'],
    queryFn: () => call(client.GET('/api/v1/time/today')),
  })

export const useTimeEntries = (from: string, to: string, enabled = true) =>
  useQuery({
    queryKey: ['time', 'entries', from, to],
    queryFn: () => call(client.GET('/api/v1/time/entries', { params: { query: { from, to } } })),
    enabled,
  })

export const useTimesheet = (week: string) =>
  useQuery({
    queryKey: ['time', 'week', week],
    queryFn: () => call(client.GET('/api/v1/time/timesheets', { params: { query: { week } } })),
  })

export const useTeamTimesheets = (week: string) =>
  useQuery({
    queryKey: ['time', 'team', week],
    queryFn: () =>
      call(client.GET('/api/v1/time/team/timesheets', { params: { query: { week } } })),
  })

export const useTimePeriods = () =>
  useQuery({
    queryKey: ['time', 'periods'],
    queryFn: () => call(client.GET('/api/v1/time/periods')),
  })

export function useTimeMutations() {
  const qc = useQueryClient()
  const work = useInvalidateWork()
  const done = () => Promise.all([qc.invalidateQueries({ queryKey: ['time'] }), work()])
  return {
    checkIn: useMutation({
      mutationFn: (source: TimeSource) =>
        call(client.POST('/api/v1/time/check-in', { body: { source } })),
      onSettled: done,
    }),
    checkOut: useMutation({
      mutationFn: () => call(client.POST('/api/v1/time/check-out')),
      onSettled: done,
    }),
    add: useMutation({
      mutationFn: (body: TimeEntryInput) => call(client.POST('/api/v1/time/entries', { body })),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: number; body: TimeEntryInput }) =>
        call(client.PUT('/api/v1/time/entries/{id}', { params: { path: { id } }, body })),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) =>
        call(client.DELETE('/api/v1/time/entries/{id}', { params: { path: { id } } })),
      onSuccess: done,
    }),
    submit: useMutation({
      mutationFn: (week: string) =>
        call(client.POST('/api/v1/time/timesheets/{week}/submit', { params: { path: { week } } })),
      onSuccess: done,
    }),
    reopen: useMutation({
      mutationFn: ({
        year,
        month,
        until,
        reason,
      }: {
        year: number
        month: number
        until: string
        reason: string
      }) =>
        call(
          client.POST('/api/v1/time/periods/{year}/{month}/reopen', {
            params: { path: { year, month } },
            body: { until, reason },
          }),
        ),
      onSuccess: done,
    }),
  }
}

/* ----------------------------------------------------------------- absence */

export const useRequestableTypes = () =>
  useQuery({
    queryKey: ['absence', 'types'],
    queryFn: () => call(client.GET('/api/v1/absence/types')),
    staleTime: 5 * 60_000,
  })

export const useBalances = (year: number, employeeId?: number) =>
  useQuery({
    queryKey: ['absence', 'balances', year, employeeId ?? 'me'],
    queryFn: () =>
      call(client.GET('/api/v1/absence/balances', { params: { query: { year, employeeId } } })),
  })

export const useAbsenceRequests = (year: number) =>
  useQuery({
    queryKey: ['absence', 'requests', year],
    queryFn: () => call(client.GET('/api/v1/absence/requests', { params: { query: { year } } })),
  })

/** Live preview: runs only while the input is complete and valid. */
export const useAbsencePreview = (body: AbsenceRequestInput | null) =>
  useQuery({
    queryKey: ['absence', 'preview', body],
    queryFn: () => call(client.POST('/api/v1/absence/preview', { body: body! })),
    enabled: body !== null,
    retry: false,
  })

export const useTeamCalendar = (from: string, to: string, orgId?: number) =>
  useQuery({
    queryKey: ['absence', 'calendar', from, to, orgId ?? 'all'],
    queryFn: () =>
      call(client.GET('/api/v1/absence/team-calendar', { params: { query: { from, to, orgId } } })),
  })

export const useLeaves = (all: boolean, status?: LoaStatus, enabled = true) =>
  useQuery({
    queryKey: ['absence', 'loa', all, status ?? 'any'],
    queryFn: () => call(client.GET('/api/v1/absence/loa', { params: { query: { all, status } } })),
    enabled,
  })

export function useAbsenceMutations() {
  const qc = useQueryClient()
  const work = useInvalidateWork()
  const done = () => Promise.all([qc.invalidateQueries({ queryKey: ['absence'] }), work()])
  return {
    request: useMutation({
      mutationFn: (body: AbsenceRequestInput) =>
        call(client.POST('/api/v1/absence/requests', { body })),
      onSuccess: done,
    }),
    cancel: useMutation({
      mutationFn: (id: number) =>
        call(client.POST('/api/v1/absence/requests/{id}/cancel', { params: { path: { id } } })),
      onSuccess: done,
    }),
    createLeave: useMutation({
      mutationFn: (body: LoaInput) => call(client.POST('/api/v1/absence/loa', { body })),
      onSuccess: done,
    }),
    returnFromLeave: useMutation({
      mutationFn: ({ id, returnDate }: { id: number; returnDate: string }) =>
        call(
          client.POST('/api/v1/absence/loa/{id}/return', {
            params: { path: { id } },
            body: { returnDate },
          }),
        ),
      onSuccess: done,
    }),
    adjust: useMutation({
      mutationFn: (body: BalanceAdjustInput) =>
        call(client.POST('/api/v1/absence/balances/adjust', { body })),
      onSuccess: done,
    }),
    upload: useMutation({
      mutationFn: ({ kind, id, file }: { kind: 'request' | 'loa'; id: number; file: File }) => {
        const bodySerializer = () => {
          const fd = new FormData()
          fd.append('file', file)
          return fd
        }
        const body = { file: file as unknown as string }
        return kind === 'loa'
          ? call(
              client.POST('/api/v1/absence/loa/{id}/attachments', {
                params: { path: { id } },
                body,
                bodySerializer,
              }),
            )
          : call(
              client.POST('/api/v1/absence/requests/{id}/attachments', {
                params: { path: { id } },
                body,
                bodySerializer,
              }),
            )
      },
      onSettled: done,
    }),
    removeFile: useMutation({
      mutationFn: (id: number) =>
        call(client.DELETE('/api/v1/attachments/{id}', { params: { path: { id } } })),
      onSuccess: done,
    }),
  }
}

/* ------------------------------------------------- compensation and payroll */

export const useCompSummary = () =>
  useQuery({
    queryKey: ['comp', 'me'],
    queryFn: () => call(client.GET('/api/v1/compensation/me')),
  })

export const useCompHistory = () =>
  useQuery({
    queryKey: ['comp', 'history'],
    queryFn: () => call(client.GET('/api/v1/compensation/me/history')),
  })

export const useRewards = (year: number) =>
  useQuery({
    queryKey: ['comp', 'rewards', year],
    queryFn: () =>
      call(client.GET('/api/v1/compensation/me/rewards', { params: { query: { year } } })),
  })

export const useEmployeeComp = (employeeId: number) =>
  useQuery({
    queryKey: ['comp', 'employee', employeeId],
    queryFn: () =>
      call(client.GET('/api/v1/compensation/{employeeId}', { params: { path: { employeeId } } })),
  })

export const usePayslips = (year: number, employeeId?: number) =>
  useQuery({
    queryKey: ['pay', 'payslips', year, employeeId ?? 'me'],
    queryFn: () =>
      call(client.GET('/api/v1/payslips', { params: { query: { year, employeeId } } })),
  })

export const useBankAccounts = (employeeId?: number) =>
  useQuery({
    queryKey: ['pay', 'bank', employeeId ?? 'me'],
    queryFn: () =>
      call(client.GET('/api/v1/payroll/bank-account', { params: { query: { employeeId } } })),
  })

export function usePayMutations() {
  const qc = useQueryClient()
  const work = useInvalidateWork()
  const done = () => Promise.all([qc.invalidateQueries({ queryKey: ['pay'] }), work()])
  return {
    changeBank: useMutation({
      mutationFn: (body: BankChangeInput) =>
        call(client.POST('/api/v1/payroll/bank-account/change', { body })),
      onSuccess: done,
    }),
    changeComp: useMutation({
      mutationFn: ({ employeeId, body }: { employeeId: number; body: CompChangeInput }) =>
        call(
          client.POST('/api/v1/compensation/{employeeId}/change', {
            params: { path: { employeeId } },
            body,
          }),
        ),
      onSuccess: done,
    }),
  }
}

/* ---------------------------------------------------------------- learning */

export const useMyCourses = () =>
  useQuery({
    queryKey: ['learning', 'mine'],
    queryFn: () => call(client.GET('/api/v1/learning/assignments')),
  })

export const useTeamLearning = () =>
  useQuery({
    queryKey: ['learning', 'team'],
    queryFn: () => call(client.GET('/api/v1/learning/team')),
  })

export const useCourseCatalog = () =>
  useQuery({
    queryKey: ['learning', 'courses'],
    queryFn: () => call(client.GET('/api/v1/learning/courses')),
  })

export function useLearningMutations() {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries({ queryKey: ['learning'] })
  return {
    start: useMutation({
      mutationFn: (id: number) =>
        call(client.POST('/api/v1/learning/assignments/{id}/start', { params: { path: { id } } })),
      onSuccess: done,
    }),
    complete: useMutation({
      mutationFn: ({ id, score }: { id: number; score?: number | null }) =>
        call(
          client.POST('/api/v1/learning/assignments/{id}/complete', {
            params: { path: { id } },
            body: { score: score ?? null },
          }),
        ),
      onSuccess: done,
    }),
    saveCourse: useMutation({
      mutationFn: ({ id, body }: { id?: number; body: CourseInput }) =>
        id
          ? call(client.PUT('/api/v1/learning/courses/{id}', { params: { path: { id } }, body }))
          : call(client.POST('/api/v1/learning/courses', { body })),
      onSuccess: done,
    }),
    assign: useMutation({
      mutationFn: (body: AssignCoursesInput) =>
        call(client.POST('/api/v1/learning/assignments', { body })),
      onSuccess: done,
    }),
  }
}

/* ------------------------------------------------------------- performance */

export const useCycles = () =>
  useQuery({
    queryKey: ['performance', 'cycles'],
    queryFn: () => call(client.GET('/api/v1/performance/cycles')),
  })

/** My review of the current cycle; null when there is none (the API answers 204). */
export const useMyReview = () =>
  useQuery({
    queryKey: ['performance', 'me'],
    queryFn: async () => (await call(client.GET('/api/v1/performance/reviews/me'))) ?? null,
  })

export const useTeamReviews = (cycleId?: number) =>
  useQuery({
    queryKey: ['performance', 'team', cycleId ?? 'current'],
    queryFn: () => call(client.GET('/api/v1/performance/team', { params: { query: { cycleId } } })),
  })

export function usePerformanceMutations() {
  const qc = useQueryClient()
  const work = useInvalidateWork()
  const done = () => Promise.all([qc.invalidateQueries({ queryKey: ['performance'] }), work()])
  return {
    saveSelf: useMutation({
      mutationFn: ({ id, body }: { id: number; body: SelfReviewInput }) =>
        call(
          client.PUT('/api/v1/performance/reviews/{id}/self', { params: { path: { id } }, body }),
        ),
      onSuccess: done,
    }),
    saveManager: useMutation({
      mutationFn: ({ id, body }: { id: number; body: ManagerReviewInput }) =>
        call(
          client.PUT('/api/v1/performance/reviews/{id}/manager', {
            params: { path: { id } },
            body,
          }),
        ),
      onSuccess: done,
    }),
    share: useMutation({
      mutationFn: (id: number) =>
        call(client.POST('/api/v1/performance/reviews/{id}/share', { params: { path: { id } } })),
      onSuccess: done,
    }),
    openCycle: useMutation({
      mutationFn: (body: CycleInput) => call(client.POST('/api/v1/performance/cycles', { body })),
      onSuccess: done,
    }),
    closeCycle: useMutation({
      mutationFn: (id: number) =>
        call(client.POST('/api/v1/performance/cycles/{id}/close', { params: { path: { id } } })),
      onSuccess: done,
    }),
  }
}

/* -------------------------------------------------------------- recruiting */

export const useJobs = () =>
  useQuery({ queryKey: ['jobs', 'list'], queryFn: () => call(client.GET('/api/v1/jobs')) })

export const useRequisitions = () =>
  useQuery({
    queryKey: ['recruiting', 'requisitions'],
    queryFn: () => call(client.GET('/api/v1/requisitions', { params: { query: {} } })),
  })

export const useApplications = (requisitionId: number | null) =>
  useQuery({
    queryKey: ['recruiting', 'applications', requisitionId],
    queryFn: () =>
      call(
        client.GET('/api/v1/requisitions/{id}/applications', {
          params: { path: { id: requisitionId! } },
        }),
      ),
    enabled: requisitionId !== null,
  })

export function useRecruitingMutations() {
  const qc = useQueryClient()
  const work = useInvalidateWork()
  const done = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['recruiting'] }),
      qc.invalidateQueries({ queryKey: ['jobs'] }),
      work(),
    ])
  return {
    apply: useMutation({
      mutationFn: ({ id, note }: { id: number; note?: string | null }) =>
        call(
          client.POST('/api/v1/jobs/{id}/apply', {
            params: { path: { id } },
            body: { note: note ?? null },
          }),
        ),
      onSuccess: done,
    }),
    saveRequisition: useMutation({
      mutationFn: ({ id, body }: { id?: number; body: RequisitionInput }) =>
        id
          ? call(client.PUT('/api/v1/requisitions/{id}', { params: { path: { id } }, body }))
          : call(client.POST('/api/v1/requisitions', { body })),
      onSuccess: done,
    }),
    submitRequisition: useMutation({
      mutationFn: (id: number) =>
        call(client.POST('/api/v1/requisitions/{id}/submit', { params: { path: { id } } })),
      onSuccess: done,
    }),
    moveStage: useMutation({
      mutationFn: ({
        id,
        stage,
        rating,
        note,
      }: {
        id: number
        stage: ApplicationStage
        rating?: number | null
        note?: string | null
      }) =>
        call(
          client.POST('/api/v1/applications/{id}/stage', {
            params: { path: { id } },
            body: { stage, rating: rating ?? null, note: note ?? null },
          }),
        ),
      onSuccess: done,
    }),
    hire: useMutation({
      mutationFn: ({ id, body }: { id: number; body: HireCandidateInput }) =>
        call(client.POST('/api/v1/applications/{id}/hire', { params: { path: { id } }, body })),
      onSuccess: done,
    }),
    addCandidate: useMutation({
      mutationFn: (body: CandidateInput) => call(client.POST('/api/v1/candidates', { body })),
      onSuccess: done,
    }),
  }
}

/* ---------------------------------------------------------------- insights */

export const useInsights = (orgId?: number, enabled = true) =>
  useQuery({
    queryKey: ['insights', 'people', orgId ?? 'all'],
    queryFn: () => call(client.GET('/api/v1/insights', { params: { query: { orgId } } })),
    enabled,
  })

export const useUsage = (enabled = true) =>
  useQuery({
    queryKey: ['insights', 'usage'],
    queryFn: () => call(client.GET('/api/v1/insights/usage')),
    enabled,
  })
