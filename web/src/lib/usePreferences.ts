import { useCallback } from 'react'
import { call, client } from '@/api/client'
import type { LocaleSetting, ThemeSetting } from '@/api/types'
import { useAuth } from '@/lib/auth/AuthContext'
import { changeLocale } from '@/lib/i18n'
import { useTheme } from '@/lib/theme'

/** Applies a language/theme change locally and, when signed in, saves it with PUT /me/preferences. */
export function usePreferences() {
  const { isAuthenticated } = useAuth()
  const { setPreference } = useTheme()

  const setLocale = useCallback(
    (locale: LocaleSetting) => {
      void changeLocale(locale)
      if (isAuthenticated)
        void call(client.PUT('/api/v1/me/preferences', { body: { locale } })).catch(() => undefined)
    },
    [isAuthenticated],
  )

  const setTheme = useCallback(
    (theme: ThemeSetting) => {
      setPreference(theme)
      if (isAuthenticated)
        void call(client.PUT('/api/v1/me/preferences', { body: { theme } })).catch(() => undefined)
    },
    [isAuthenticated, setPreference],
  )

  return { setLocale, setTheme }
}
