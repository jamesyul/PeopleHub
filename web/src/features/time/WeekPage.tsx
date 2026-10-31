import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { History, Lock, Plus, Send } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTimeMutations, useTimesheet, useTimeToday } from '@/api/queries'
import type { Timesheet } from '@/api/types'
import { FormError } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { PeriodNav } from '@/components/PeriodNav'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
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
import { toast } from '@/components/ui/sonner'
import { parseIsoDate, toIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { addDays, formatDateRange, formatMinutes, mondayOf, safeZone, weekDays } from '@/lib/time'
import { useApiError } from '@/lib/useApiError'
import { EntryDialog } from './EntryDialog'
import { EntryList } from './EntryList'

const FULL_DAY_MINUTES = 10 * 60

/** The week as 7 day cells (a column grid from 640 px, a list below) with a bar per day and the total. */
export function WeekGrid({ sheet }: { sheet: Timesheet }) {
  const { t } = useTranslation('time')
  const days = weekDays(sheet.weekStart)
  const minutesOf = (d: string) => sheet.days.find((x) => x.date === d)?.minutes ?? 0
  return (
    <section aria-labelledby="week-grid" className="flex flex-col gap-3">
      <h2 id="week-grid" className="sr-only">
        {t('week.gridTitle')}
      </h2>
      <ul className="grid gap-2 sm:grid-cols-7">
        {days.map((d) => {
          const minutes = minutesOf(d)
          const pct = Math.min(100, Math.round((minutes / FULL_DAY_MINUTES) * 100))
          return (
            <li
              key={d}
              className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3 sm:flex-col sm:items-stretch sm:justify-start sm:gap-2"
            >
              <p className="text-sm font-semibold">
                {formatDate(parseIsoDate(d), { weekday: 'short', day: 'numeric', month: 'short' })}
              </p>
              <div className="flex flex-1 items-center gap-3 sm:flex-none sm:flex-col sm:items-stretch sm:gap-2">
                <div
                  aria-hidden="true"
                  className="h-2 flex-1 overflow-hidden rounded-full bg-sunken sm:flex-none"
                >
                  <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-right text-lg font-bold tabular-nums sm:text-left">
                  {formatMinutes(minutes)}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="flex items-baseline justify-between rounded-lg bg-sunken px-4 py-3 font-semibold">
        <span>{t('week.total')}</span>
        <span className="text-xl tabular-nums">{formatMinutes(sheet.totalMinutes)}</span>
      </p>
    </section>
  )
}

function SubmitDialog({ sheet, onClose }: { sheet: Timesheet; onClose: () => void }) {
  const { t } = useTranslation('time')
  const { submit } = useTimeMutations()
  const { message } = useApiError()
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('submit.title')}</DialogTitle>
          <DialogDescription>
            {t('submit.text', { total: formatMinutes(sheet.totalMinutes) })}
          </DialogDescription>
        </DialogHeader>
        {submit.isError && <FormError>{message(submit.error)}</FormError>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('form.cancel')}
          </Button>
          <Button
            disabled={submit.isPending}
            onClick={() =>
              submit.mutate(sheet.weekStart, {
                onSuccess: () => {
                  toast.success(t('submit.done'))
                  onClose()
                },
              })
            }
          >
            <Send aria-hidden="true" />
            {t('submit.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function WeekBody({ sheet, tz, nowIso }: { sheet: Timesheet; tz: string; nowIso: string }) {
  const { t } = useTranslation('time')
  const [submitting, setSubmitting] = useState(false)
  const [adding, setAdding] = useState(false)
  const editable = !sheet.locked && (sheet.status === 'Draft' || sheet.status === 'Rejected')
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={sheet.status} />
        {sheet.locked && (
          <Badge variant="warning">
            <Lock aria-hidden="true" />
            {t('week.locked')}
          </Badge>
        )}
        <p className="text-sm text-muted">{t(`week.hint.${sheet.status}`)}</p>
      </div>

      <WeekGrid sheet={sheet} />

      <section aria-labelledby="week-entries" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="week-entries" className="text-lg font-semibold">
            {t('week.entries')}
          </h2>
          {editable && (
            <Button variant="outline" className="min-h-11" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              {t('entry.addTitle')}
            </Button>
          )}
        </div>
        {sheet.entries.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong bg-surface p-6 text-center text-muted">
            {t('week.noEntries')}
          </p>
        ) : (
          <EntryList entries={sheet.entries} tz={tz} nowIso={nowIso} showDate />
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button
          className="min-h-11"
          disabled={!sheet.canSubmit}
          aria-describedby="submit-hint"
          onClick={() => setSubmitting(true)}
        >
          <Send aria-hidden="true" />
          {t('submit.button')}
        </Button>
        <p id="submit-hint" className="text-sm text-muted">
          {sheet.canSubmit ? t('submit.ready') : t('submit.notReady')}
        </p>
      </div>

      {submitting && <SubmitDialog sheet={sheet} onClose={() => setSubmitting(false)} />}
      {adding && <EntryDialog tz={tz} nowIso={nowIso} onClose={() => setAdding(false)} />}
    </div>
  )
}

export function WeekPage() {
  const { t } = useTranslation('time')
  const [params, setParams] = useSearchParams()
  const today = useTimeToday()
  const todayDate = today.data?.workDate ?? toIsoDate()
  const week = mondayOf(params.get('week') ?? todayDate)
  const query = useTimesheet(week)
  const tz = safeZone(today.data?.timeZone)
  const [fallbackNow] = useState(() => new Date().toISOString())
  const go = (monday: string) => setParams({ week: monday }, { replace: true })

  return (
    <>
      <PageHeader
        title={t('week.title')}
        description={t('week.description')}
        actions={
          <Button asChild variant="outline">
            <Link to="/time/history">
              <History aria-hidden="true" />
              {t('nav.history')}
            </Link>
          </Button>
        }
      />
      <div className="mb-4">
        <PeriodNav
          ariaLabel={t('week.navLabel')}
          label={formatDateRange(week, addDays(week, 6))}
          onPrev={() => go(addDays(week, -7))}
          onNext={() => go(addDays(week, 7))}
          onToday={() => go(mondayOf(todayDate))}
          todayLabel={t('week.thisWeek')}
        />
      </div>
      <QueryBoundary query={query} rows={5}>
        {(sheet) => (
          <WeekBody sheet={sheet} tz={tz} nowIso={today.data?.serverNow ?? fallbackNow} />
        )}
      </QueryBoundary>
    </>
  )
}
