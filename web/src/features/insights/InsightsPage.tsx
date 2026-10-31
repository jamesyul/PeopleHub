import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useInsights, useOrgs, useUsage } from '@/api/queries'
import type { CountItem, Insights, Usage } from '@/api/types'
import { ChartCard } from '@/components/charts/ChartCard'
import { BarList, Columns, SERIES, StackedBar, type BarItem } from '@/components/charts/charts'
import { FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Select } from '@/components/ui/select'
import { Card } from '@/components/ui/card'
import { parseIsoDate } from '@/lib/dates'
import { formatDate, formatNumber } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useCan } from '@/lib/permissions'

const num = (n: number) => formatNumber(n, { maximumFractionDigits: 1 })

function useBarItems() {
  const loc = useLocalized()
  return (list: CountItem[]): BarItem[] =>
    list.map((c) => ({
      key: c.key,
      label: loc(c.labelEn, c.labelEs) || c.key,
      value: c.value,
      display: num(c.value),
    }))
}

function Kpi({ label, value }: { label: string; value: ReactNode }) {
  return (
    <Card className="gap-1 p-4">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="text-3xl leading-none font-bold tabular-nums">{value}</p>
    </Card>
  )
}

const countTable = (items: BarItem[]) => items.map((i) => [i.label, i.display])

/** A week counts as sent when it is Submitted or Approved. */
export const sentCount = (w: { submitted: number; approved: number }) => w.submitted + w.approved

/**
 * Month series: short month names (year only on the first column and where the year changes) for the
 * chart, long "month year" for the table. Keys that are not yyyy-MM keep the API label.
 */
export function monthLabels(keys: string[], locale: string): { short: string[]; long: string[] } {
  const short = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
  const shortYear = new Intl.DateTimeFormat(locale, {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  })
  const long = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
  let lastYear = ''
  const out = { short: [] as string[], long: [] as string[] }
  for (const key of keys) {
    const m = /^(\d{4})-(\d{2})/.exec(key)
    if (!m) {
      out.short.push(key)
      out.long.push(key)
      continue
    }
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1))
    out.short.push((m[1] === lastYear ? short : shortYear).format(d))
    out.long.push(long.format(d))
    lastYear = m[1]!
  }
  return out
}

/** Counts as one stacked bar; colours follow the order of the items (fixed series order). */
function statusSegments(items: BarItem[]) {
  return items.map((i, n) => ({
    key: i.key,
    label: i.label,
    value: i.value,
    tone: SERIES[n % SERIES.length]!.bar,
  }))
}

function PeopleDashboard({ data }: { data: Insights }) {
  const { t } = useTranslation('insights')
  const items = useBarItems()
  const headcount = items(data.headcountByOrg)
  const { i18n } = useTranslation()
  const withMonths = (list: CountItem[]) => {
    const base = items(list)
    const names = monthLabels(
      list.map((c) => c.key),
      i18n.language,
    )
    return {
      bars: base.map((b, n) => ({ ...b, label: names.short[n] ?? b.label })),
      rows: base.map((b, n) => [names.long[n] ?? b.label, b.display]),
    }
  }
  const hires = withMonths(data.hiresByMonth)
  const absence = withMonths(data.absenceDaysByMonth)
  const learning = items(data.learningByStatus)
  const overdue = items(data.overdueMandatoryByCourse)
  const reviews = items(data.reviewsByStatus)
  const reqs = items(data.requisitionsByStatus)
  const stages = items(data.applicationsByStage)
  const weeks = [...data.timeCompliance].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  const cols = (label: string) => [label, t('col.value')]

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t('people.kpis')}>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-5" role="list">
          <li>
            <Kpi label={t('people.people')} value={num(data.people)} />
          </li>
          <li>
            <Kpi label={t('people.active')} value={num(data.active)} />
          </li>
          <li>
            <Kpi label={t('people.onLeave')} value={num(data.onLeave)} />
          </li>
          <li>
            <Kpi label={t('people.outToday')} value={num(data.outToday)} />
          </li>
          <li>
            <Kpi label={t('people.pendingAbsence')} value={num(data.pendingAbsenceRequests)} />
          </li>
        </ul>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title={t('chart.headcount')}
          table={{ headers: cols(t('col.org')), rows: countTable(headcount) }}
        >
          <BarList items={headcount} />
        </ChartCard>
        <ChartCard
          title={t('chart.hires')}
          description={t('chart.last12')}
          table={{ headers: cols(t('col.month')), rows: hires.rows }}
        >
          <Columns items={hires.bars} />
        </ChartCard>
        <ChartCard
          title={t('chart.absence')}
          description={t('chart.absenceHint')}
          table={{ headers: cols(t('col.month')), rows: absence.rows }}
        >
          <Columns items={absence.bars} tone="bg-info" />
        </ChartCard>
        <ChartCard
          title={t('chart.compliance')}
          description={t('chart.complianceHint')}
          table={{
            headers: [
              t('col.week'),
              t('col.expected'),
              t('col.submitted'),
              t('col.approved'),
              t('col.sent'),
            ],
            rows: weeks.map((w) => [
              formatDate(parseIsoDate(w.weekStart)),
              w.expected,
              w.submitted,
              w.approved,
              sentCount(w),
            ]),
          }}
        >
          <BarList
            items={weeks.map((w) => ({
              key: w.weekStart,
              label: formatDate(parseIsoDate(w.weekStart), { day: 'numeric', month: 'short' }),
              value: sentCount(w),
              display: `${sentCount(w)}/${w.expected}`,
            }))}
            max={Math.max(1, ...weeks.map((w) => w.expected))}
          />
        </ChartCard>
        <ChartCard
          title={t('chart.learning')}
          table={{ headers: cols(t('col.status')), rows: countTable(learning) }}
        >
          <StackedBar segments={statusSegments(learning)} label={t('chart.learning')} />
        </ChartCard>
        <ChartCard
          title={t('chart.overdue')}
          description={t('chart.overdueHint')}
          empty={t('chart.nothingOverdue')}
          table={{ headers: cols(t('col.course')), rows: countTable(overdue) }}
        >
          <BarList items={overdue} tone="bg-danger" />
        </ChartCard>
        <ChartCard
          title={t('chart.reviews', { cycle: data.reviewCycle ?? t('chart.noCycle') })}
          table={{ headers: cols(t('col.status')), rows: countTable(reviews) }}
        >
          <StackedBar segments={statusSegments(reviews)} label={t('chart.reviewsLabel')} />
        </ChartCard>
        <ChartCard
          title={t('chart.reqs')}
          table={{ headers: cols(t('col.status')), rows: countTable(reqs) }}
        >
          <BarList items={reqs} />
        </ChartCard>
        <ChartCard
          title={t('chart.pipeline')}
          table={{ headers: cols(t('col.stage')), rows: countTable(stages) }}
        >
          <BarList items={stages} />
        </ChartCard>
      </div>
    </div>
  )
}

function UsageDashboard({ data }: { data: Usage }) {
  const { t } = useTranslation('insights')
  const loc = useLocalized()
  const items = useBarItems()
  const audit = items(data.auditLast30DaysByEntity)
  return (
    <div className="flex flex-col gap-6">
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="list">
        <li>
          <Kpi label={t('usage.activeUsers')} value={num(data.activeUsers)} />
        </li>
        <li>
          <Kpi label={t('usage.lockedUsers')} value={num(data.lockedUsers)} />
        </li>
        <li>
          <Kpi label={t('usage.pendingTasks')} value={num(data.pendingTasks)} />
        </li>
      </ul>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title={t('usage.processes')}
          table={{
            headers: [
              t('col.process'),
              t('usage.inProgress'),
              t('usage.completed'),
              t('usage.denied'),
              t('usage.cancelled'),
            ],
            rows: data.processes.map((p) => [
              loc(p.labelEn, p.labelEs),
              p.inProgress,
              p.completed,
              p.denied,
              p.cancelled,
            ]),
          }}
        >
          <BarList
            items={data.processes.map((p) => ({
              key: p.key,
              label: loc(p.labelEn, p.labelEs),
              value: p.inProgress + p.completed + p.denied + p.cancelled,
              display: num(p.inProgress + p.completed + p.denied + p.cancelled),
            }))}
          />
        </ChartCard>
        <ChartCard
          title={t('usage.audit')}
          description={t('usage.auditHint')}
          table={{ headers: [t('col.entity'), t('col.value')], rows: countTable(audit) }}
        >
          <BarList items={audit} tone="bg-info" />
        </ChartCard>
      </div>
      <p className="text-sm text-muted">{t('usage.privacy')}</p>
    </div>
  )
}

export function InsightsPage() {
  const { t } = useTranslation('insights')
  const can = useCan()
  const [orgId, setOrgId] = useState('')
  const orgs = useOrgs()
  const people = can('insights.people')
  const system = can('insights.system')
  const insights = useInsights(orgId ? Number(orgId) : undefined, people)
  const usage = useUsage(system)

  return (
    <>
      <PageHeader
        title={t('title')}
        description={people ? t('description') : t('descriptionSystem')}
      />
      {people && (
        <section aria-labelledby="people-dash" className="mb-10 flex flex-col gap-4">
          <h2 id="people-dash" className="text-lg font-semibold">
            {t('people.title')}
          </h2>
          {can('insights.people', 'Org') && (
            <div className="w-full max-w-xs">
              <FormField label={t('people.org')}>
                <Select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
                  <option value="">{t('people.allOrgs')}</option>
                  {orgs.data?.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
          )}
          <QueryBoundary query={insights} rows={4}>
            {(d) => <PeopleDashboard data={d} />}
          </QueryBoundary>
        </section>
      )}
      {system && (
        <section aria-labelledby="usage-dash" className="flex flex-col gap-4">
          <h2 id="usage-dash" className="text-lg font-semibold">
            {t('usage.title')}
          </h2>
          <QueryBoundary query={usage} rows={3}>
            {(d) => <UsageDashboard data={d} />}
          </QueryBoundary>
        </section>
      )}
    </>
  )
}
