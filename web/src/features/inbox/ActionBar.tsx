import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BpAction } from '@/api/types'
import { FormField } from '@/components/FormField'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

const NEEDS_COMMENT: BpAction[] = ['Deny', 'SendBack']

const VARIANT = {
  Approve: 'default',
  Done: 'default',
  SendBack: 'outline',
  Deny: 'destructive',
} as const

/** Comment box + action buttons. Deny and send back require a comment (checked before calling the API). */
export function ActionBar({
  actions,
  busy,
  onAct,
}: {
  actions: BpAction[]
  busy: boolean
  onAct: (action: BpAction, comment: string) => void
}) {
  const { t } = useTranslation('inbox')
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)

  function act(action: BpAction) {
    if (NEEDS_COMMENT.includes(action) && !comment.trim()) {
      setError(t('comment.required'))
      return
    }
    setError(null)
    onAct(action, comment.trim())
  }

  return (
    <div className="flex flex-col gap-3">
      <FormField label={t('comment.label')} hint={t('comment.hint')} error={error}>
        <Textarea
          value={comment}
          onChange={(e) => {
            setComment(e.target.value)
            if (error) setError(null)
          }}
          maxLength={1000}
        />
      </FormField>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Button key={a} variant={VARIANT[a]} disabled={busy} onClick={() => act(a)}>
            {t(`action.${a}`)}
          </Button>
        ))}
      </div>
    </div>
  )
}
