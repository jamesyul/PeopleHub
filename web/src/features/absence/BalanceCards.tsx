import { useTranslation } from 'react-i18next'
import { useBalances, useRequestableTypes } from '@/api/queries'
import type { Balance } from '@/api/types'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { tokenStyle } from '@/lib/colorToken'
import { formatNumber } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { cn } from '@/lib/utils'

const num = (n: number) => formatNumber(n, { maximumFractionDigits: 1 })

function BalanceCard({ balance, hours }: { balance: Balance; hours: boolean }) {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  const unit = hours ? 'hours' : 'days'
  const used = balance.taken + balance.pending
  const pct =
    balance.entitlement > 0 ? Math.min(100, Math.round((used / balance.entitlement) * 100)) : 0
  const negative = balance.available < 0
  return (
    <Card className="gap-3 p-4">
      <CardHeader>
        <CardTitle as="h3" className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={cn('size-3 shrink-0 rounded-full', tokenStyle(balance.colorToken).bar)}
          />
          {loc(balance.nameEn, balance.nameEs)}
        </CardTitle>
      </CardHeader>
      <p className={cn('text-3xl leading-none font-bold tabular-nums', negative && 'text-danger')}>
        {num(balance.available)}{' '}
        <span className="text-sm font-semibold text-muted">
          {t(`balance.${unit}`, { count: balance.available })} {t('balance.available')}
        </span>
      </p>
      {balance.entitlement > 0 && (
        <div
          role="img"
          aria-label={t('balance.usedOf', { used: num(used), total: num(balance.entitlement) })}
          className="h-2 overflow-hidden rounded-full bg-sunken"
        >
          <div
            className={cn('h-full rounded-full', tokenStyle(balance.colorToken).bar)}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-muted">{t('balance.entitlement')}</dt>
          <dd className="text-sm font-semibold tabular-nums">{num(balance.entitlement)}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('balance.taken')}</dt>
          <dd className="text-sm font-semibold tabular-nums">{num(balance.taken)}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('balance.pending')}</dt>
          <dd className="text-sm font-semibold tabular-nums">{num(balance.pending)}</dd>
        </div>
      </dl>
      {balance.allowNegative && <p className="text-xs text-muted">{t('balance.negativeOk')}</p>}
    </Card>
  )
}

/** One card per absence type for the year: available first, then entitlement / taken / pending. */
export function BalanceCards({ year, employeeId }: { year: number; employeeId?: number }) {
  const { t } = useTranslation('absence')
  const query = useBalances(year, employeeId)
  const types = useRequestableTypes()
  return (
    <QueryBoundary
      query={query}
      isEmpty={(d) => d.length === 0}
      emptyTitle={t('balance.empty')}
      emptyText={t('balance.emptyText')}
      rows={3}
    >
      {(rows) => (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((b) => (
            <li key={b.absenceTypeId}>
              <BalanceCard
                balance={b}
                hours={
                  types.data?.absenceTypes.find((x) => x.id === b.absenceTypeId)?.unit === 'Hours'
                }
              />
            </li>
          ))}
        </ul>
      )}
    </QueryBoundary>
  )
}
