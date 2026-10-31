import i18n from 'i18next'
import resourcesToBackend from 'i18next-resources-to-backend'
import { initReactI18next } from 'react-i18next'
import { brand } from '@/config/brand'

export const SUPPORTED_LOCALES = ['en', 'es'] as const
export type Locale = (typeof SUPPORTED_LOCALES)[number]
export const LOCALE_STORAGE_KEY = 'peoplehub.locale'

export function isLocale(v: unknown): v is Locale {
  return v === 'en' || v === 'es'
}

export function initialLocale(): Locale {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (isLocale(stored)) return stored
  } catch {
    /* ignore */
  }
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'
}

void i18n
  .use(resourcesToBackend((lng: string, ns: string) => import(`../locales/${lng}/${ns}.json`)))
  .use(initReactI18next)
  .init({
    lng: initialLocale(),
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LOCALES,
    ns: ['common'],
    defaultNS: 'common',
    interpolation: { escapeValue: false, defaultVariables: { appName: brand.name } },
    react: { useSuspense: true },
  })

function syncHtmlLang(lng: string) {
  document.documentElement.lang = lng
}
syncHtmlLang(i18n.language)
i18n.on('languageChanged', syncHtmlLang)

export function changeLocale(locale: Locale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    /* ignore */
  }
  return i18n.changeLanguage(locale)
}

export default i18n
