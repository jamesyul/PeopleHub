import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MeContext } from '@/api/types'
import { HomePage } from '@/features/home/HomePage'
import { RoleViewProvider, roleViewStorageKey } from '@/lib/roleView'
import { findUser, permissionsFor } from '@/mocks/data'

const user = findUser('hrmgr.carla')!
const ctx: MeContext = {
  employee: {
    id: 9,
    displayName: user.displayName,
    jobTitle: user.jobTitle,
    orgName: user.orgName,
    photoUrl: null,
  },
  roles: user.roles,
  permissions: permissionsFor(user),
  pendingTasksCount: 6,
  locale: 'en',
  theme: 'system',
}
const query = (data: unknown) => ({
  data,
  isPending: false,
  isError: false,
  dataUpdatedAt: Date.now(),
  refetch: () => undefined,
})
const mutation = { mutate: () => undefined, isPending: false, isError: false, error: null }
vi.mock('@/api/queries', () => ({
  useInboxCount: () => ({ data: { pendingTasks: 6, unreadNotifications: 0 } }),
  useTimeToday: () =>
    query({
      workDate: '2026-10-31',
      timeZone: 'Europe/Madrid',
      serverNow: '2026-10-31T10:00:00Z',
      open: null,
      entries: [],
      workedMinutesToday: 0,
      workedMinutesWeek: 125,
    }),
  useTimeMutations: () => ({ checkIn: mutation, checkOut: mutation }),
  useBalances: () =>
    query([
      {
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
      },
    ]),
  useTeamCalendar: () => query([]),
  useMyCourses: () => query([]),
  usePayslips: () => query([]),
  useTeamReviews: () => query([]),
}))
// the punch card formats times through lib/format -> lib/i18n; keep i18n un-initialised so t() returns keys
vi.mock('@/lib/i18n', () => ({ default: { language: 'en' } }))
vi.mock('@/lib/auth/useMe', () => ({ useMeContext: () => ({ data: ctx }) }))

function renderHome() {
  return render(
    <MemoryRouter>
      <RoleViewProvider employeeId="9" roles={user.roles}>
        <HomePage />
      </RoleViewProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => localStorage.clear())

describe('HomePage cards by active role view', () => {
  it('Employee view: inbox + quick links, no team or HR cards', () => {
    renderHome()
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'inbox.title' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'team.title' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'hr.title' })).not.toBeInTheDocument()
  })

  it('Manager view shows My team; Hr view shows HR actions', () => {
    localStorage.setItem(roleViewStorageKey('9'), 'Manager')
    const { unmount } = renderHome()
    expect(screen.getByRole('heading', { name: 'team.title' })).toBeInTheDocument()
    unmount()
    localStorage.setItem(roleViewStorageKey('9'), 'Hr')
    renderHome()
    expect(screen.getByRole('heading', { name: 'hr.title' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'team.title' })).not.toBeInTheDocument()
  })

  it('Time and Time off quick links are live links (phase 2), not "coming soon"', () => {
    renderHome()
    expect(document.querySelectorAll('[aria-disabled="true"]')).toHaveLength(0)
    expect(screen.queryAllByText('comingSoon')).toHaveLength(0)
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(expect.arrayContaining(['/time', '/absence']))
  })

  it('Employee view has the check-in widget and the balance card; Manager adds team out today', () => {
    const { unmount } = renderHome()
    expect(screen.getByRole('button', { name: 'punch.checkIn' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'balance.title' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'teamOut.title' })).not.toBeInTheDocument()
    unmount()
    localStorage.setItem(roleViewStorageKey('9'), 'Manager')
    renderHome()
    expect(screen.getByRole('heading', { name: 'teamOut.title' })).toBeInTheDocument()
  })
})
