import { Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { isLocale, SUPPORTED_LOCALES } from '@/lib/i18n'
import { usePreferences } from '@/lib/usePreferences'

export function LanguageSelect() {
  const { t, i18n } = useTranslation('common')
  const { setLocale } = usePreferences()
  const current = i18n.resolvedLanguage ?? 'en'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="md"
          className="px-2.5"
          aria-label={`${t('language.label')}: ${t(`language.${current}`)}`}
        >
          <Languages aria-hidden="true" />
          <span aria-hidden="true" className="uppercase">
            {current}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={current} onValueChange={(v) => isLocale(v) && setLocale(v)}>
          {SUPPORTED_LOCALES.map((l) => (
            <DropdownMenuRadioItem key={l} value={l} lang={l}>
              {t(`language.${l}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
