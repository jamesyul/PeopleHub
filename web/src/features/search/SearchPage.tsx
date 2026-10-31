import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { useEmployees } from '@/api/queries'
import { PageHeader } from '@/components/PageHeader'
import { Pagination } from '@/components/Pagination'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Card, CardTitle } from '@/components/ui/card'
import { isEnabled } from '@/config/menu'
import { useMenu } from '@/lib/useMenu'

const PAGE_SIZE = 20

/** /search?q= : people (scope-limited by the API) and page shortcuts. */
export function SearchPage() {
  const { t } = useTranslation(['search', 'shell'])
  const q = useSearchParams()[0].get('q')?.trim() ?? ''
  const [page, setPage] = useState(1)
  const people = useEmployees({ q, page, pageSize: PAGE_SIZE }, q.length > 0)
  const groups = useMenu()
  const pages = groups
    .flatMap((g) => g.items)
    .filter(
      (m) => isEnabled(m) && t(m.labelKey, { ns: 'shell' }).toLowerCase().includes(q.toLowerCase()),
    )

  return (
    <>
      <PageHeader
        title={q ? t('withQuery', { q }) : t('title')}
        description={q ? undefined : t('hint')}
      />
      {q && (
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <section aria-labelledby="search-people">
            <h2 id="search-people" className="mb-3 text-lg font-semibold">
              {t('people')}
            </h2>
            <QueryBoundary
              query={people}
              rows={4}
              isEmpty={(d) => d.items.length === 0}
              emptyTitle={t('noPeople')}
              emptyText={t('noPeopleText')}
            >
              {(d) => (
                <>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {d.items.map((e) => (
                      <li key={e.id} className="rounded-lg border border-line bg-surface p-3">
                        <PersonChip
                          id={e.id}
                          name={e.displayName}
                          subtitle={[e.jobTitle, e.orgName].filter(Boolean).join(' - ')}
                        />
                      </li>
                    ))}
                  </ul>
                  <Pagination page={page} pageSize={PAGE_SIZE} total={d.total} onPage={setPage} />
                </>
              )}
            </QueryBoundary>
          </section>
          <Card className="self-start">
            <CardTitle>{t('pages')}</CardTitle>
            {pages.length === 0 ? (
              <p className="text-sm text-muted">{t('noPages')}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {pages.map((m) => (
                  <li key={m.id}>
                    <Link
                      to={m.route}
                      className="flex min-h-10 items-center gap-2 rounded-md px-2 hover:bg-sunken"
                    >
                      <m.icon className="size-4 text-brand" aria-hidden="true" />
                      {t(m.labelKey, { ns: 'shell' })}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  )
}
