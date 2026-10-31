import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, errorKey } from '@/api/client'
import { toast } from '@/components/ui/sonner'

/** Translates an API error (ProblemDetails code) with a generic fallback. */
export function useApiError() {
  const { t } = useTranslation('errors')
  const message = useCallback(
    (err: unknown) => {
      const base = t(errorKey(err), { defaultValue: t('api.unknown') })
      // validation problems: append the field messages the API sent
      return err instanceof ApiError && err.fields.length > 0
        ? `${base} ${err.fields.join(' ')}`
        : base
    },
    [t],
  )
  const notify = useCallback((err: unknown) => toast.error(message(err)), [message])
  return { message, notify }
}
