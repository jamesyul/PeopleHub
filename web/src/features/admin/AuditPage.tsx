import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAudit } from '@/api/queries'
import { DataTable } from '@/components/DataTable'
import { FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { Pagination } from '@/components/Pagination'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Input } from '@/components/ui/input'
import { formatDate } from '@/lib/format'
import { useDebounce } from '@/lib/useDebounce'

const PAGE_SIZE = 20

function prettyJson(s: string) {
  try {
    return JSON.stringify(JSON.parse(s), null, 2)
  } catch {
    return s
  }
}

export function AuditPage() {
  const { t } = useTranslation('admin')
  const [entity, setEntity] = useState('')
  const [entityId, setEntityId] = useState('')
  const [actor, setActor] = useState('')
  const [page, setPage] = useState(1)
  const dEntity = useDebounce(entity.trim(), 300)
  const dEntityId = useDebounce(entityId.trim(), 300)
  const dActor = useDebounce(actor.trim(), 300)
  const query = useAudit({
    entity: dEntity || undefined,
    entityId: dEntityId || undefined,
    actorId: /^\d+$/.test(dActor) ? Number(dActor) : undefined,
    page,
    pageSize: PAGE_SIZE,
  })
  const filter = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.value)
    setPage(1)
  }
  return (
    <>
      <PageHeader title={t('audit.title')} description={t('audit.description')} />
      <form
        role="search"
        onSubmit={(e) => e.preventDefault()}
        className="mb-6 grid gap-3 sm:grid-cols-3"
      >
        <FormField label={t('audit.entity')} hint={t('audit.entityHint')}>
          <Input value={entity} onChange={filter(setEntity)} />
        </FormField>
        <FormField label={t('audit.entityId')}>
          <Input value={entityId} onChange={filter(setEntityId)} />
        </FormField>
        <FormField label={t('audit.actor')} hint={t('audit.actorHint')}>
          <Input inputMode="numeric" value={actor} onChange={filter(setActor)} />
        </FormField>
      </form>
      <QueryBoundary
        query={query}
        rows={6}
        isEmpty={(d) => d.items.length === 0}
        emptyTitle={t('audit.empty')}
      >
        {(data) => (
          <>
            <DataTable
              caption={t('audit.title')}
              rows={data.items}
              rowKey={(r) => r.id}
              columns={[
                {
                  header: t('audit.when'),
                  cell: (r) => formatDate(r.at, { dateStyle: 'medium', timeStyle: 'short' }),
                },
                { header: t('audit.who'), cell: (r) => r.actorName ?? t('audit.system') },
                { header: t('audit.entity'), cell: (r) => `${r.entity} #${r.entityId}` },
                {
                  header: t('audit.action'),
                  cell: (r) => t(`audit.actions.${r.action}`, { defaultValue: r.action }),
                },
                {
                  header: t('audit.changes'),
                  cell: (r) => (
                    <details>
                      <summary className="cursor-pointer text-brand">{t('audit.show')}</summary>
                      <pre className="mt-2 max-h-48 max-w-[28rem] overflow-auto rounded-md bg-sunken p-2 text-left text-xs">
                        {prettyJson(r.changesJson)}
                      </pre>
                    </details>
                  ),
                },
              ]}
            />
            <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} />
          </>
        )}
      </QueryBoundary>
    </>
  )
}
