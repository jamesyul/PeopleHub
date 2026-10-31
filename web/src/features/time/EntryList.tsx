import { useState } from 'react'
import { Lock, Pencil, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTimeMutations } from '@/api/queries'
import type { TimeEntry } from '@/api/types'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from '@/components/ui/sonner'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { formatClockTime, formatMinutes } from '@/lib/time'
import { useApiError } from '@/lib/useApiError'
import { EntryDialog } from './EntryDialog'

/**
 * Entries as a list. Edit and delete appear only when the API says the entry is `editable`
 * (draft, month open, week not submitted); otherwise a lock note explains why there are none.
 */
export function EntryList({
  entries,
  tz,
  nowIso,
  showDate = false,
}: {
  entries: readonly TimeEntry[]
  tz: string
  nowIso: string
  showDate?: boolean
}) {
  const { t } = useTranslation('time')
  const { remove } = useTimeMutations()
  const { message } = useApiError()
  const [editing, setEditing] = useState<TimeEntry | null>(null)
  const [deleting, setDeleting] = useState<TimeEntry | null>(null)

  return (
    <>
      <ul className="flex flex-col gap-2">
        {entries.map((e) => (
          <li
            key={e.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface p-3"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {showDate && (
                  <span className="mr-2 text-muted">
                    {formatDate(parseIsoDate(e.workDate), {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </span>
                )}
                {formatClockTime(e.checkInAt, tz)} -{' '}
                {e.checkOutAt ? formatClockTime(e.checkOutAt, tz) : t('entry.inProgress')}
              </p>
              <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
                <span>
                  {e.checkOutAt
                    ? t('entry.worked', { time: formatMinutes(e.workedMinutes) })
                    : t('entry.open')}
                </span>
                {e.breakMinutes > 0 && (
                  <span>- {t('entry.breakShort', { minutes: e.breakMinutes })}</span>
                )}
                <Badge>{t(`source.${e.source}`)}</Badge>
                <StatusBadge status={e.status} />
              </p>
              {e.manualReason && (
                <p className="text-sm text-muted">
                  {t('entry.reasonLabel')}: {e.manualReason}
                </p>
              )}
              {e.note && <p className="text-sm">{e.note}</p>}
            </div>
            {e.editable ? (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11 sm:min-h-8"
                  onClick={() => setEditing(e)}
                >
                  <Pencil aria-hidden="true" />
                  {t('entry.edit')}
                  <span className="sr-only"> ({formatClockTime(e.checkInAt, tz)})</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 sm:min-h-8"
                  onClick={() => setDeleting(e)}
                >
                  <Trash2 aria-hidden="true" />
                  {t('entry.delete')}
                  <span className="sr-only"> ({formatClockTime(e.checkInAt, tz)})</span>
                </Button>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-muted">
                <Lock className="size-3" aria-hidden="true" />
                {t('entry.locked')}
              </span>
            )}
          </li>
        ))}
      </ul>

      {editing && (
        <EntryDialog entry={editing} tz={tz} nowIso={nowIso} onClose={() => setEditing(null)} />
      )}

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('entry.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {deleting &&
                t('entry.deleteText', {
                  range: `${formatClockTime(deleting.checkInAt, tz)} - ${
                    deleting.checkOutAt
                      ? formatClockTime(deleting.checkOutAt, tz)
                      : t('entry.inProgress')
                  }`,
                })}
            </DialogDescription>
          </DialogHeader>
          {remove.isError && (
            <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger-soft-fg">
              {message(remove.error)}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              {t('form.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() =>
                deleting &&
                remove.mutate(deleting.id, {
                  onSuccess: () => {
                    toast.success(t('entry.deleted'))
                    setDeleting(null)
                  },
                })
              }
            >
              {t('entry.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
