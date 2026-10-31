import type { ReactNode } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'

/** The single h1 of a route. Receives focus after navigation. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  const ref = usePageTitle(title)
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 ref={ref} tabIndex={-1} className="text-2xl leading-tight font-bold tracking-tight">
          {title}
        </h1>
        {description && <p className="mt-1 max-w-[70ch] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  )
}
