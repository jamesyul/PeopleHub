import { ArrowRight, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useMyCourses, usePayslips, useTeamReviews } from '@/api/queries'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatCurrency } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { formatMonth } from '@/lib/time'

const MAX_ROWS = 3

/** Employees: open and overdue courses at a glance. */
export function LearningCard() {
  const { t } = useTranslation('home')
  const loc = useLocalized()
  const query = useMyCourses()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('learning.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <QueryBoundary query={query} rows={2}>
          {(rows) => {
            const open = rows.filter((r) => r.status !== 'Completed')
            const overdue = open.filter((r) => r.overdue)
            return open.length === 0 ? (
              <CardDescription>{t('learning.none')}</CardDescription>
            ) : (
              <>
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  {t('learning.open', { count: open.length })}
                  {overdue.length > 0 && (
                    <Badge variant="danger">
                      <TriangleAlert aria-hidden="true" />
                      {t('learning.overdue', { count: overdue.length })}
                    </Badge>
                  )}
                </p>
                <ul className="flex flex-col gap-1 text-sm">
                  {[...overdue, ...open.filter((r) => !r.overdue)].slice(0, MAX_ROWS).map((r) => (
                    <li key={r.id} className="truncate font-semibold">
                      {loc(r.titleEn, r.titleEs)}
                    </li>
                  ))}
                </ul>
              </>
            )
          }}
        </QueryBoundary>
        <Button asChild variant="outline" className="self-start">
          <Link to="/learning">
            {t('learning.go')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}

/** Employees: the most recent payslip. */
export function PayslipCard() {
  const { t } = useTranslation('home')
  const query = usePayslips(new Date().getFullYear())
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('payslip.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <QueryBoundary query={query} rows={2}>
          {(rows) => {
            const last = [...rows].sort((a, b) => b.periodMonth - a.periodMonth)[0]
            return last ? (
              <>
                <CardDescription>{formatMonth(last.periodYear, last.periodMonth)}</CardDescription>
                <p className="text-2xl font-bold tabular-nums">
                  {formatCurrency(last.net, last.currency)}{' '}
                  <span className="text-sm font-semibold text-muted">{t('payslip.net')}</span>
                </p>
              </>
            ) : (
              <CardDescription>{t('payslip.none')}</CardDescription>
            )
          }}
        </QueryBoundary>
        <Button asChild variant="outline" className="self-start">
          <Link to="/pay">
            {t('payslip.go')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}

/** Managers: how many reviews of the team still wait for them. */
export function TeamReviewsCard() {
  const { t } = useTranslation('home')
  const query = useTeamReviews()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('teamReviews.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <QueryBoundary query={query} rows={2}>
          {(rows) => {
            const waiting = rows.filter((r) => r.canEditManager).length
            const toShare = rows.filter((r) => r.canShare).length
            return rows.length === 0 ? (
              <CardDescription>{t('teamReviews.none')}</CardDescription>
            ) : (
              <ul className="flex flex-col gap-1 text-sm">
                <li>{t('teamReviews.total', { count: rows.length })}</li>
                <li>{t('teamReviews.waiting', { count: waiting })}</li>
                <li>{t('teamReviews.toShare', { count: toShare })}</li>
              </ul>
            )
          }}
        </QueryBoundary>
        <Button asChild variant="outline" className="self-start">
          <Link to="/team/performance">
            {t('teamReviews.go')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}
