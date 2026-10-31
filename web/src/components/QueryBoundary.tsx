import type { ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { Inbox, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useApiError } from '@/lib/useApiError'
import { EmptyState } from './EmptyState'

/** Loading skeleton, error state with retry, empty state, then the content. */
export function QueryBoundary<T>({
  query,
  isEmpty,
  emptyTitle,
  emptyText,
  rows = 4,
  children,
}: {
  query: UseQueryResult<T>
  isEmpty?: (data: T) => boolean
  emptyTitle?: string
  emptyText?: string
  rows?: number
  children: (data: T) => ReactNode
}) {
  const { t } = useTranslation('common')
  const { message } = useApiError()

  if (query.isPending) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-3">
        <span className="sr-only">{t('loading')}</span>
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    )
  }
  if (query.isError) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-lg border border-danger bg-danger-soft p-4 text-danger-soft-fg"
      >
        <p className="flex items-center gap-2 font-semibold">
          <TriangleAlert className="size-4" aria-hidden="true" />
          {message(query.error)}
        </p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          {t('actions.retry')}
        </Button>
      </div>
    )
  }
  if (isEmpty?.(query.data)) {
    return (
      <EmptyState icon={Inbox} title={emptyTitle ?? t('empty.title')}>
        {emptyText}
      </EmptyState>
    )
  }
  return <>{children(query.data)}</>
}
