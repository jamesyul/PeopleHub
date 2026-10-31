import { FileQuestion, Lock, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useRouteError } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'

function HomeLink({ label }: { label: string }) {
  return (
    <Button asChild>
      <Link to="/">{label}</Link>
    </Button>
  )
}

export function ForbiddenPage() {
  const { t } = useTranslation('errors')
  return (
    <>
      <PageHeader title={t('forbidden.title')} />
      <EmptyState icon={Lock} title="403" action={<HomeLink label={t('forbidden.home')} />}>
        {t('forbidden.body')}
      </EmptyState>
    </>
  )
}

export function NotFoundPage() {
  const { t } = useTranslation('errors')
  return (
    <>
      <PageHeader title={t('notFound.title')} />
      <EmptyState icon={FileQuestion} title="404" action={<HomeLink label={t('notFound.home')} />}>
        {t('notFound.body')}
      </EmptyState>
    </>
  )
}

/** Router errorElement: unexpected render/loader errors. */
export function RouteErrorPage() {
  const { t } = useTranslation(['errors', 'common'])
  const error = useRouteError()
  if (import.meta.env.DEV) console.error(error)
  return (
    <main className="mx-auto max-w-2xl px-4 py-16">
      <PageHeader title={t('boundary.title', { ns: 'errors' })} />
      <EmptyState
        icon={TriangleAlert}
        title={t('boundary.title', { ns: 'errors' })}
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => window.location.reload()}>
              {t('actions.retry', { ns: 'common' })}
            </Button>
            <HomeLink label={t('notFound.home', { ns: 'errors' })} />
          </div>
        }
      >
        {t('boundary.body', { ns: 'errors' })}
      </EmptyState>
    </main>
  )
}
