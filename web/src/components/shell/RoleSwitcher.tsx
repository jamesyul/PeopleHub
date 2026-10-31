import { ChevronDown, Layers } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RoleName } from '@/api/types'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useRoleView } from '@/lib/roleView'

/** Role view switcher: shown only when the user holds more than one role. Focus aid, not security. */
export function RoleSwitcher({ labelAlways = false }: { labelAlways?: boolean }) {
  const { t } = useTranslation('common')
  const { roles, active, setActive } = useRoleView()
  if (roles.length < 2) return null
  const activeLabel = t(`roleView.roles.${active}`)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="md" aria-label={`${t('roleView.label')}: ${activeLabel}`}>
          <Layers aria-hidden="true" />
          <span aria-hidden="true" className={labelAlways ? '' : 'hidden lg:inline'}>
            {activeLabel}
          </span>
          <ChevronDown aria-hidden="true" className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>{t('roleView.label')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={active} onValueChange={(v) => setActive(v as RoleName)}>
          {roles.map((r) => (
            <DropdownMenuRadioItem key={r} value={r}>
              {t(`roleView.roles.${r}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <p className="px-2 py-1.5 text-xs text-muted">{t('roleView.hint')}</p>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
