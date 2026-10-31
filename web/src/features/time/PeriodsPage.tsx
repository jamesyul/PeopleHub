import { useState, type FormEvent } from 'react'
import { Lock, LockOpen, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTimeMutations, useTimePeriods, useTimeToday } from '@/api/queries'
import type { TimePeriod } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { parseIsoDate, toIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { addDays, formatMonth } from '@/lib/time'
import { useApiError } from '@/lib/useApiError'

/** A locked month can be reopened for at most 31 days from today. */
export const REOPEN_MAX_DAYS = 31

function ReopenDialog({
  period,
  today,
  onClose,
}: {
  period: TimePeriod
  today: string
  onClose: () => void
}) {
  const { t } = useTranslation('time')
  const { message } = useApiError()
  const { reopen } = useTimeMutations()
  const max = addDays(today, REOPEN_MAX_DAYS)
  const [until, setUntil] = useState(addDays(today, 7))
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<{ until?: string; reason?: string }>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: typeof errors = {}
    if (!until) errs.until = t('form.required')
    else if (until < today) errs.until = t('periods.untilPast')
    else if (until > max) errs.until = t('periods.untilFar', { days: REOPEN_MAX_DAYS })
    if (!reason.trim()) errs.reason = t('form.required')
    setErrors(errs)
    if (Object.keys(errs).length) return
    reopen.mutate(
      { year: period.year, month: period.month, until, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t('periods.reopened'))
          onClose()
        },
      },
    )
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              {t('periods.reopenTitle', { month: formatMonth(period.year, period.month) })}
            </DialogTitle>
            <DialogDescription>
              {t('periods.reopenHint', { days: REOPEN_MAX_DAYS })}
            </DialogDescription>
          </DialogHeader>
          <FormField label={t('periods.until')} error={errors.until}>
            <Input
              type="date"
              value={until}
              min={today}
              max={max}
              onChange={(e) => setUntil(e.target.value)}
            />
          </FormField>
          <FormField label={t('periods.reason')} error={errors.reason}>
            <Textarea value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          </FormField>
          {reopen.isError && <FormError>{message(reopen.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={reopen.isPending}>
              {t('periods.reopen')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function PeriodsPage() {
  const { t } = useTranslation('time')
  const query = useTimePeriods()
  const todayQuery = useTimeToday()
  const today = todayQuery.data?.workDate ?? toIsoDate()
  const [reopening, setReopening] = useState<TimePeriod | null>(null)

  return (
    <>
      <PageHeader title={t('periods.title')} description={t('periods.description')} />
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('periods.empty')}
        rows={6}
      >
        {(rows) => (
          <DataTable
            caption={t('periods.title')}
            rows={[...rows].sort((a, b) => b.year * 100 + b.month - (a.year * 100 + a.month))}
            rowKey={(r) => `${r.year}-${r.month}`}
            columns={[
              {
                header: t('periods.month'),
                cell: (r) => <span className="font-semibold">{formatMonth(r.year, r.month)}</span>,
              },
              {
                header: t('periods.state'),
                cell: (r) => (
                  <Badge variant={r.locked ? 'neutral' : 'success'}>
                    {r.locked ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}
                    {r.locked ? t('history.locked') : t('history.open')}
                  </Badge>
                ),
              },
              {
                header: t('periods.locksOn'),
                cell: (r) => formatDate(parseIsoDate(r.locksOn)),
              },
              {
                header: t('periods.reopenedUntil'),
                cell: (r) => (r.reopenedUntil ? formatDate(parseIsoDate(r.reopenedUntil)) : '-'),
              },
              {
                header: t('form.actions'),
                cell: (r) => (
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-11 sm:min-h-8"
                    disabled={!r.locked}
                    onClick={() => setReopening(r)}
                  >
                    <RotateCcw aria-hidden="true" />
                    {t('periods.reopen')}
                    <span className="sr-only"> {formatMonth(r.year, r.month)}</span>
                  </Button>
                ),
              },
            ]}
          />
        )}
      </QueryBoundary>
      {reopening && (
        <ReopenDialog period={reopening} today={today} onClose={() => setReopening(null)} />
      )}
    </>
  )
}
