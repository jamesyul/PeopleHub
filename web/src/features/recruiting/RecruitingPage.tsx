import { useState } from 'react'
import { KanbanSquare, Pencil, Plus, Send } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRecruitingMutations, useRequisitions } from '@/api/queries'
import type { Requisition } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useApiError } from '@/lib/useApiError'
import { Pipeline } from './Pipeline'
import { RequisitionDialog } from './RequisitionDialog'

const day = (s: string | null) => (s ? formatDate(parseIsoDate(s)) : '-')

export function RecruitingPage() {
  const { t } = useTranslation('recruiting')
  const { notify } = useApiError()
  const query = useRequisitions()
  const { submitRequisition } = useRecruitingMutations()
  const [editing, setEditing] = useState<Requisition | 'new' | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" />
            {t('req.newTitle')}
          </Button>
        }
      />
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('req.empty')}
        emptyText={t('req.emptyText')}
        rows={4}
      >
        {(rows) => {
          const selected = rows.find((r) => r.id === selectedId) ?? null
          return (
            <div className="flex flex-col gap-8">
              <DataTable
                caption={t('title')}
                rows={rows}
                rowKey={(r) => r.id}
                columns={[
                  {
                    header: t('req.position'),
                    cell: (r) => (
                      <span>
                        <span className="font-semibold">{r.positionTitle}</span>
                        <span className="block text-xs text-muted">{r.orgName}</span>
                      </span>
                    ),
                  },
                  { header: t('req.manager'), cell: (r) => r.hiringManagerName },
                  { header: t('req.openings'), cell: (r) => r.openings },
                  { header: t('req.status'), cell: (r) => <StatusBadge status={r.status} /> },
                  { header: t('req.candidates'), cell: (r) => r.applications },
                  { header: t('req.closing'), cell: (r) => day(r.closingDate) },
                  {
                    header: t('req.actions'),
                    cell: (r) => (
                      <span className="flex flex-wrap justify-end gap-2 sm:justify-start">
                        <Button
                          size="sm"
                          variant={selectedId === r.id ? 'default' : 'outline'}
                          className="min-h-11 sm:min-h-8"
                          aria-pressed={selectedId === r.id}
                          onClick={() => setSelectedId(selectedId === r.id ? null : r.id)}
                        >
                          <KanbanSquare aria-hidden="true" />
                          {t('req.pipeline')}
                          <span className="sr-only"> {r.positionTitle}</span>
                        </Button>
                        {r.status === 'Draft' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="min-h-11 sm:min-h-8"
                              onClick={() => setEditing(r)}
                            >
                              <Pencil aria-hidden="true" />
                              {t('req.edit')}
                              <span className="sr-only"> {r.positionTitle}</span>
                            </Button>
                            <Button
                              size="sm"
                              className="min-h-11 sm:min-h-8"
                              disabled={submitRequisition.isPending}
                              onClick={() =>
                                submitRequisition.mutate(r.id, {
                                  onSuccess: () => toast.success(t('req.submitted')),
                                  onError: notify,
                                })
                              }
                            >
                              <Send aria-hidden="true" />
                              {t('req.submit')}
                              <span className="sr-only"> {r.positionTitle}</span>
                            </Button>
                          </>
                        )}
                      </span>
                    ),
                  },
                ]}
              />
              {selected ? (
                <Pipeline key={selected.id} requisition={selected} />
              ) : (
                <p className="text-sm text-muted">{t('pipeline.pick')}</p>
              )}
            </div>
          )
        }}
      </QueryBoundary>
      {editing && (
        <RequisitionDialog
          requisition={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
