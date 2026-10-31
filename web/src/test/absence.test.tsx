import { readFileSync } from 'node:fs'
import path from 'node:path'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { ApiError, errorKey } from '@/api/client'
import type { AbsencePreview, BatchItem } from '@/api/types'
import { BatchApproveDialog } from '@/components/BatchApproveDialog'
import { PreviewPanel } from '@/features/absence/RequestPage'
import { eachDay, previewLevel, summarizeBatch, validateFile, validateRange } from '@/lib/absence'
import { loadEnglishTexts } from './i18nResources'

const preview = (over: Partial<AbsencePreview> = {}): AbsencePreview => ({
  days: 3,
  balanceBefore: 10,
  balanceAfter: 7,
  allowNegative: false,
  exceeds: false,
  holidays: [],
  ...over,
})

describe('preview warning', () => {
  it('is ok when the balance covers the request', () => {
    expect(previewLevel(preview())).toBe('ok')
  })
  it('blocks when it exceeds a type that cannot go negative', () => {
    expect(previewLevel(preview({ balanceAfter: -2, exceeds: true }))).toBe('blocked')
  })
  it('only warns when the type allows a negative balance', () => {
    expect(previewLevel(preview({ balanceAfter: -2, exceeds: true, allowNegative: true }))).toBe(
      'warn',
    )
  })
  it('shows nothing to book when there are no working days or no preview yet', () => {
    expect(previewLevel(preview({ days: 0 }))).toBe('none')
    expect(previewLevel(undefined)).toBe('none')
  })
})

describe('request form validation', () => {
  it('checks the date range like the API', () => {
    expect(validateRange('', '2026-11-03')).toBe('required')
    expect(validateRange('2026-11-05', '2026-11-03')).toBe('order')
    expect(validateRange('2026-12-30', '2027-01-02')).toBe('crossYear')
    expect(validateRange('2026-11-03', '2026-11-03')).toBeNull()
  })
  it('lists every day of a range, inclusive', () => {
    expect(eachDay('2026-10-30', '2026-11-02')).toEqual([
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ])
  })
  it('accepts PDF/PNG/JPEG up to 5 MB only', () => {
    expect(validateFile({ type: 'application/pdf', size: 1000 })).toBeNull()
    expect(validateFile({ type: 'image/png', size: 5 * 1024 * 1024 })).toBeNull()
    expect(validateFile({ type: 'image/gif', size: 1000 })).toBe('type')
    expect(validateFile({ type: 'application/pdf', size: 5 * 1024 * 1024 + 1 })).toBe('size')
  })
})

describe('PreviewPanel', () => {
  beforeAll(async () => {
    await loadEnglishTexts()
  })

  it('warns in an alert when the request exceeds the balance', () => {
    render(
      <PreviewPanel
        preview={preview({ balanceAfter: -2, exceeds: true })}
        loading={false}
        error={null}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent(/more than your available balance/i)
  })

  it('lists the holidays inside the range', () => {
    render(
      <PreviewPanel preview={preview({ holidays: ['2026-12-25'] })} loading={false} error={null} />,
    )
    expect(screen.getByText(/Holidays in this range are not counted/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('batch result handling', () => {
  const results: BatchItem[] = [
    { taskId: 1, ok: true, code: null },
    { taskId: 2, ok: false, code: 'bp.self_approval' },
    { taskId: 3, ok: true, code: null },
    { taskId: 4, ok: false, code: 'bp.task_not_pending' },
  ]

  it('counts successes and keeps each failure', () => {
    const s = summarizeBatch(results)
    expect(s.ok).toBe(2)
    expect(s.failed.map((f) => f.taskId)).toEqual([2, 4])
    expect(summarizeBatch([])).toEqual({ ok: 0, failed: [] })
  })
})

const batchState = vi.hoisted(() => ({
  data: undefined as BatchItem[] | undefined,
  mutate: vi.fn(),
}))
vi.mock('@/api/queries', () => ({
  useBatchAction: () => ({
    data: batchState.data,
    mutate: batchState.mutate,
    isPending: false,
    isError: false,
    error: null,
  }),
}))

describe('BatchApproveDialog', () => {
  const items = [
    { taskId: 1, label: 'Ana Ruiz' },
    { taskId: 2, label: 'Luis Ortega' },
  ]

  beforeAll(async () => {
    await loadEnglishTexts()
  })

  it('asks for confirmation, then approves every selected task with one batch call', async () => {
    batchState.data = undefined
    const onClose = vi.fn()
    render(<BatchApproveDialog open items={items} onClose={onClose} />)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Ana Ruiz')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve all' }))
    expect(batchState.mutate).toHaveBeenCalledWith({ taskIds: [1, 2], action: 'Approve' })
  })

  it('reports the outcome per item, translating the failure reason', () => {
    batchState.data = [
      { taskId: 1, ok: true, code: null },
      { taskId: 2, ok: false, code: 'bp.self_approval' },
    ]
    render(<BatchApproveDialog open items={items} onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('1 approved, 1 failed.')).toBeInTheDocument()
    const list = within(dialog).getByRole('list')
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(list).toHaveTextContent('Ana Ruiz: Approved')
    expect(list).toHaveTextContent('Luis Ortega: You cannot approve your own request')
  })
})

describe('F2 error codes', () => {
  const en = JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, '../locales/en/errors.json'), 'utf8'),
  ) as Record<string, unknown>
  const has = (key: string) =>
    key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en)
  const codes = [
    'time.already_checked_in',
    'time.not_checked_in',
    'time.shift_too_long',
    'time.invalid_range',
    'time.in_future',
    'time.overlap',
    'time.period_locked',
    'time.week_submitted',
    'time.open_entry',
    'time.invalid_week',
    'time.week_not_started',
    'time.invalid_source',
    'time.entry_not_found',
    'time.period_not_locked',
    'absence.type_not_found',
    'absence.invalid_range',
    'absence.cross_year',
    'absence.no_working_days',
    'absence.insufficient_balance',
    'absence.overlap',
    'absence.request_not_found',
    'absence.cannot_cancel',
    'absence.loa_not_found',
    'absence.loa_not_active',
    'absence.self_adjust',
    'attachment.too_large',
    'attachment.too_many',
    'attachment.invalid_type',
    'attachment.not_found',
    'attachment.locked',
  ]
  it('every code the API documents has a translated message', () => {
    for (const code of codes)
      expect(has(errorKey(new ApiError(409, code))), code).toBeTypeOf('string')
  })
})

describe('BatchApproveDialog after the run', () => {
  it('keeps the count and the names of the run when the parent selection empties', async () => {
    batchState.data = undefined
    const items = [
      { taskId: 1, label: 'Ana Ruiz' },
      { taskId: 2, label: 'Luis Ortega' },
    ]
    const { rerender } = render(<BatchApproveDialog open items={items} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Approve all' }))
    // the refetch removes the approved tasks, so the parent now passes nothing
    batchState.data = [
      { taskId: 1, ok: true, code: null },
      { taskId: 2, ok: true, code: null },
    ]
    rerender(<BatchApproveDialog open items={[]} onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Approve 2 items')).toBeInTheDocument()
    expect(dialog).toHaveTextContent('Ana Ruiz: Approved')
    expect(dialog).toHaveTextContent('Luis Ortega: Approved')
    expect(dialog).not.toHaveTextContent('#1')
  })
})
