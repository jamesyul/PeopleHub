import { Monitor, Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ThemeSetting } from '@/api/types'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTheme } from '@/lib/theme'
import { usePreferences } from '@/lib/usePreferences'

const OPTIONS: ThemeSetting[] = ['system', 'light', 'dark']

export function ThemeToggle() {
  const { t } = useTranslation('common')
  const { preference } = useTheme()
  const { setTheme } = usePreferences()
  const Icon = preference === 'dark' ? Moon : preference === 'light' ? Sun : Monitor
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${t('theme.label')}: ${t(`theme.${preference}`)}`}
        >
          <Icon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={preference}
          onValueChange={(v) => setTheme(v as ThemeSetting)}
        >
          {OPTIONS.map((o) => (
            <DropdownMenuRadioItem key={o} value={o}>
              {t(`theme.${o}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
