import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useBalances, useTeamCalendar } from '@/api/queries'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PunchCard } from '@/features/time/PunchCard'
import { tokenStyle } from '@/lib/colorToken'
import { toIsoDate } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { cn } from '@/lib/utils'

/** Check-in / check-out straight from home (the same punch card as /time). */
export function CheckInCard() {
  return <PunchCard showLink />
}

/** Available days per type for this year, with a link to request time off. */
export function BalanceCard() {
  const { t } = useTranslation('home')
  const loc = useLocalized()
  const query = useBalances(new Date().getFullYear())
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('balance.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <QueryBoundary
          query={query}
          isEmpty={(d) => d.length === 0}
          emptyTitle={t('balance.empty')}
          rows={2}
        >
          {(rows) => (
            <ul className="flex flex-col gap-2">
              {rows
                .filter((b) => b.entitlement > 0 || b.taken > 0 || b.pending > 0)
                .map((b) => (
                  <li key={b.absenceTypeId} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-sm">
                      <span
                        aria-hidden="true"
                        className={cn('size-3 rounded-full', tokenStyle(b.colorToken).bar)}
                      />
                      {loc(b.nameEn, b.nameEs)}
                    </span>
                    <span className="text-lg font-bold tabular-nums">
                      {formatNumber(b.available, { maximumFractionDigits: 1 })}
                      <span className="ml-1 text-xs font-semibold text-muted">
                        {t('balance.days', { count: b.available })}
                      </span>
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </QueryBoundary>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/absence/new">{t('balance.request')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/absence">
              {t('balance.open')}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

const MAX_NAMES = 6

/** Managers: who in their team is off today (pending requests count too, marked as such). */
export function TeamOutCard() {
  const { t } = useTranslation('home')
  const today = toIsoDate()
  const query = useTeamCalendar(today, today)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('teamOut.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <QueryBoundary query={query} rows={2}>
          {(rows) => {
            const off = rows.filter((r) => r.items.length > 0)
            return off.length === 0 ? (
              <CardDescription>{t('teamOut.nobody')}</CardDescription>
            ) : (
              <>
                <CardDescription>{t('teamOut.count', { count: off.length })}</CardDescription>
                <ul className="flex flex-col gap-1 text-sm">
                  {off.slice(0, MAX_NAMES).map((r) => (
                    <li key={r.employeeId} className="font-semibold">
                      {r.name}
                      {r.items.every((i) => i.status === 'Pending') && (
                        <span className="ml-2 font-normal text-muted">
                          ({t('teamOut.pending')})
                        </span>
                      )}
                    </li>
                  ))}
                  {off.length > MAX_NAMES && (
                    <li className="text-muted">
                      {t('teamOut.more', { count: off.length - MAX_NAMES })}
                    </li>
                  )}
                </ul>
              </>
            )
          }}
        </QueryBoundary>
        <Button asChild variant="outline" className="self-start">
          <Link to="/absence/team">
            {t('teamOut.open')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}
