import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** Native select: best keyboard, screen-reader and mobile behaviour, styled with the tokens. */
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'h-10 w-full min-w-0 rounded-md border border-line-strong bg-surface px-3 text-base text-fg shadow-sm disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger sm:text-sm',
        className,
      )}
      {...props}
    />
  )
}
