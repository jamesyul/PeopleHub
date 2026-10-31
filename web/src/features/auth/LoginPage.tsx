import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router'
import { call, client, errorKey } from '@/api/client'
import { BrandLogo } from '@/components/BrandLogo'
import { LanguageSelect } from '@/components/shell/LanguageSelect'
import { ThemeToggle } from '@/components/shell/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DEV_PASSWORD } from '@/config/dev'
import { useAuth } from '@/lib/auth/AuthContext'
import { usePageTitle } from '@/lib/usePageTitle'

type Fields = { username?: string; password?: string }

export function LoginPage() {
  const { t } = useTranslation(['auth', 'errors', 'common'])
  const { isAuthenticated, signIn } = useAuth()
  const location = useLocation()
  const h1 = usePageTitle(t('login.title'))
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Fields>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const from = (location.state as { from?: { pathname: string; search?: string } } | null)?.from
  if (isAuthenticated)
    return <Navigate to={from ? `${from.pathname}${from.search ?? ''}` : '/'} replace />

  async function submit(user: string, pass: string) {
    setFormError(null)
    setBusy(true)
    try {
      await signIn(user.trim(), pass)
    } catch (e) {
      setFormError(
        t(errorKey(e), { ns: 'errors', defaultValue: t('api.unknown', { ns: 'errors' }) }),
      )
    } finally {
      setBusy(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const errs: Fields = {}
    if (!username.trim()) errs.username = t('login.usernameRequired')
    if (!password) errs.password = t('login.passwordRequired')
    setFieldErrors(errs)
    if (Object.keys(errs).length === 0) void submit(username, password)
  }

  return (
    <div className="min-h-dvh bg-bg">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <BrandLogo />
        <div className="flex items-center gap-1">
          <LanguageSelect />
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-6 px-4 pt-6 pb-12 sm:px-6 lg:grid-cols-2 lg:items-start">
        <section
          className="rounded-lg border border-line bg-surface p-6 shadow-sm sm:p-8"
          aria-labelledby="login-title"
        >
          <h1 id="login-title" ref={h1} tabIndex={-1} className="text-2xl font-bold tracking-tight">
            {t('login.title')}
          </h1>
          <p className="mt-1 mb-6 text-muted">{t('login.subtitle')}</p>

          {formError && (
            <div
              role="alert"
              className="mb-4 flex gap-2 rounded-md bg-danger-soft p-3 text-sm text-danger-soft-fg"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">{t('login.errorSummary')}</p>
                <p>{formError}</p>
              </div>
            </div>
          )}

          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="username">{t('login.username')}</Label>
              <Input
                id="username"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                aria-invalid={fieldErrors.username ? true : undefined}
                aria-describedby={fieldErrors.username ? 'username-error' : undefined}
              />
              {fieldErrors.username && (
                <p id="username-error" className="text-sm text-danger">
                  {fieldErrors.username}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password">{t('login.password')}</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={fieldErrors.password ? true : undefined}
                aria-describedby={fieldErrors.password ? 'password-error' : undefined}
              />
              {fieldErrors.password && (
                <p id="password-error" className="text-sm text-danger">
                  {fieldErrors.password}
                </p>
              )}
            </div>
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? t('login.submitting') : t('login.submit')}
            </Button>
          </form>
        </section>

        {import.meta.env.DEV && (
          <TestUserPicker disabled={busy} onPick={(u) => void submit(u, DEV_PASSWORD)} />
        )}
      </main>
    </div>
  )
}

function TestUserPicker({
  onPick,
  disabled,
}: {
  onPick: (username: string) => void
  disabled: boolean
}) {
  const { t } = useTranslation(['auth', 'common'])
  const { data, isPending, isError } = useQuery({
    queryKey: ['dev', 'test-users'],
    queryFn: () => call(client.GET('/api/v1/dev/test-users')),
  })
  return (
    <section
      className="rounded-lg border border-dashed border-line-strong bg-surface p-6 sm:p-8"
      aria-labelledby="dev-title"
    >
      <h2 id="dev-title" className="text-lg font-semibold">
        {t('dev.title')}
      </h2>
      <p className="mt-1 mb-4 text-sm text-muted">{t('dev.hint')}</p>
      {isPending && <p role="status">{t('loading', { ns: 'common' })}</p>}
      {isError && <p className="text-sm text-danger">{t('dev.loadError')}</p>}
      <ul className="grid gap-2 sm:grid-cols-2">
        {data?.map((u) => (
          <li key={u.username}>
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() => onPick(u.username)}
              className="h-auto min-h-14 w-full flex-col items-start gap-1 py-2 whitespace-normal"
              aria-label={t('dev.signInAs', { name: u.displayName })}
            >
              <span className="font-semibold">{u.displayName}</span>
              <span className="flex flex-wrap items-center gap-1 font-normal">
                <code className="text-xs text-muted">{u.username}</code>
                {u.roles.map((r) => (
                  <Badge key={r} variant="brand">
                    {t(`roleView.roles.${r}`, { ns: 'common' })}
                  </Badge>
                ))}
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
