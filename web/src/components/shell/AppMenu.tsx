import { LayoutGrid } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { isEnabled, type MenuItem } from '@/config/menu'
import { useMenu } from '@/lib/useMenu'
import { cn } from '@/lib/utils'
import { LanguageSelect } from './LanguageSelect'
import { RoleSwitcher } from './RoleSwitcher'
import { useShellUi } from './ShellUi'
import { ThemeToggle } from './ThemeToggle'

const TILE =
  'flex min-h-20 flex-col items-start gap-2 rounded-md border border-line bg-surface p-3 text-left text-sm font-semibold'

function Tile({ item, onNavigate }: { item: MenuItem; onNavigate: () => void }) {
  const { t } = useTranslation('shell')
  const Icon = item.icon
  const icon = (
    <span className="flex size-8 items-center justify-center rounded-md bg-brand-soft text-brand-soft-fg">
      <Icon className="size-4" aria-hidden="true" />
    </span>
  )
  if (!isEnabled(item)) {
    return (
      <li>
        <span aria-disabled="true" className={cn(TILE, 'cursor-not-allowed opacity-70')}>
          {icon}
          <span className="text-muted">{t(item.labelKey)}</span>
          <Badge variant="accent">{t('comingSoon', { ns: 'common' })}</Badge>
        </span>
      </li>
    )
  }
  return (
    <li>
      <Link
        to={item.route}
        onClick={onNavigate}
        className={cn(TILE, 'transition-colors hover:border-brand hover:bg-brand-soft')}
      >
        {icon}
        {t(item.labelKey)}
      </Link>
    </li>
  )
}

/** Module grid. Top sheet on desktop, full-screen sheet below 640 px. Opened from the top bar or the tab bar. */
export function AppMenu() {
  const { t } = useTranslation('shell')
  const { menuOpen, setMenuOpen } = useShellUi()
  const groups = useMenu()
  const close = () => setMenuOpen(false)
  return (
    <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
      <SheetContent
        side="top"
        className="h-dvh sm:mx-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-4xl sm:rounded-b-lg"
      >
        <SheetHeader>
          <SheetTitle>{t('menu.title')}</SheetTitle>
          <SheetDescription>{t('menu.description')}</SheetDescription>
        </SheetHeader>
        <nav aria-label={t('menu.title')} className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.section} aria-labelledby={`menu-${g.section}`}>
              <h2
                id={`menu-${g.section}`}
                className="mb-2 text-xs font-bold tracking-wider text-muted uppercase"
              >
                {t(`sections.${g.section}`)}
              </h2>
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                {g.items.map((item) => (
                  <Tile key={item.id} item={item} onNavigate={close} />
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <section
          aria-labelledby="menu-prefs"
          className="flex flex-wrap items-center gap-2 border-t border-line pt-4 sm:hidden"
        >
          <h2
            id="menu-prefs"
            className="w-full text-xs font-bold tracking-wider text-muted uppercase"
          >
            {t('menu.preferences')}
          </h2>
          <RoleSwitcher labelAlways />
          <LanguageSelect />
          <ThemeToggle />
        </section>
      </SheetContent>
    </Sheet>
  )
}

export function AppMenuButton() {
  const { t } = useTranslation('shell')
  const { menuOpen, setMenuOpen } = useShellUi()
  return (
    <Button
      variant="ghost"
      size="md"
      className="px-2.5"
      onClick={() => setMenuOpen(!menuOpen)}
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
    >
      <LayoutGrid aria-hidden="true" />
      <span className="hidden md:inline">{t('topbar.appMenu')}</span>
      <span className="sr-only md:hidden">{t('topbar.appMenu')}</span>
    </Button>
  )
}
