import { Link, useSearchParams } from 'react-router'
import { Lock, LockOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTimeEntries, useTimePeriods, useTimeToday } from '@/api/queries'
import type { TimeEntry, TimePeriod } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import {
  formatClockTime,
  formatMinutes,
  formatMonth,
  monthRange,
  mondayOf,
  safeZone,
} from '@/lib/time'
import { cn } from '@/lib/utils'

const keyOf = (p: Pick<TimePeriod, 'year' | 'month'>) =>
  `${p.year}-${String(p.month).padStart(2, '0')}`

interface DayRow {
  date: string
  entries: TimeEntry[]
  minutes: number
}

function groupByDay(entries: readonly TimeEntry[]): DayRow[] {
  const map = new Map<string, DayRow>()
  for (const e of entries) {
    const row = map.get(e.workDate) ?? { date: e.workDate, entries: [], minutes: 0 }
    row.entries.push(e)
    row.minutes += e.workedMinutes
    map.set(e.workDate, row)
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date))
}

function MonthDetail({ period, tz }: { period: TimePeriod; tz: string }) {
  const { t } = useTranslation('time')
  const { from, to } = monthRange(period.year, period.month)
  const query = useTimeEntries(from, to)
  return (
    <section aria-labelledby="month-detail" className="flex flex-col gap-3">
      <h2 id="month-detail" className="text-lg font-semibold">
        {formatMonth(period.year, period.month)}
      </h2>
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('history.empty')}
        emptyText={t('history.emptyText')}
      >
        {(entries) => {
          const days = groupByDay(entries)
          const total = days.reduce((sum, d) => sum + d.minutes, 0)
          return (
            <>
              <p className="flex items-baseline justify-between rounded-lg bg-sunken px-4 py-3 font-semibold">
                <span>{t('history.total')}</span>
                <span className="text-xl tabular-nums">{formatMinutes(total)}</span>
              </p>
              <DataTable
                caption={formatMonth(period.year, period.month)}
                rows={days}
                rowKey={(d) => d.date}
                columns={[
                  {
                    header: t('history.day'),
                    cell: (d) => (
                      <Link
                        to={`/time/week?week=${mondayOf(d.date)}`}
                        className="font-semibold text-brand underline-offset-4 hover:underline"
                      >
                        {formatDate(parseIsoDate(d.date), {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                        })}
                      </Link>
                    ),
                  },
                  {
                    header: t('history.entries'),
                    cell: (d) =>
                      d.entries
                        .map(
                          (e) =>
                            `${formatClockTime(e.checkInAt, tz)} - ${
                              e.checkOutAt
                                ? formatClockTime(e.checkOutAt, tz)
                                : t('entry.inProgress')
                            }`,
                        )
                        .join(', '),
                  },
                  {
                    header: t('history.worked'),
                    cell: (d) => <span className="tabular-nums">{formatMinutes(d.minutes)}</span>,
                    className: 'sm:text-right',
                  },
                ]}
              />
            </>
          )
        }}
      </QueryBoundary>
    </section>
  )
}

export function HistoryPage() {
  const { t } = useTranslation('time')
  const [params, setParams] = useSearchParams()
  const periods = useTimePeriods()
  const today = useTimeToday()
  const tz = safeZone(today.data?.timeZone)

  return (
    <>
      <PageHeader title={t('history.title')} description={t('history.description')} />
      <QueryBoundary
        query={periods}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('history.empty')}
        rows={3}
      >
        {(list) => {
          const sorted = [...list].sort((a, b) => keyOf(b).localeCompare(keyOf(a)))
          const wanted = params.get('month')
          const selected = sorted.find((p) => keyOf(p) === wanted) ?? sorted[0]!
          return (
            <div className="flex flex-col gap-6">
              <ul
                aria-label={t('history.months')}
                className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
              >
                {sorted.map((p) => {
                  const current = keyOf(p) === keyOf(selected)
                  return (
                    <li key={keyOf(p)}>
                      <button
                        type="button"
                        aria-current={current ? 'true' : undefined}
                        onClick={() => setParams({ month: keyOf(p) }, { replace: true })}
                        className={cn(
                          'flex min-h-16 w-full flex-col items-start gap-1 rounded-lg border p-3 text-left',
                          current ? 'border-brand ring-2 ring-brand' : 'border-line',
                          p.locked ? 'bg-sunken text-muted' : 'bg-surface',
                        )}
                      >
                        <span className="text-sm font-semibold">
                          {formatMonth(p.year, p.month)}
                        </span>
                        <Badge variant={p.locked ? 'neutral' : 'success'}>
                          {p.locked ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}
                          {p.locked ? t('history.locked') : t('history.open')}
                        </Badge>
                        {p.reopenedUntil && (
                          <span className="text-xs">
                            {t('history.reopened', {
                              date: formatDate(parseIsoDate(p.reopenedUntil)),
                            })}
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
              <MonthDetail period={selected} tz={tz} />
            </div>
          )
        }}
      </QueryBoundary>
    </>
  )
}
