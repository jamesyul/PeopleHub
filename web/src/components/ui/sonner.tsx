import { Toaster as Sonner, toast } from 'sonner'
import { useTheme } from '@/lib/theme'

/** Toasts render in an aria-live region (sonner). Colors come from the design tokens. */
export function Toaster() {
  const { resolved } = useTheme()
  return (
    <Sonner
      theme={resolved}
      position="bottom-right"
      toastOptions={{
        style: {
          background: 'var(--surface-raised)',
          color: 'var(--text)',
          border: '1px solid var(--border)',
        },
      }}
    />
  )
}

export { toast }
