import { useTranslation } from 'react-i18next'

/** Picks the Spanish or English variant of an API field pair (nameEn/nameEs) for the active UI language. */
export function useLocalized() {
  const { i18n } = useTranslation()
  const es = (i18n.resolvedLanguage ?? i18n.language) === 'es'
  return (en: string | null | undefined, esText: string | null | undefined) =>
    (es ? esText || en : en || esText) ?? ''
}
