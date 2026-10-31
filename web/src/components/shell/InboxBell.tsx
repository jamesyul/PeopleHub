import { Bell } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useInboxCount } from '@/api/queries'
import { useMeContext } from '@/lib/auth/useMe'

export function InboxBell() {
  const { t } = useTranslation('shell')
  const { data } = useMeContext()
  const live = useInboxCount()
  const count = live.data?.pendingTasks ?? data?.pendingTasksCount ?? 0
  return (
    <>
      <Link
        to="/inbox"
        className="relative inline-flex size-10 items-center justify-center rounded-md hover:bg-sunken"
        aria-label={t('topbar.inboxCount', { count })}
      >
        <Bell className="size-5" aria-hidden="true" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-accent px-1 text-xs leading-5 font-bold text-accent-fg"
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Link>
      {/* Announces count changes (plan 8.3 live regions) */}
      <span role="status" className="sr-only">
        {t('topbar.inboxCount', { count })}
      </span>
    </>
  )
}
