import { useState } from 'react'
import { BellRing, FileClock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { useInboxCount, useMarkRead, useNotifications, useProcesses } from '@/api/queries'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatDate, formatRelative } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { cn } from '@/lib/utils'
import { asPayload, pickString } from './payload'
import { ProcessDrawer } from './ProcessDrawer'
import { TaskList } from './TaskList'

function Notifications() {
  const { t } = useTranslation('inbox')
  const navigate = useNavigate()
  const query = useNotifications()
  const { one, all } = useMarkRead()
  return (
    <QueryBoundary
      query={query}
      isEmpty={(d) => d.length === 0}
      emptyTitle={t('empty.notifications')}
      emptyText={t('empty.notificationsText')}
    >
      {(items) => (
        <div className="flex flex-col gap-3">
          <Button
            variant="outline"
            size="sm"
            className="self-end"
            disabled={all.isPending || items.every((n) => n.readAt)}
            onClick={() => all.mutate()}
          >
            {t('notifications.readAll')}
          </Button>
          <ul className="flex flex-col gap-2">
            {items.map((n) => {
              const def = pickString(asPayload(n.params), 'definition')
              const text = t(`notification.${n.titleKey}`, {
                defaultValue: n.titleKey,
                definition: def ? t(`definition.${def}`, { defaultValue: def }) : '',
              })
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.readAt) one.mutate(n.id)
                      if (n.link) void navigate(n.link)
                    }}
                    className={cn(
                      'flex min-h-12 w-full items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left shadow-sm',
                      !n.readAt && 'border-l-4 border-l-accent',
                    )}
                  >
                    <BellRing className="size-4 shrink-0 text-muted" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block', !n.readAt && 'font-semibold')}>{text}</span>
                      <span className="block text-xs text-muted">
                        {formatRelative(n.createdAt)}
                      </span>
                    </span>
                    {!n.readAt && <Badge variant="accent">{t('notifications.unread')}</Badge>}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </QueryBoundary>
  )
}

function MyRequests() {
  const { t } = useTranslation('inbox')
  const loc = useLocalized()
  const query = useProcesses(true)
  const [open, setOpen] = useState<number | null>(null)
  return (
    <>
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('empty.requests')}
        emptyText={t('empty.requestsText')}
      >
        {(items) => (
          <ul className="flex flex-col gap-2">
            {items.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setOpen(p.id)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left shadow-sm"
                >
                  <FileClock className="size-4 shrink-0 text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      {loc(p.definitionNameEn, p.definitionNameEs)} - {p.subjectName}
                    </span>
                    <span className="block text-xs text-muted">
                      {t('row.started', { date: formatDate(p.startedAt) })}
                    </span>
                  </span>
                  <StatusBadge status={p.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </QueryBoundary>
      <ProcessDrawer processId={open} onClose={() => setOpen(null)} />
    </>
  )
}

const TABS = ['actions', 'archive', 'notifications', 'requests'] as const
type TabKey = (typeof TABS)[number]

export function InboxPage() {
  const { t } = useTranslation('inbox')
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: TabKey = TABS.includes(raw as TabKey) ? (raw as TabKey) : 'actions'
  const count = useInboxCount()

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <Tabs
        value={tab}
        onValueChange={(v) => setParams(v === 'actions' ? {} : { tab: v }, { replace: true })}
      >
        <TabsList aria-label={t('title')}>
          <TabsTrigger value="actions">
            {t('tab.actions')}
            {!!count.data?.pendingTasks && (
              <Badge variant="accent">{count.data.pendingTasks}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="archive">{t('tab.archive')}</TabsTrigger>
          <TabsTrigger value="notifications">
            {t('tab.notifications')}
            {!!count.data?.unreadNotifications && (
              <Badge variant="accent">{count.data.unreadNotifications}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="requests">{t('tab.requests')}</TabsTrigger>
        </TabsList>
        <TabsContent value="actions">
          <TaskList archive={false} />
        </TabsContent>
        <TabsContent value="archive">
          <TaskList archive />
        </TabsContent>
        <TabsContent value="notifications">
          <Notifications />
        </TabsContent>
        <TabsContent value="requests">
          <MyRequests />
        </TabsContent>
      </Tabs>
    </>
  )
}
