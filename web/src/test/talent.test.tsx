import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { ApiError, errorKey } from '@/api/client'
import { ChartCard } from '@/components/charts/ChartCard'
import { BarList, Donut, StackedBar } from '@/components/charts/charts'
import { monthLabels, sentCount } from '@/features/insights/InsightsPage'
import { weightTotal, weightsError } from '@/features/performance/goals'
import { MaskedIban, percentChange } from '@/features/pay/summaries'
import { formatIban, isValidIban, maskIban, normalizeIban } from '@/lib/iban'
import { isAllowed } from '@/lib/permissions'
import { loadEnglishTexts } from './i18nResources'

beforeAll(async () => {
  await loadEnglishTexts()
})
afterEach(cleanup)

describe('IBAN helpers', () => {
  it('accepts a correct IBAN with or without spaces and lower case', () => {
    expect(isValidIban('ES91 2100 0418 4502 0005 1332')).toBe(true)
    expect(isValidIban('es9121000418450200051332')).toBe(true)
    expect(isValidIban('GB82 WEST 1234 5698 7654 32')).toBe(true)
  })
  it('rejects a wrong check digit, a bad shape and junk', () => {
    expect(isValidIban('ES91 2100 0418 4502 0005 1333')).toBe(false)
    expect(isValidIban('1234')).toBe(false)
    expect(isValidIban('')).toBe(false)
    expect(isValidIban('ES91-2100-0418-4502-0005-1332')).toBe(false)
  })
  it('masks all but the last four characters and groups for reading', () => {
    expect(maskIban('ES9121000418450200051332')).toBe('ES** **** **** 1332')
    expect(maskIban('ES9121000418450200051332')).not.toContain('2100')
    expect(formatIban('ES9121000418450200051332')).toBe('ES91 2100 0418 4502 0005 1332')
    expect(normalizeIban(' es91 2100 ')).toBe('ES912100')
  })
})

describe('IBAN in the inbox summary', () => {
  it('is masked by default and shown only after the reveal toggle', async () => {
    render(<MaskedIban iban="ES9121000418450200051332" />)
    expect(screen.getByText('ES** **** **** 1332')).toBeInTheDocument()
    expect(screen.queryByText(/2100/)).not.toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: /Show/ })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(toggle)
    expect(screen.getByText('ES91 2100 0418 4502 0005 1332')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Hide/ })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('compensation change summary', () => {
  it('computes the % change and guards against a missing base', () => {
    expect(percentChange(60000, 63000)).toBeCloseTo(5)
    expect(percentChange(50000, 45000)).toBeCloseTo(-10)
    expect(percentChange(0, 100)).toBeNull()
    expect(percentChange(null, 100)).toBeNull()
  })
})

describe('review goal weights', () => {
  it('must total exactly 100 to submit', () => {
    expect(weightTotal([{ weight: '60' }, { weight: '40' }])).toBe(100)
    expect(weightsError([{ weight: '60' }, { weight: '40' }])).toBe(false)
    expect(weightsError([{ weight: '60' }, { weight: '30' }])).toBe(true)
    expect(weightsError([{ weight: '60' }, { weight: 'x' }])).toBe(true)
    expect(weightsError([])).toBe(true)
  })
})

describe('charts', () => {
  const items = [
    { key: 'a', label: 'Backend', value: 12, display: '12' },
    { key: 'b', label: 'Sales', value: 6, display: '6' },
  ]

  it('bar list writes every value as text, never colour alone', () => {
    render(<BarList items={items} />)
    expect(screen.getByText('Backend')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
  })

  it('donut legend repeats label, value and share', () => {
    render(
      <Donut
        slices={[
          { key: 'x', label: 'Salary', value: 75, display: '75' },
          { key: 'y', label: 'Bonus', value: 25, display: '25' },
        ]}
        centre="100"
        centreLabel="per year"
      />,
    )
    expect(screen.getByText('75%')).toBeInTheDocument()
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'per year' })).toBeInTheDocument()
  })

  it('stacked bar lists the counts of every segment', () => {
    render(
      <StackedBar
        label="Reviews"
        segments={[
          { key: 'a', label: 'Done', value: 3, tone: 'bg-success' },
          { key: 'b', label: 'Open', value: 0, tone: 'bg-info' },
        ]}
      />,
    )
    const legend = screen.getByRole('list')
    expect(within(legend).getByText(/Done/)).toHaveTextContent('Done: 3')
    expect(within(legend).getByText(/Open/)).toHaveTextContent('Open: 0')
  })

  it('every chart card has the same numbers as a data table', () => {
    render(
      <ChartCard title="Headcount" table={{ headers: ['Org', 'Value'], rows: [['Backend', '12']] }}>
        <BarList items={items} />
      </ChartCard>,
    )
    const table = screen.getByRole('table', { hidden: true, name: 'Headcount' })
    expect(
      within(table).getByRole('rowheader', { hidden: true, name: 'Backend' }),
    ).toBeInTheDocument()
    expect(
      within(table).getByRole('columnheader', { hidden: true, name: 'Value' }),
    ).toBeInTheDocument()
  })

  it('a chart card with no rows shows the empty text instead of an empty chart', () => {
    render(
      <ChartCard title="Overdue" empty="Nothing is overdue." table={{ headers: [], rows: [] }}>
        <p>chart</p>
      </ChartCard>,
    )
    expect(screen.getByText('Nothing is overdue.')).toBeInTheDocument()
    expect(screen.queryByText('chart')).not.toBeInTheDocument()
  })
})

describe('anyOf route gate for Insights', () => {
  it('admits Manager/HR (insights.people) and Admin HRIS (insights.system), nobody else', () => {
    const gate = { anyOf: ['insights.people', 'insights.system'] }
    expect(isAllowed(gate, [], [{ key: 'insights.people', scope: 'Team' }])).toBe(true)
    expect(isAllowed(gate, [], [{ key: 'insights.system', scope: 'All' }])).toBe(true)
    expect(isAllowed(gate, [], [{ key: 'learning.self', scope: 'Self' }])).toBe(false)
  })
})

describe('F3 and F4 error codes', () => {
  const en = JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, '../locales/en/errors.json'), 'utf8'),
  ) as Record<string, unknown>
  const has = (key: string) =>
    key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en)
  const codes = `pay.invalid_iban pay.bank_change_pending pay.payslip_not_found comp.self_change
    comp.no_current_salary comp.change_pending learning.course_not_found learning.due_in_past
    learning.assignment_not_found learning.already_completed learning.no_targets
    performance.invalid_dates performance.cycle_open performance.review_not_found
    performance.self_submitted performance.weights_not_100 performance.goal_not_found
    performance.self_not_submitted performance.manager_submitted performance.rating_required
    performance.not_ready_to_share performance.cycle_closed performance.cycle_not_found
    recruiting.requisition_not_found recruiting.not_draft recruiting.own_requisition
    recruiting.posting_closed recruiting.already_applied recruiting.invalid_stage
    recruiting.not_at_offer recruiting.birth_date_required recruiting.internal_applies_itself
    recruiting.application_not_found recruiting.hiring_manager_invalid`.split(/\s+/)
  it('every documented code has a translated message', () => {
    expect(codes).toHaveLength(34)
    for (const code of codes)
      expect(has(errorKey(new ApiError(409, code))), code).toBeTypeOf('string')
  })
})

describe('insights helpers', () => {
  it('a week counts as sent when submitted or approved', () => {
    expect(sentCount({ submitted: 0, approved: 7 })).toBe(7)
    expect(sentCount({ submitted: 3, approved: 4 })).toBe(7)
  })

  it('formats months short with Intl, adding the year only at the start and where it changes', () => {
    const en = monthLabels(['2026-11', '2026-12', '2027-01', '2027-02'], 'en')
    expect(en.short).toEqual(['Nov 26', 'Dec', 'Jan 27', 'Feb'])
    expect(en.long[0]).toBe('November 2026')
    const es = monthLabels(['2026-11', '2026-12'], 'es')
    expect(es.short[1]).toMatch(/^dic/i)
    expect(es.long[1]).toMatch(/diciembre/i)
    expect(monthLabels(['Other'], 'en').short).toEqual(['Other'])
  })
})

describe('narrow layouts (390 px): wide content scrolls inside its own box', () => {
  const src = (f: string) =>
    readFileSync(path.resolve(import.meta.dirname, '../features', f), 'utf8')
  it('team calendar: every flex ancestor of the table may shrink', () => {
    const s = src('absence/TeamAbsencePage.tsx')
    expect(s).toContain('overflow-x-auto')
    expect(s).toMatch(/<Tabs defaultValue="grid" className="min-w-0"/)
    expect(s).toMatch(/aria-labelledby="who-off" className="flex min-w-0/)
  })
  it('insights: single implicit column below lg and shrinkable chart cards', () => {
    expect(src('insights/InsightsPage.tsx')).toContain('grid grid-cols-1 gap-4 lg:grid-cols-2')
    expect(
      readFileSync(path.resolve(import.meta.dirname, '../components/charts/ChartCard.tsx'), 'utf8'),
    ).toContain('<Card className="min-w-0">')
  })
})
