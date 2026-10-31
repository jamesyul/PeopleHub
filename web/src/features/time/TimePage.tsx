import { useState } from 'react'
import { CalendarDays, History, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useTimeToday } from '@/api/queries'
import type { TimeToday } from '@/api/types'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import { safeZone } from '@/lib/time'
import { EntryDialog } from './EntryDialog'
import { EntryList } from './EntryList'
import { PunchCard } from './PunchCard'

function TodaySection({ data }: { data: TimeToday }) {
  const { t } = useTranslation('time')
  const tz = safeZone(data.timeZone)
  return (
    <section aria-labelledby="today-entries" className="flex flex-col gap-3">
      <h2 id="today-entries" className="text-lg font-semibold">
        {t('today.title')}
      </h2>
      {data.entries.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong bg-surface p-6 text-center text-muted">
          {t('today.empty')}
        </p>
      ) : (
        <EntryList entries={data.entries} tz={tz} nowIso={data.serverNow} />
      )}
    </section>
  )
}

export function TimePage() {
  const { t } = useTranslation('time')
  const query = useTimeToday()
  const [adding, setAdding] = useState<string | null>(null)

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/time/week">
                <CalendarDays aria-hidden="true" />
                {t('nav.week')}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/time/history">
                <History aria-hidden="true" />
                {t('nav.history')}
              </Link>
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_1fr] lg:items-start">
        <PunchCard />
        <div className="flex flex-col gap-4">
          <QueryBoundary query={query} rows={3}>
            {(data) => <TodaySection data={data} />}
          </QueryBoundary>
          {query.data && (
            <Button
              variant="outline"
              className="min-h-11 self-start"
              onClick={() =>
                setAdding(
                  new Date(
                    new Date(query.data.serverNow).getTime() + (Date.now() - query.dataUpdatedAt),
                  ).toISOString(),
                )
              }
            >
              <Plus aria-hidden="true" />
              {t('entry.addTitle')}
            </Button>
          )}
        </div>
      </div>
      {adding && query.data && (
        <EntryDialog
          tz={safeZone(query.data.timeZone)}
          nowIso={adding}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  )
}
