import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { JobApplication, Requisition } from '@/api/types'
import { CompView } from '@/features/pay/CompView'
import { MoveControl } from '@/features/recruiting/Pipeline'
import { RequisitionDialog } from '@/features/recruiting/RequisitionDialog'
import { loadEnglishTexts } from './i18nResources'

const state = vi.hoisted(() => ({ save: vi.fn() }))

vi.mock('@/api/queries', () => ({
  useLookups: () => ({
    data: {
      positions: [{ id: 9, code: 'ENG', title: 'Engineer', supervisoryOrgId: 3, status: 'Open' }],
      orgs: [],
      jobProfiles: [],
      costCenters: [],
      locations: [],
    },
  }),
  useEmployees: () => ({ data: { items: [] }, isFetching: false }),
  useRecruitingMutations: () => ({
    saveRequisition: { mutate: state.save, isPending: false, isError: false, error: null },
  }),
}))
vi.mock('@/lib/permissions', async (orig) => ({
  ...(await orig<object>()),
  useCan: () => () => true,
}))

beforeAll(async () => {
  await loadEnglishTexts()
  const { default: i18n } = await import('@/lib/i18n')
  const rec = (await import('@/locales/en/recruiting.json')).default
  i18n.addResourceBundle('en', 'recruiting', rec, true, true)
})
afterEach(cleanup)

const requisition: Requisition = {
  id: 4,
  positionId: 9,
  positionTitle: 'Engineer',
  orgId: 3,
  orgName: 'Backend',
  hiringManagerId: 77,
  hiringManagerName: 'Marta Ruiz',
  openings: 1,
  status: 'Draft',
  isInternalPosting: true,
  postedOn: null,
  closingDate: null,
  description: null,
  processId: null,
  applications: 0,
}

describe('editing a draft requisition', () => {
  it('keeps the current hiring manager instead of reassigning it to the editor', async () => {
    state.save.mockReset()
    render(<RequisitionDialog requisition={requisition} onClose={() => undefined} />)
    expect(screen.getByText(/Current: Marta Ruiz/)).toBeInTheDocument()
    const openings = screen.getByLabelText('Openings')
    await userEvent.clear(openings)
    await userEvent.type(openings, '3')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    expect(state.save).toHaveBeenCalledTimes(1)
    const call = state.save.mock.calls[0]![0] as { id: number; body: Record<string, unknown> }
    expect(call.id).toBe(4)
    expect(call.body.hiringManagerId).toBe(77)
    expect(call.body.openings).toBe(3)
  })
})

describe('pipeline "Move to"', () => {
  const app = {
    id: 1,
    candidateName: 'Lola Vega',
    stage: 'Screening',
  } as JobApplication

  it('does not move anyone when the select changes; only the Move button does', async () => {
    const onMove = vi.fn()
    render(<MoveControl app={app} onMove={onMove} />)
    const move = screen.getByRole('button', { name: /Move/ })
    expect(move).toBeDisabled()
    await userEvent.selectOptions(screen.getByRole('combobox'), 'Interview')
    expect(onMove).not.toHaveBeenCalled() // arrow keys / typeahead only change the choice
    expect(move).toBeEnabled()
    await userEvent.click(move)
    expect(onMove).toHaveBeenCalledWith(app, 'Interview')
    expect(screen.getByRole('combobox')).toHaveValue('')
  })

  it('never offers the current stage or Hired', () => {
    render(<MoveControl app={app} onMove={vi.fn()} />)
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options).not.toContain('Screening')
    expect(options).not.toContain('Hired')
    expect(options).toContain('Offer')
  })
})

describe('salary history', () => {
  it('shows an empty state instead of an empty table', async () => {
    const { default: i18n } = await import('@/lib/i18n')
    i18n.addResourceBundle('en', 'pay', (await import('@/locales/en/pay.json')).default, true, true)
    render(
      <CompView
        summary={{
          employeeId: 1,
          name: 'A',
          current: null,
          upcoming: null,
          bonuses: [],
          totalRewards: 0,
          currency: 'EUR',
        }}
        history={[]}
        rewards={[]}
      />,
    )
    expect(screen.getByText('No salary history yet.')).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Salary history' })).not.toBeInTheDocument()
  })
})

describe('protected download with an expired session', () => {
  it('clears the token on 401 so the app returns to login', async () => {
    const { setToken, getToken } = await import('@/lib/auth/token')
    const { fetchAttachment } = await import('@/api/attachments')
    setToken({ accessToken: 't', expiresAt: new Date(Date.now() + 3600_000).toISOString() })
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response(JSON.stringify({ code: 'auth.unauthorized' }), { status: 401 }),
      ),
    )
    await expect(fetchAttachment(1)).rejects.toMatchObject({ status: 401 })
    expect(getToken()).toBeNull()
    vi.unstubAllGlobals()
  })
})
