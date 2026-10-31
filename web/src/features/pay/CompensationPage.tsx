import { useState } from 'react'
import { Link } from 'react-router'
import { Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useCompHistory, useCompSummary, useRewards } from '@/api/queries'
import { PageHeader } from '@/components/PageHeader'
import { PeriodNav } from '@/components/PeriodNav'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import { CompView } from './CompView'

export function CompensationPage() {
  const { t } = useTranslation('pay')
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  const summary = useCompSummary()
  const history = useCompHistory()
  const rewards = useRewards(year)

  return (
    <>
      <PageHeader
        title={t('comp.title')}
        description={t('comp.description')}
        actions={
          <Button asChild variant="outline">
            <Link to="/pay">
              <Wallet aria-hidden="true" />
              {t('nav.payslips')}
            </Link>
          </Button>
        }
      />
      <div className="mb-4">
        <PeriodNav
          ariaLabel={t('rewards.yearNav')}
          label={String(year)}
          onPrev={() => setYear(year - 1)}
          onNext={() => setYear(year + 1)}
          onToday={year === thisYear ? undefined : () => setYear(thisYear)}
          todayLabel={t('rewards.thisYear')}
        />
      </div>
      <QueryBoundary query={summary} rows={4}>
        {(s) => (
          <QueryBoundary query={history} rows={3}>
            {(h) => (
              <QueryBoundary query={rewards} rows={3}>
                {(r) => <CompView summary={s} history={h} rewards={r} />}
              </QueryBoundary>
            )}
          </QueryBoundary>
        )}
      </QueryBoundary>
    </>
  )
}
