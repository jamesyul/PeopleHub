import { useState } from 'react'
import { CheckCircle2, ChevronRight, Clock, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { useBatchAction, useTasks } from '@/api/queries'
import type { BatchItem, BpAction, TaskItem } from '@/api/types'
import { FormField } from '@/components/FormField'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useApiError } from '@/lib/useApiError'
import { ProcessDrawer } from './ProcessDrawer'

function TaskRow({
  task,
  selectable,
  selected,
  onToggle,
  onOpen,
}: {
  task: TaskItem
  selectable: boolean
  selected: boolean
  onToggle: () => void
  onOpen: () => void
}) {
  const { t } = useTranslation('inbox')
  const loc = useLocalized()
  const overdue =
    task.status === 'Pending' && task.dueAt !== null && new Date(task.dueAt) < new Date()
  return (
    <li className="flex items-stretch gap-3 rounded-lg border border-line bg-surface p-3 shadow-sm">
      {selectable && (
        <div className="flex items-center">
          <Checkbox
            checked={selected}
            onChange={onToggle}
            aria-label={t('batch.select', { name: task.subjectName })}
          />
        </div>
      )}
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-md text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">
            {loc(task.definitionNameEn, task.definitionNameEs)} - {task.subjectName}
          </span>
          <span className="block truncate text-sm text-muted">
            {loc(task.stepNameEn, task.stepNameEs)} - {t('row.from', { name: task.initiatorName })}{' '}
            - {t('row.effective', { date: formatDate(parseIsoDate(task.effectiveDate)) })}
          </span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            {task.status !== 'Pending' && <StatusBadge status={task.status} />}
            {overdue && (
              <Badge variant="danger">
                <Clock aria-hidden="true" />
                {t('row.overdue')}
              </Badge>
            )}
            {task.dueAt && task.status === 'Pending' && !overdue && (
              <Badge>{t('row.due', { date: formatDate(task.dueAt) })}</Badge>
            )}
            {task.delegatedFromEmployeeId !== null && (
              <Badge variant="accent">{t('row.delegated')}</Badge>
            )}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </button>
    </li>
  )
}

/** Batch decision dialog: comment, then per-item results from POST /tasks/batch. */
function BatchDialog({
  action,
  tasks,
  onClose,
}: {
  action: BpAction | null
  tasks: TaskItem[]
  onClose: (done: boolean) => void
}) {
  const { t } = useTranslation(['inbox', 'errors'])
  const batch = useBatchAction()
  const { message, notify } = useApiError()
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const results: BatchItem[] | undefined = batch.data

  function submit() {
    if (!action) return
    if ((action === 'Deny' || action === 'SendBack') && !comment.trim()) {
      setError(t('comment.required'))
      return
    }
    batch.mutate(
      { taskIds: tasks.map((x) => x.id), action, comment: comment.trim() },
      { onError: notify },
    )
  }
  const nameOf = (id: number) => tasks.find((x) => x.id === id)?.subjectName ?? `#${id}`

  return (
    <Dialog open={action !== null} onOpenChange={(o) => !o && onClose(Boolean(results))}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {action && t('batch.title', { action: t(`action.${action}`), count: tasks.length })}
          </DialogTitle>
          <DialogDescription>
            {results ? t('batch.resultsHint') : t('batch.hint')}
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
                  <span className="font-semibold">{nameOf(r.taskId)}</span>:{' '}
                  {r.ok ? t('batch.ok') : message(new ApiError(400, r.code ?? 'unknown'))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <FormField label={t('comment.label')} error={error}>
            <Textarea
              value={comment}
              onChange={(e) => {
                setComment(e.target.value)
                setError(null)
              }}
            />
          </FormField>
        )}

        <DialogFooter>
          {results ? (
            <Button onClick={() => onClose(true)}>{t('batch.close')}</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onClose(false)}>
                {t('batch.cancel')}
              </Button>
              <Button disabled={batch.isPending} onClick={submit}>
                {action && t(`action.${action}`)}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function TaskList({ archive }: { archive: boolean }) {
  const { t } = useTranslation('inbox')
  const query = useTasks(archive)
  const [open, setOpen] = useState<number | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [batchAction, setBatchAction] = useState<BpAction | null>(null)
  const [batchTasks, setBatchTasks] = useState<TaskItem[]>([])

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <>
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={archive ? t('empty.archive') : t('empty.actions')}
        emptyText={archive ? t('empty.archiveText') : t('empty.actionsText')}
      >
        {(tasks) => {
          const chosen = tasks.filter((x) => selected.has(x.id))
          const allTodo = chosen.length > 0 && chosen.every((x) => x.kind === 'Todo')
          const allApproval = chosen.length > 0 && chosen.every((x) => x.kind === 'Approval')
          const actions: BpAction[] = allTodo
            ? ['Done']
            : allApproval
              ? ['Approve', 'SendBack', 'Deny']
              : []
          return (
            <div className="flex flex-col gap-3">
              {!archive && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-sunken p-3">
                  <Checkbox
                    id="select-all"
                    checked={chosen.length === tasks.length}
                    onChange={() =>
                      setSelected(
                        chosen.length === tasks.length
                          ? new Set()
                          : new Set(tasks.map((x) => x.id)),
                      )
                    }
                  />
                  <label htmlFor="select-all" className="text-sm font-medium">
                    {chosen.length > 0
                      ? t('batch.selected', { count: chosen.length })
                      : t('batch.selectAll')}
                  </label>
                  <div className="flex flex-wrap gap-2 sm:ml-auto">
                    {actions.map((a) => (
                      <Button
                        key={a}
                        size="sm"
                        variant={
                          a === 'Deny' ? 'destructive' : a === 'SendBack' ? 'outline' : 'default'
                        }
                        onClick={() => {
                          setBatchTasks(chosen)
                          setBatchAction(a)
                        }}
                      >
                        {t(`action.${a}`)}
                      </Button>
                    ))}
                    {chosen.length > 0 && actions.length === 0 && (
                      <span className="text-sm text-muted">{t('batch.mixed')}</span>
                    )}
                  </div>
                </div>
              )}
              <ul className="flex flex-col gap-2">
                {tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    selectable={!archive}
                    selected={selected.has(task.id)}
                    onToggle={() => toggle(task.id)}
                    onOpen={() => setOpen(task.id)}
                  />
                ))}
              </ul>
              <BatchDialog
                key={batchAction ?? 'none'}
                action={batchAction}
                tasks={batchTasks}
                onClose={(done) => {
                  setBatchAction(null)
                  if (done) setSelected(new Set())
                }}
              />
            </div>
          )
        }}
      </QueryBoundary>
      <ProcessDrawer taskId={open} onClose={() => setOpen(null)} />
    </>
  )
}
