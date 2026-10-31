import { useEffect, useState } from 'react'
import { Command } from 'cmdk'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { Search, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { DialogOverlay } from '@/components/ui/dialog'
import { useEmployees } from '@/api/queries'
import { isEnabled } from '@/config/menu'
import { useDebounce } from '@/lib/useDebounce'
import { useMenu } from '@/lib/useMenu'
import { useShellUi } from './ShellUi'

const ITEM =
  'flex min-h-10 cursor-default items-center gap-3 rounded-md px-3 py-2 text-sm select-none data-[selected=true]:bg-brand-soft data-[selected=true]:text-brand-soft-fg [&_svg]:size-4 [&_svg]:shrink-0'

/** Global search palette (Ctrl/Cmd+K). cmdk implements the combobox/listbox pattern. */
export function CommandPalette() {
  const { t } = useTranslation('shell')
  const navigate = useNavigate()
  const { paletteOpen, setPaletteOpen } = useShellUi()
  const groups = useMenu()
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(!paletteOpen)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [paletteOpen, setPaletteOpen])

  const go = (to: string) => {
    setPaletteOpen(false)
    void navigate(to)
  }
  const q = query.trim()
  const dq = useDebounce(q, 250)
  const people = useEmployees({ q: dq, pageSize: 5 }, paletteOpen && dq.length >= 2)

  return (
    <DialogPrimitive.Root
      open={paletteOpen}
      onOpenChange={(o) => {
        setPaletteOpen(o)
        if (!o) setQuery('')
      }}
    >
      <DialogPrimitive.Portal>
        <DialogOverlay />
        <DialogPrimitive.Content className="fixed top-[10dvh] left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-lg border border-line bg-raised shadow-md data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
          <DialogPrimitive.Title className="sr-only">{t('palette.title')}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            {t('palette.description')}
          </DialogPrimitive.Description>
          <Command label={t('palette.title')} loop>
            <div className="flex items-center gap-2 border-b border-line px-3">
              <Search className="size-4 text-muted" aria-hidden="true" />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder={t('palette.placeholder')}
                className="h-12 w-full bg-transparent text-base outline-hidden placeholder:text-muted sm:text-sm"
              />
            </div>
            <Command.List className="max-h-[60dvh] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-6 text-center text-sm text-muted">
                {t('palette.empty')}
              </Command.Empty>
              {q && (
                <Command.Group
                  heading={t('palette.people')}
                  className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted"
                >
                  {(dq === q ? people.data?.items : undefined)?.map((e) => (
                    <Command.Item
                      key={e.id}
                      forceMount
                      value={`__person__${e.id}`}
                      onSelect={() => go(`/people/${e.id}`)}
                      className={ITEM}
                    >
                      <Users aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{e.displayName}</span>
                        <span className="block truncate text-xs text-muted">
                          {[e.jobTitle, e.orgName].filter(Boolean).join(' - ')}
                        </span>
                      </span>
                    </Command.Item>
                  ))}
                  <Command.Item
                    forceMount
                    value={`__people__ ${q}`}
                    onSelect={() => go(`/search?q=${encodeURIComponent(q)}`)}
                    className={ITEM}
                  >
                    <Search aria-hidden="true" />
                    {t('palette.searchPeople', { q })}
                  </Command.Item>
                </Command.Group>
              )}
              {groups.map((g) => {
                const items = g.items.filter(isEnabled)
                if (items.length === 0) return null
                return (
                  <Command.Group
                    key={g.section}
                    heading={t(`sections.${g.section}`)}
                    className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted"
                  >
                    {items.map((item) => (
                      <Command.Item
                        key={item.id}
                        value={t(item.labelKey)}
                        onSelect={() => go(item.route)}
                        className={ITEM}
                      >
                        <item.icon aria-hidden="true" />
                        {t(item.labelKey)}
                      </Command.Item>
                    ))}
                  </Command.Group>
                )
              })}
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
