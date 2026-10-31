import { useTranslation } from 'react-i18next'
import type { CompRow, CompSummary, RewardItem } from '@/api/types'
import { ChartCard } from '@/components/charts/ChartCard'
import { Donut, type Slice } from '@/components/charts/charts'
import { DataTable } from '@/components/DataTable'
import { Badge } from '@/components/ui/badge'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { parseIsoDate } from '@/lib/dates'
import { formatCurrency, formatDate } from '@/lib/format'
import { useLocalized } from '@/lib/localized'

const MAX_SLICES = 6
const day = (s: string) => formatDate(parseIsoDate(s))

function Salary({ row }: { row: CompRow }) {
  const { t } = useTranslation('pay')
  return (
    <>
      {formatCurrency(row.baseSalary, row.currency)}{' '}
      <span className="text-sm font-normal text-muted">{t(`frequency.${row.payFrequency}`)}</span>
    </>
  )
}

/** Total Rewards as a donut (largest items, the rest folded into "Other") + the full table. */
export function RewardsChart({ items, currency }: { items: RewardItem[]; currency: string }) {
  const { t } = useTranslation('pay')
  const loc = useLocalized()
  const sorted = [...items].sort((a, b) => b.annualValue - a.annualValue)
  const head = sorted.slice(0, MAX_SLICES - 1)
  const rest = sorted.slice(MAX_SLICES - 1)
  const slices: Slice[] = head.map((i, n) => ({
    key: `${i.category}-${n}`,
    label: loc(i.nameEn, i.nameEs),
    value: i.annualValue,
    display: formatCurrency(i.annualValue, currency),
  }))
  if (rest.length > 0) {
    const sum = rest.reduce((s, i) => s + i.annualValue, 0)
    slices.push({
      key: 'other',
      label: t('rewards.other'),
      value: sum,
      display: formatCurrency(sum, currency),
    })
  }
  const total = items.reduce((s, i) => s + i.annualValue, 0)
  return (
    <ChartCard
      title={t('rewards.title')}
      description={t('rewards.description')}
      empty={t('rewards.empty')}
      table={{
        headers: [
          t('rewards.item'),
          t('rewards.category'),
          t('rewards.value'),
          t('rewards.paidBy'),
        ],
        rows: sorted.map((i) => [
          loc(i.nameEn, i.nameEs),
          t(`category.${i.category}`),
          formatCurrency(i.annualValue, currency),
          i.isEmployerCost ? t('rewards.employer') : t('rewards.you'),
        ]),
      }}
    >
      <Donut
        slices={slices}
        centre={formatCurrency(total, currency)}
        centreLabel={t('rewards.perYear')}
      />
    </ChartCard>
  )
}

/** Salary, upcoming change, bonuses, Total Rewards and history. Shared by "my pay" and the HR view. */
export function CompView({
  summary,
  history,
  rewards,
}: {
  summary: CompSummary
  history: CompRow[]
  rewards: RewardItem[]
}) {
  const { t } = useTranslation('pay')
  const reason = (c: string | null) => (c ? t(`reason.${c}`, { defaultValue: c }) : '-')
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('comp.current')}</CardTitle>
            {summary.current?.grade && <Badge variant="brand">{summary.current.grade}</Badge>}
          </CardHeader>
          {summary.current ? (
            <>
              <p className="text-3xl leading-none font-bold tabular-nums">
                <Salary row={summary.current} />
              </p>
              <CardDescription>
                {t('comp.since', { date: day(summary.current.effectiveFrom) })}
              </CardDescription>
            </>
          ) : (
            <CardDescription>{t('comp.none')}</CardDescription>
          )}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t('comp.upcoming')}</CardTitle>
          </CardHeader>
          {summary.upcoming ? (
            <>
              <p className="text-3xl leading-none font-bold tabular-nums">
                <Salary row={summary.upcoming} />
              </p>
              <CardDescription>
                {t('comp.from', { date: day(summary.upcoming.effectiveFrom) })} -{' '}
                {reason(summary.upcoming.reasonCode)}
                {summary.upcoming.grade ? ` - ${summary.upcoming.grade}` : ''}
              </CardDescription>
            </>
          ) : (
            <CardDescription>{t('comp.noUpcoming')}</CardDescription>
          )}
        </Card>
      </div>

      <section aria-labelledby="bonus-title" className="flex flex-col gap-3">
        <h2 id="bonus-title" className="text-lg font-semibold">
          {t('bonus.title')}
        </h2>
        {summary.bonuses.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong bg-surface p-6 text-center text-muted">
            {t('bonus.empty')}
          </p>
        ) : (
          <DataTable
            caption={t('bonus.title')}
            rows={summary.bonuses}
            rowKey={(b) => b.id}
            columns={[
              { header: t('bonus.plan'), cell: (b) => `${b.planName} ${b.year}` },
              {
                header: t('bonus.target'),
                cell: (b) => formatCurrency(b.targetAmount, summary.currency),
              },
              {
                header: t('bonus.awarded'),
                cell: (b) =>
                  b.awardedAmount === null
                    ? '-'
                    : formatCurrency(b.awardedAmount, summary.currency),
              },
              {
                header: t('bonus.status'),
                cell: (b) => <Badge>{t(`bonusStatus.${b.status}`)}</Badge>,
              },
              { header: t('bonus.paid'), cell: (b) => (b.paidDate ? day(b.paidDate) : '-') },
            ]}
          />
        )}
      </section>

      <RewardsChart items={rewards} currency={summary.currency} />

      <section aria-labelledby="hist-title" className="flex flex-col gap-3">
        <h2 id="hist-title" className="text-lg font-semibold">
          {t('history.title')}
        </h2>
        {history.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong bg-surface p-6 text-center text-muted">
            {t('history.empty')}
          </p>
        ) : (
          <DataTable
            caption={t('history.title')}
            rows={history}
            rowKey={(r) => r.id}
            columns={[
              {
                header: t('history.period'),
                cell: (r) =>
                  `${day(r.effectiveFrom)} - ${r.effectiveTo ? day(r.effectiveTo) : t('history.now')}`,
              },
              { header: t('history.salary'), cell: (r) => <Salary row={r} /> },
              { header: t('history.grade'), cell: (r) => r.grade ?? '-' },
              { header: t('history.reason'), cell: (r) => reason(r.reasonCode) },
            ]}
          />
        )}
      </section>
    </div>
  )
}
