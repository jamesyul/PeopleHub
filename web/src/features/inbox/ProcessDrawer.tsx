import { useTranslation } from 'react-i18next'
import { useCancelProcess, useProcessDetail, useTaskAction, useTaskDetail } from '@/api/queries'
import type { BpAction } from '@/api/types'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { toast } from '@/components/ui/sonner'
import { formatDate } from '@/lib/format'
import { useApiError } from '@/lib/useApiError'
import { useLocalized } from '@/lib/localized'
import { ActionBar } from './ActionBar'
import { EventTimeline } from './EventTimeline'
import { ProcessSummary } from './ProcessSummary'

/**
 * Detail drawer. Open it with a taskId (inbox: shows the action bar for a pending task)
 * or a processId (my requests / process monitor: read-only plus cancel when allowed).
 */
export function ProcessDrawer({
  taskId,
  processId,
  onClose,
}: {
  taskId?: number | null
  processId?: number | null
  onClose: () => void
}) {
  const { t } = useTranslation('inbox')
  const loc = useLocalized()
  const { notify } = useApiError()
  const byTask = useTaskDetail(taskId ?? null)
  const byProcess = useProcessDetail(taskId ? null : (processId ?? null))
  const query = taskId ? byTask : byProcess
  const act = useTaskAction()
  const cancel = useCancelProcess()
  const open = Boolean(taskId || processId)

  function run(action: BpAction, comment: string) {
    if (!taskId) return
    act.mutate(
      { id: taskId, action, comment },
      {
        onSuccess: () => {
          toast.success(t('toast.done', { action: t(`action.${action}`).toLowerCase() }))
          onClose()
        },
        onError: notify,
      },
    )
  }

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full max-w-xl overflow-y-auto sm:max-w-xl">
        <SheetTitle className="sr-only">{t('drawer.title')}</SheetTitle>
        <SheetDescription className="sr-only">{t('drawer.description')}</SheetDescription>
        <QueryBoundary query={query}>
          {(d) => {
            const mine = d.tasks.find((x) => x.id === taskId)
            const actions: BpAction[] =
              mine?.status === 'Pending'
                ? mine.kind === 'Todo'
                  ? ['Done']
                  : ['Approve', 'SendBack', 'Deny']
                : []
            return (
              <>
                <SheetHeader className="pr-10">
                  <h2 className="text-lg font-semibold">
                    {loc(d.process.definitionNameEn, d.process.definitionNameEs)}
                  </h2>
                  <p className="text-sm text-muted">
                    {t('drawer.subject', { name: d.process.subjectName })} -{' '}
                    {t('drawer.initiator', { name: d.process.initiatorName })}
                  </p>
                  <div>
                    <StatusBadge status={d.process.status} />
                  </div>
                </SheetHeader>

                <section aria-labelledby="drawer-summary" className="flex flex-col gap-2">
                  <h3 id="drawer-summary" className="text-sm font-bold">
                    {t('drawer.summary')}
                  </h3>
                  <ProcessSummary process={d.process} payload={d.payload} />
                </section>

                <section aria-labelledby="drawer-steps" className="flex flex-col gap-2">
                  <h3 id="drawer-steps" className="text-sm font-bold">
                    {t('drawer.steps')}
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {d.tasks.map((x) => (
                      <li key={x.id} className="rounded-md border border-line p-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold">
                            {x.stepOrder}. {loc(x.stepNameEn, x.stepNameEs)}
                          </span>
                          <StatusBadge status={x.status} />
                        </div>
                        {x.actedAt && (
                          <p className="text-xs text-muted">
                            {formatDate(x.actedAt, { dateStyle: 'medium', timeStyle: 'short' })}
                          </p>
                        )}
                        {x.comment && (
                          <p className="mt-1 border-l-2 border-accent pl-2">{x.comment}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>

                <section aria-labelledby="drawer-timeline" className="flex flex-col gap-2">
                  <h3 id="drawer-timeline" className="text-sm font-bold">
                    {t('drawer.timeline')}
                  </h3>
                  <EventTimeline events={d.events} />
                </section>

                {actions.length > 0 && (
                  <section
                    aria-labelledby="drawer-actions"
                    className="flex flex-col gap-2 border-t border-line pt-4"
                  >
                    <h3 id="drawer-actions" className="text-sm font-bold">
                      {t('drawer.decide')}
                    </h3>
                    <ActionBar actions={actions} busy={act.isPending} onAct={run} />
                  </section>
                )}

                {d.canCancel && (
                  <Button
                    variant="outline"
                    className="self-start"
                    disabled={cancel.isPending}
                    onClick={() =>
                      cancel.mutate(d.process.id, {
                        onSuccess: () => {
                          toast.success(t('toast.cancelled'))
                          onClose()
                        },
                        onError: notify,
                      })
                    }
                  >
                    {t('drawer.cancel')}
                  </Button>
                )}
              </>
            )
          }}
        </QueryBoundary>
      </SheetContent>
    </Sheet>
  )
}
