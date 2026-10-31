import { useState } from 'react'
import { ArrowRight, LogIn, LogOut, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ApiError } from '@/api/client'
import { useTimeMutations, useTimeToday } from '@/api/queries'
import type { TimeEntry, TimeToday } from '@/api/types'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { toast } from '@/components/ui/sonner'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import {
  elapsedSeconds,
  formatClock,
  formatClockTime,
  formatMinutes,
  MAX_SHIFT_MINUTES,
  safeZone,
  sourceForWidth,
} from '@/lib/time'
import { useApiError } from '@/lib/useApiError'
import { EntryDialog } from './EntryDialog'
import { useNow } from './hooks'

type Pending = 'in' | 'out'

function PunchBody({
  data,
  fetchedAt,
  showLink,
}: {
  data: TimeToday
  fetchedAt: number
  showLink: boolean
}) {
  const { t } = useTranslation('time')
  const { message } = useApiError()
  const { checkIn, checkOut } = useTimeMutations()
  const tz = safeZone(data.timeZone)
  const open = data.open
  const now = useNow(1000, open !== null)
  const [failed, setFailed] = useState<{ action: Pending; error: unknown } | null>(null)
  const [fixing, setFixing] = useState<{ entry: TimeEntry; nowIso: string } | null>(null)

  const elapsed = open ? elapsedSeconds(open.checkInAt, data.serverNow, fetchedAt, now) : 0
  const fromEarlierDay = open !== null && open.workDate < data.workDate
  const tooLong = open !== null && elapsed > MAX_SHIFT_MINUTES * 60
  const liveMinutes = open && !fromEarlierDay ? Math.floor(elapsed / 60) : 0
  const busy = checkIn.isPending || checkOut.isPending

  function run(action: Pending) {
    setFailed(null)
    const onError = (error: unknown) => setFailed({ action, error })
    if (action === 'in') {
      checkIn.mutate(sourceForWidth(window.innerWidth), {
        onSuccess: () => toast.success(t('punch.checkedInToast')),
        onError,
      })
    } else {
      checkOut.mutate(undefined, {
        onSuccess: () => toast.success(t('punch.checkedOutToast')),
        onError,
      })
    }
  }

  function startFix() {
    if (!open) return
    const nowIso = new Date(
      new Date(data.serverNow).getTime() + (Date.now() - fetchedAt),
    ).toISOString()
    setFixing({ entry: open, nowIso })
  }

  const needsFix =
    open !== null &&
    (tooLong || (failed?.error instanceof ApiError && failed.error.code === 'time.shift_too_long'))

  return (
    <>
      <CardHeader>
        <CardTitle>{t('punch.title')}</CardTitle>
        <Badge variant={open ? 'success' : 'neutral'}>
          {open ? t('punch.statusIn') : t('punch.statusOut')}
        </Badge>
      </CardHeader>
      <CardContent className="items-stretch gap-4">
        <div className="text-center">
          <p
            role="timer"
            aria-live="off"
            className="text-5xl leading-none font-bold tracking-tight tabular-nums"
          >
            <span className="sr-only">
              {open ? t('punch.elapsedLabel') : t('punch.workedTodayLabel')}:{' '}
            </span>
            {open ? formatClock(elapsed) : formatMinutes(data.workedMinutesToday)}
          </p>
          <p className="mt-2 text-sm text-muted">
            {open
              ? t('punch.since', { time: formatClockTime(open.checkInAt, tz) })
              : t('punch.workedToday')}
          </p>
        </div>

        <Button
          variant={open ? 'accent' : 'default'}
          className="h-16 min-h-14 w-full text-lg [&_svg]:size-5"
          disabled={busy || (open !== null && tooLong)}
          aria-busy={busy}
          onClick={() => run(open ? 'out' : 'in')}
        >
          {open ? <LogOut aria-hidden="true" /> : <LogIn aria-hidden="true" />}
          {open ? t('punch.checkOut') : t('punch.checkIn')}
        </Button>

        {failed && (
          <div
            role="alert"
            className="flex flex-col items-start gap-2 rounded-lg border border-danger bg-danger-soft p-3 text-danger-soft-fg"
          >
            <p className="flex items-start gap-2 font-semibold">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {message(failed.error)}
            </p>
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 sm:min-h-8"
              disabled={busy}
              onClick={() => run(failed.action)}
            >
              {t('punch.retry')}
            </Button>
          </div>
        )}

        {open && (fromEarlierDay || needsFix) && (
          <div
            role="status"
            className="flex flex-col items-start gap-2 rounded-lg bg-warning-soft p-3 text-warning-soft-fg"
          >
            <p className="flex items-start gap-2 font-semibold">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t('punch.forgot', {
                date: formatDate(parseIsoDate(open.workDate), { dateStyle: 'medium' }),
                time: formatClockTime(open.checkInAt, tz),
              })}
            </p>
            <p className="text-sm">{t('punch.forgotHint')}</p>
            <Button variant="outline" size="sm" className="min-h-11 sm:min-h-8" onClick={startFix}>
              {t('punch.fix')}
            </Button>
          </div>
        )}

        <dl className="grid grid-cols-2 gap-3 rounded-lg bg-sunken p-3 text-center">
          <div>
            <dt className="text-xs font-semibold text-muted">{t('punch.today')}</dt>
            <dd className="text-lg font-bold tabular-nums">
              {formatMinutes(data.workedMinutesToday + liveMinutes)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-muted">{t('punch.week')}</dt>
            <dd className="text-lg font-bold tabular-nums">
              {formatMinutes(data.workedMinutesWeek + liveMinutes)}
            </dd>
          </div>
        </dl>

        {showLink && (
          <Button asChild variant="outline" className="self-start">
            <Link to="/time">
              {t('punch.openTime')}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        )}
      </CardContent>

      {fixing && (
        <EntryDialog
          entry={fixing.entry}
          forgotten
          tz={tz}
          nowIso={fixing.nowIso}
          onClose={() => setFixing(null)}
        />
      )}
    </>
  )
}

/** One-tap check-in / check-out with a live timer. Used on /time and on the home page. */
export function PunchCard({ showLink = false }: { showLink?: boolean }) {
  const query = useTimeToday()
  return (
    <Card>
      <QueryBoundary query={query} rows={3}>
        {(data) => <PunchBody data={data} fetchedAt={query.dataUpdatedAt} showLink={showLink} />}
      </QueryBoundary>
    </Card>
  )
}
