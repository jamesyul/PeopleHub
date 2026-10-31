import { useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { useBatchAction } from '@/api/queries'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { summarizeBatch } from '@/lib/absence'
import { useApiError } from '@/lib/useApiError'

export interface BatchItemLabel {
  taskId: number
  label: string
}

/**
 * Approve several tasks in one call (POST /tasks/batch). Each task is decided on its own, so the dialog
 * lists the outcome per item: the ones that failed say why, the rest are done.
 */
export function BatchApproveDialog({
  open,
  items,
  onClose,
}: {
  open: boolean
  items: BatchItemLabel[]
  /** `done` is true when the batch ran, so the caller can clear its selection. */
  onClose: (done: boolean) => void
}) {
  const { t } = useTranslation('common')
  const batch = useBatchAction()
  const { message } = useApiError()
  const results = batch.data
  const summary = results ? summarizeBatch(results) : null
  // The parent derives `items` from live data, which changes once the tasks are done: keep the run's own list
  const [run, setRun] = useState<BatchItemLabel[] | null>(null)
  const shown = run ?? items
  const labelOf = (id: number) => shown.find((i) => i.taskId === id)?.label ?? `#${id}`

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose(Boolean(results))}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('batchApprove.title', { count: shown.length })}</DialogTitle>
          <DialogDescription>
            {summary
              ? t('batchApprove.summary', { ok: summary.ok, failed: summary.failed.length })
              : t('batchApprove.hint')}
          </DialogDescription>
        </DialogHeader>

        {results ? (
          <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto" aria-live="polite">
            {results.map((r) => (
              <li key={r.taskId} className="flex items-start gap-2 text-sm">
                {r.ok ? (
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-success"
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
                )}
                <span>
                  <span className="font-semibold">{labelOf(r.taskId)}</span>:{' '}
                  {r.ok ? t('batchApprove.ok') : message(new ApiError(400, r.code ?? 'unknown'))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto text-sm">
            {shown.map((i) => (
              <li key={i.taskId} className="rounded-md bg-sunken px-3 py-2">
                {i.label}
              </li>
            ))}
          </ul>
        )}

        {batch.isError && (
          <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger-soft-fg">
            {message(batch.error)}
          </p>
        )}

        <DialogFooter>
          {results ? (
            <Button onClick={() => onClose(true)}>{t('actions.close')}</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onClose(false)}>
                {t('actions.cancel')}
              </Button>
              <Button
                disabled={batch.isPending || items.length === 0}
                onClick={() => {
                  setRun(items)
                  batch.mutate({ taskIds: items.map((i) => i.taskId), action: 'Approve' })
                }}
              >
                {batch.isError ? t('actions.retry') : t('batchApprove.approve')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
