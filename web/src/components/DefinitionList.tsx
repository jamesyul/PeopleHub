import type { ReactNode } from 'react'

export function DefinitionList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
      {items.map((i) => (
        <div key={i.label} className="contents">
          <dt className="font-semibold text-muted">{i.label}</dt>
          <dd className="min-w-0 break-words">{i.value || '-'}</dd>
        </div>
      ))}
    </dl>
  )
}
