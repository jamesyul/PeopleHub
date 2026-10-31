import { useTranslation } from 'react-i18next'
import { useTeamLearning } from '@/api/queries'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useLocalized } from '@/lib/localized'

export function TeamLearningPage() {
  const { t } = useTranslation('learning')
  const loc = useLocalized()
  const query = useTeamLearning()
  return (
    <>
      <PageHeader title={t('team.title')} description={t('team.description')} />
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('team.empty')}
        emptyText={t('team.emptyText')}
        rows={5}
      >
        {(rows) => (
          <DataTable
            caption={t('team.title')}
            rows={[...rows].sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name))}
            rowKey={(r) => r.employeeId}
            columns={[
              {
                header: t('team.person'),
                cell: (r) => <PersonChip id={r.employeeId} name={r.name} />,
              },
              { header: t('team.assigned'), cell: (r) => r.assigned },
              { header: t('team.inProgress'), cell: (r) => r.inProgress },
              { header: t('team.completed'), cell: (r) => r.completed },
              {
                header: t('team.overdue'),
                cell: (r) =>
                  r.overdue > 0 ? <Badge variant="danger">{r.overdue}</Badge> : <span>0</span>,
              },
              {
                header: t('team.open'),
                cell: (r) =>
                  r.open.length === 0 ? (
                    '-'
                  ) : (
                    <details className="text-left">
                      <summary className="min-h-11 cursor-pointer py-2 font-semibold text-brand sm:min-h-8">
                        {t('team.showOpen', { count: r.open.length })}
                      </summary>
                      <ul className="mt-1 flex flex-col gap-1 text-sm">
                        {r.open.map((o) => (
                          <li key={o.id}>
                            {loc(o.titleEn, o.titleEs)}
                            {o.dueDate && (
                              <span className="text-muted">
                                {' '}
                                - {t('course.due', { date: formatDate(parseIsoDate(o.dueDate)) })}
                              </span>
                            )}
                            {o.overdue && (
                              <Badge variant="danger" className="ml-2">
                                {t('course.overdue')}
                              </Badge>
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ),
              },
            ]}
          />
        )}
      </QueryBoundary>
    </>
  )
}
