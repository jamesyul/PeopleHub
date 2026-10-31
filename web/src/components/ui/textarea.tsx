import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        'min-h-20 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-fg shadow-sm placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-1 aria-invalid:ring-danger sm:text-sm',
        className,
      )}
      {...props}
    />
  )
}
