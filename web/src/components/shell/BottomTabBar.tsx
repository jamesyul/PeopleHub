import type { ReactNode } from 'react'
import { Clock, Home, Inbox, LayoutGrid, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { useInboxCount } from '@/api/queries'
import { useMeContext } from '@/lib/auth/useMe'
import { cn } from '@/lib/utils'
import { useShellUi } from './ShellUi'

const TAB =
  'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-2 text-xs font-semibold'

function TabContent({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <>
      <Icon className="size-5" aria-hidden="true" />
      {children}
    </>
  )
}

/** Mobile (< 640 px) bottom tabs: Home, Time, Inbox, Menu. */
export function BottomTabBar() {
  const { t } = useTranslation('shell')
  const { menuOpen, setMenuOpen } = useShellUi()
  const { data } = useMeContext()
  const live = useInboxCount()
  const count = live.data?.pendingTasks ?? data?.pendingTasksCount ?? 0
  const link = ({ isActive }: { isActive: boolean }) =>
    cn(TAB, isActive ? 'text-brand' : 'text-muted')

  return (
    <nav
      aria-label={t('tabs.label')}
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      <NavLink to="/" end className={link}>
        <TabContent icon={Home}>{t('tabs.home')}</TabContent>
      </NavLink>
      <NavLink to="/time" className={link}>
        <TabContent icon={Clock}>{t('tabs.time')}</TabContent>
      </NavLink>
      <NavLink
        to="/inbox"
        className={link}
        aria-label={`${t('tabs.inbox')}${count > 0 ? ` (${count})` : ''}`}
      >
        <TabContent icon={Inbox}>{t('tabs.inbox')}</TabContent>
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 left-1/2 ml-2 min-w-4 rounded-full bg-accent px-1 text-center text-[0.65rem] leading-4 font-bold text-accent-fg"
          >
            {count}
          </span>
        )}
      </NavLink>
      <button
        type="button"
        onClick={() => setMenuOpen(!menuOpen)}
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        className={cn(TAB, 'text-muted')}
      >
        <TabContent icon={LayoutGrid}>{t('tabs.menu')}</TabContent>
      </button>
    </nav>
  )
}
