import { brand } from '@/config/brand'
import { cn } from '@/lib/utils'

/** PeopleHub mark: three people nodes around an amber hub. Own artwork, colors from tokens. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn('size-8', className)}
      aria-hidden="true"
      focusable="false"
    >
      <rect width="32" height="32" rx="8" fill="var(--brand)" />
      <g stroke="var(--brand-fg)" strokeWidth="2" strokeLinecap="round">
        <path d="M16 16 8.5 10.5M16 16l7.5-5.5M16 16v9" />
      </g>
      <circle cx="16" cy="16" r="3.4" fill="var(--accent)" />
      <circle cx="8.5" cy="10.5" r="2.6" fill="var(--brand-fg)" />
      <circle cx="23.5" cy="10.5" r="2.6" fill="var(--brand-fg)" />
      <circle cx="16" cy="25" r="2.6" fill="var(--brand-fg)" />
    </svg>
  )
}

export function BrandLogo({
  className,
  showName = true,
}: {
  className?: string
  showName?: boolean
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <BrandMark />
      {showName ? (
        <span className="text-lg font-extrabold tracking-tight text-fg">{brand.name}</span>
      ) : (
        <span className="sr-only">{brand.name}</span>
      )}
    </span>
  )
}
