import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/client'
import type { TimeEntry, TimeToday } from '@/api/types'
import { PunchCard } from '@/features/time/PunchCard'
import { loadEnglishTexts } from './i18nResources'

const entry = (over: Partial<TimeEntry> = {}): TimeEntry => ({
  id: 1,
  employeeId: 7,
  workDate: '2026-10-31',
  checkInAt: '2026-10-31T08:30:00Z',
  checkOutAt: null,
  source: 'Web',
  breakMinutes: 0,
  workedMinutes: 0,
  note: null,
  manualReason: null,
  status: 'Draft',
  editable: true,
  ...over,
})

const state = vi.hoisted(() => ({
  today: undefined as unknown as TimeToday,
  updatedAt: 0,
  checkIn: vi.fn(),
  checkOut: vi.fn(),
}))

vi.mock('@/api/queries', () => ({
  useTimeToday: () => ({
    data: state.today,
    dataUpdatedAt: state.updatedAt,
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useTimeMutations: () => ({
    checkIn: { mutate: state.checkIn, isPending: false },
    checkOut: { mutate: state.checkOut, isPending: false },
    add: { mutate: vi.fn(), isPending: false, isError: false },
    update: { mutate: vi.fn(), isPending: false, isError: false },
  }),
}))

const base: TimeToday = {
  workDate: '2026-10-31',
  timeZone: 'Europe/Madrid',
  serverNow: '2026-10-31T10:00:00Z',
  open: null,
  entries: [],
  workedMinutesToday: 125,
  workedMinutesWeek: 1500,
}

function renderCard() {
  return render(
    <MemoryRouter>
      <PunchCard />
    </MemoryRouter>,
  )
}

beforeAll(async () => {
  await loadEnglishTexts()
})
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date('2026-10-31T12:00:00Z')) // the device clock is 2 h off on purpose
  state.updatedAt = Date.now()
  state.checkIn.mockReset()
  state.checkOut.mockReset()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('PunchCard', () => {
  it('shows worked time and a Check in button when nobody is checked in', () => {
    state.today = base
    renderCard()
    expect(screen.getByRole('button', { name: 'Check in' })).toBeEnabled()
    expect(screen.getByRole('timer')).toHaveTextContent('2:05')
    expect(screen.getByText('Not checked in')).toBeInTheDocument()
  })

  it('counts from the server clock and keeps ticking', () => {
    state.today = { ...base, open: entry(), entries: [entry()] }
    renderCard()
    // server says it is 10:00, check-in was 08:30 -> 1:30:00 whatever the device clock says
    expect(screen.getByRole('timer')).toHaveTextContent('1:30:00')
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByRole('timer')).toHaveTextContent('1:30:05')
    expect(screen.getByRole('button', { name: 'Check out' })).toBeEnabled()
  })

  it('check-in sends Mobile in a narrow viewport and Web in a wide one', async () => {
    state.today = base
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    window.innerWidth = 390
    renderCard()
    await user.click(screen.getByRole('button', { name: 'Check in' }))
    expect(state.checkIn).toHaveBeenLastCalledWith('Mobile', expect.anything())
    window.innerWidth = 1280
    await user.click(screen.getByRole('button', { name: 'Check in' }))
    expect(state.checkIn).toHaveBeenLastCalledWith('Web', expect.anything())
  })

  it('offers a correction instead of check-out for a forgotten check-out (over 16 h)', () => {
    const old = entry({ workDate: '2026-10-29', checkInAt: '2026-10-29T08:00:00Z' })
    state.today = { ...base, open: old, entries: [] }
    renderCard()
    expect(screen.getByRole('button', { name: 'Check out' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Correct this entry' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('did not check out')
  })

  it('shows a clear error with a retry when the request fails, never silently', async () => {
    state.today = base
    state.checkIn.mockImplementation((_src, opts: { onError: (e: unknown) => void }) =>
      opts.onError(new ApiError(0, 'network.unreachable')),
    )
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderCard()
    await user.click(screen.getByRole('button', { name: 'Check in' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot reach the server')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(state.checkIn).toHaveBeenCalledTimes(2)
  })
})
