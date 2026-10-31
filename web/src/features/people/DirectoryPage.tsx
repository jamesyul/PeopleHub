import { useState } from 'react'
import { LayoutGrid, List, Mail, MapPin, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { useEmployees, useLookups, useOrgs } from '@/api/queries'
import type { EmployeeCard } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { Pagination } from '@/components/Pagination'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useDebounce } from '@/lib/useDebounce'

const PAGE_SIZE = 12

function PersonCard({ e }: { e: EmployeeCard }) {
  return (
    <Card className="gap-3 p-4">
      <PersonChip id={e.id} name={e.displayName} subtitle={e.jobTitle} />
      <ul className="flex flex-col gap-1 text-sm text-muted">
        {e.orgName && <li>{e.orgName}</li>}
        {e.locationName && (
          <li className="flex items-center gap-1.5">
            <MapPin className="size-3.5" aria-hidden="true" />
            {e.locationName}
          </li>
        )}
        <li className="flex items-center gap-1.5 break-all">
          <Mail className="size-3.5 shrink-0" aria-hidden="true" />
          <a href={`mailto:${e.workEmail}`} className="hover:underline">
            {e.workEmail}
          </a>
        </li>
      </ul>
      {e.status !== 'Active' && (
        <div>
          <StatusBadge status={e.status} />
        </div>
      )}
    </Card>
  )
}

/** Scope-limited company directory with search, org/location filters and a cards/list toggle. */
export function DirectoryPage() {
  const { t } = useTranslation('people')
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(params.get('q') ?? '')
  const q = useDebounce(text.trim(), 300)
  const orgId = Number(params.get('org')) || undefined
  const locationId = Number(params.get('loc')) || undefined
  const page = Number(params.get('page')) || 1
  const view = params.get('view') === 'list' ? 'list' : 'cards'
  const orgs = useOrgs()
  const lookups = useLookups()
  const query = useEmployees({ q: q || undefined, orgId, locationId, page, pageSize: PAGE_SIZE })

  const set = (key: string, value: string | undefined) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        if (key !== 'page' && key !== 'view') next.delete('page')
        return next
      },
      { replace: true },
    )

  return (
    <>
      <PageHeader title={t('directory.title')} description={t('directory.description')} />
      <form
        role="search"
        onSubmit={(e) => e.preventDefault()}
        className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]"
      >
        <FormField label={t('directory.search')}>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-3 left-3 size-4 text-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              className="pl-9"
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                set('page', undefined)
              }}
              placeholder={t('directory.searchHint')}
            />
          </div>
        </FormField>
        <FormField label={t('directory.org')}>
          <Select value={orgId ?? ''} onChange={(e) => set('org', e.target.value)}>
            <option value="">{t('directory.all')}</option>
            {orgs.data?.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label={t('directory.location')}>
          <Select value={locationId ?? ''} onChange={(e) => set('loc', e.target.value)}>
            <option value="">{t('directory.all')}</option>
            {lookups.data?.locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </FormField>
        <div className="flex items-end gap-1" role="group" aria-label={t('directory.view')}>
          <Button
            type="button"
            variant={view === 'cards' ? 'secondary' : 'outline'}
            aria-pressed={view === 'cards'}
            onClick={() => set('view', undefined)}
          >
            <LayoutGrid aria-hidden="true" />
            {t('directory.cards')}
          </Button>
          <Button
            type="button"
            variant={view === 'list' ? 'secondary' : 'outline'}
            aria-pressed={view === 'list'}
            onClick={() => set('view', 'list')}
          >
            <List aria-hidden="true" />
            {t('directory.list')}
          </Button>
        </div>
      </form>

      <QueryBoundary
        query={query}
        rows={6}
        isEmpty={(d) => d.items.length === 0}
        emptyTitle={t('directory.empty')}
        emptyText={t('directory.emptyText')}
      >
        {(data) => (
          <>
            <p className="mb-3 text-sm text-muted" aria-live="polite">
              {t('directory.count', { count: data.total })}
            </p>
            {view === 'cards' ? (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.items.map((e) => (
                  <li key={e.id}>
                    <PersonCard e={e} />
                  </li>
                ))}
              </ul>
            ) : (
              <DataTable
                caption={t('directory.title')}
                rows={data.items}
                rowKey={(e) => e.id}
                columns={[
                  {
                    header: t('col.name'),
                    cell: (e) => (
                      <Link to={`/people/${e.id}`} className="font-semibold hover:underline">
                        {e.displayName}
                      </Link>
                    ),
                  },
                  { header: t('col.title'), cell: (e) => e.jobTitle },
                  { header: t('col.org'), cell: (e) => e.orgName },
                  { header: t('col.location'), cell: (e) => e.locationName },
                  { header: t('col.email'), cell: (e) => e.workEmail },
                ]}
              />
            )}
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={data.total}
              onPage={(p) => set('page', String(p))}
            />
          </>
        )}
      </QueryBoundary>
    </>
  )
}
