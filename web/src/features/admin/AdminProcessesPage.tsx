import { useTranslation } from 'react-i18next'
import { useBpDefinitions } from '@/api/queries'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Card, CardTitle } from '@/components/ui/card'
import { useLocalized } from '@/lib/localized'

/** Read-only viewer of business process definitions (GET /bp/definitions). */
export function AdminProcessesPage() {
  const { t } = useTranslation('admin')
  const loc = useLocalized()
  const query = useBpDefinitions()
  return (
    <>
      <PageHeader title={t('processes.title')} description={t('processes.description')} />
      <QueryBoundary
        query={query}
        isEmpty={(r) => r.length === 0}
        emptyTitle={t('processes.empty')}
      >
        {(defs) => (
          <ul className="flex flex-col gap-6">
            {defs.map((d) => (
              <li key={d.key}>
                <Card>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{loc(d.nameEn, d.nameEs)}</CardTitle>
                    <code className="text-xs text-muted">{d.key}</code>
                    <Badge variant={d.isActive ? 'success' : 'neutral'}>
                      {d.isActive ? t('types.active') : t('types.inactive')}
                    </Badge>
                  </div>
                  <DataTable
                    caption={loc(d.nameEn, d.nameEs)}
                    rows={d.steps}
                    rowKey={(s) => s.order}
                    columns={[
                      { header: t('processes.order'), cell: (s) => s.order },
                      { header: t('processes.step'), cell: (s) => loc(s.nameEn, s.nameEs) },
                      { header: t('processes.kind'), cell: (s) => t(`processes.kinds.${s.kind}`) },
                      {
                        header: t('processes.assignee'),
                        cell: (s) =>
                          `${t(`processes.rules.${s.assigneeRule}`)}${s.assigneeParam ? ` (${s.assigneeParam})` : ''}`,
                      },
                      {
                        header: t('processes.due'),
                        cell: (s) =>
                          s.dueInDays === null ? '-' : t('processes.days', { count: s.dueInDays }),
                      },
                    ]}
                  />
                </Card>
              </li>
            ))}
          </ul>
        )}
      </QueryBoundary>
    </>
  )
}
