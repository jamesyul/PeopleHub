import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useShellUi } from './ShellUi'

const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform)

/** Looks like a search field; opens the command palette. Icon-only below 640 px. */
export function GlobalSearch() {
  const { t } = useTranslation('shell')
  const { setPaletteOpen } = useShellUi()
  return (
    <>
      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        aria-label={t('topbar.search')}
        aria-keyshortcuts="Control+K Meta+K"
        aria-haspopup="dialog"
        className="hidden h-10 w-full max-w-md min-w-0 items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm text-muted hover:bg-sunken sm:flex"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate text-left">{t('topbar.searchHint')}</span>
        <kbd className="rounded border border-line bg-sunken px-1.5 py-0.5 font-sans text-xs">
          {isMac ? 'Cmd K' : 'Ctrl K'}
        </kbd>
      </button>
      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        aria-label={t('topbar.search')}
        aria-haspopup="dialog"
        className="inline-flex size-10 items-center justify-center rounded-md hover:bg-sunken sm:hidden"
      >
        <Search className="size-5" aria-hidden="true" />
      </button>
    </>
  )
}
