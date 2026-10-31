import { Suspense, useEffect, useRef, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation, useMatches } from 'react-router'
import { BrandLogo } from '@/components/BrandLogo'
import { AppMenu } from '@/components/shell/AppMenu'
import { BottomTabBar } from '@/components/shell/BottomTabBar'
import { CommandPalette } from '@/components/shell/CommandPalette'
import { ShellUiProvider } from '@/components/shell/ShellUi'
import { TopBar } from '@/components/shell/TopBar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ForbiddenPage } from '@/features/errors/ErrorPages'
import { useAuth } from '@/lib/auth/AuthContext'
import { useMeContext } from '@/lib/auth/useMe'
import { changeLocale, isLocale, LOCALE_STORAGE_KEY } from '@/lib/i18n'
import { useAccess } from '@/lib/permissions'
import { RoleViewProvider } from '@/lib/roleView'
import { isTheme, THEME_STORAGE_KEY, useTheme } from '@/lib/theme'
import { isRoleName, type MeContext } from '@/api/types'
import type { RouteHandle } from './routes'

/** Auth guard + /me/context loader. Nothing of the shell renders before the context is known. */
export function AppShell() {
  const { isAuthenticated } = useAuth()
  const location = useLocation()
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location }} />
  return <ShellData />
}

function ShellData() {
  const { t } = useTranslation(['shell', 'common'])
  const { data, isPending, isError, refetch } = useMeContext()

  if (isPending || isError) {
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className="flex w-full max-w-sm flex-col items-center gap-4 text-center">
          <BrandLogo />
          {isPending ? (
            <>
              <p role="status" className="text-muted">
                {t('context.loading')}
              </p>
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-2/3" />
            </>
          ) : (
            <>
              <p role="alert">{t('context.error')}</p>
              <Button onClick={() => void refetch()}>{t('actions.retry', { ns: 'common' })}</Button>
            </>
          )}
        </div>
      </div>
    )
  }
  return <ShellReady ctx={data} />
}

/** Applies server-side locale/theme once per user, unless this browser already has its own choice. */
function usePreferencesFromServer(ctx: MeContext) {
  const { setPreference } = useTheme()
  const applied = useRef<string | null>(null)
  useEffect(() => {
    if (applied.current === String(ctx.employee.id)) return
    applied.current = String(ctx.employee.id)
    if (!localStorage.getItem(LOCALE_STORAGE_KEY) && isLocale(ctx.locale))
      void changeLocale(ctx.locale)
    if (!localStorage.getItem(THEME_STORAGE_KEY) && isTheme(ctx.theme)) setPreference(ctx.theme)
  }, [ctx, setPreference])
}

function ShellReady({ ctx }: { ctx: MeContext }) {
  const { t } = useTranslation(['shell', 'common'])
  const mainRef = useRef<HTMLElement>(null)
  usePreferencesFromServer(ctx)

  const skip = (e: MouseEvent) => {
    e.preventDefault() // a hash change would count as a router navigation
    mainRef.current?.focus()
  }

  return (
    <RoleViewProvider employeeId={String(ctx.employee.id)} roles={ctx.roles.filter(isRoleName)}>
      <ShellUiProvider>
        <a
          href="#main"
          onClick={skip}
          className="sr-only z-50 rounded-md bg-brand px-4 py-2 font-semibold text-brand-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {t('skipToContent', { ns: 'common' })}
        </a>
        <TopBar />
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl px-4 pt-6 pb-28 outline-hidden sm:px-6 sm:pt-8 sm:pb-12"
        >
          <Suspense fallback={<Skeleton className="h-8 w-64" />}>
            <RouteGate />
          </Suspense>
        </main>
        <footer className="mx-auto hidden max-w-7xl px-6 pb-8 text-xs text-muted sm:block">
          {t('footer')}
        </footer>
        <BottomTabBar />
        <AppMenu />
        <CommandPalette />
      </ShellUiProvider>
    </RoleViewProvider>
  )
}

/** Route-level permission check from the route handle (cosmetic: the API is the authority). */
function RouteGate() {
  const access = useAccess()
  const matches = useMatches()
  const handle = matches[matches.length - 1]?.handle as RouteHandle | undefined
  return access(handle) ? <Outlet /> : <ForbiddenPage />
}
