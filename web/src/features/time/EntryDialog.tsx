import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useTimeMutations } from '@/api/queries'
import type { TimeEntry } from '@/api/types'
import { FormError, FormField } from '@/components/FormField'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { fromZonedInput, MAX_SHIFT_MINUTES, toZonedInput } from '@/lib/time'
import { useApiError } from '@/lib/useApiError'

type Errors = Partial<Record<'start' | 'end' | 'break' | 'reason', string>>

/**
 * Add a manual entry, edit an entry, or correct a forgotten check-out (the open entry: the end time is
 * empty and must be filled in). Times are shown and entered in the employee's time zone; a reason is
 * always required and is kept with the entry and in the audit log.
 */
export function EntryDialog({
  entry,
  forgotten = false,
  tz,
  nowIso,
  onClose,
}: {
  /** The entry to edit; omit to add a manual one. */
  entry?: TimeEntry
  /** True when `entry` is an old open entry: shows the "forgot to check out" wording. */
  forgotten?: boolean
  tz: string
  /** Server "now", used as the default end of a new entry. */
  nowIso: string
  onClose: () => void
}) {
  const { t } = useTranslation('time')
  const { message } = useApiError()
  const { add, update } = useTimeMutations()
  const mutation = entry ? update : add
  const nowLocal = toZonedInput(nowIso, tz)
  const [start, setStart] = useState(() =>
    entry
      ? toZonedInput(entry.checkInAt, tz)
      : toZonedInput(new Date(new Date(nowIso).getTime() - 3600_000).toISOString(), tz),
  )
  const [end, setEnd] = useState(() =>
    entry ? (entry.checkOutAt ? toZonedInput(entry.checkOutAt, tz) : '') : nowLocal,
  )
  const [breakMinutes, setBreakMinutes] = useState(String(entry?.breakMinutes ?? 0))
  const [note, setNote] = useState(entry?.note ?? '')
  const [reason, setReason] = useState(entry?.manualReason ?? '')
  const [errors, setErrors] = useState<Errors>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Errors = {}
    const brk = Number(breakMinutes)
    if (!start) errs.start = t('form.required')
    if (!end) errs.end = t('form.required')
    else if (start && end <= start) errs.end = t('form.endAfterStart')
    else if (start) {
      const minutes =
        (new Date(fromZonedInput(end, tz)).getTime() -
          new Date(fromZonedInput(start, tz)).getTime()) /
        60000
      if (minutes > MAX_SHIFT_MINUTES) errs.end = t('form.tooLong')
      else if (Number.isFinite(brk) && brk >= minutes) errs.break = t('form.breakTooLong')
    }
    if (!Number.isInteger(brk) || brk < 0 || brk > 600) errs.break = t('form.breakInvalid')
    if (!reason.trim()) errs.reason = t('form.required')
    setErrors(errs)
    if (Object.keys(errs).length) return
    const body = {
      checkInAt: fromZonedInput(start, tz),
      checkOutAt: fromZonedInput(end, tz),
      breakMinutes: brk,
      note: note.trim() || null,
      reason: reason.trim(),
    }
    const onSuccess = () => {
      toast.success(t(entry ? 'entry.saved' : 'entry.added'))
      onClose()
    }
    if (entry) update.mutate({ id: entry.id, body }, { onSuccess })
    else add.mutate(body, { onSuccess })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              {forgotten ? t('entry.fixTitle') : entry ? t('entry.editTitle') : t('entry.addTitle')}
            </DialogTitle>
            <DialogDescription>
              {forgotten ? t('entry.fixHint') : t('entry.hint')}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('entry.start')} error={errors.start}>
              <Input
                type="datetime-local"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </FormField>
            <FormField
              label={t('entry.end')}
              error={errors.end}
              hint={forgotten ? t('entry.endHint') : undefined}
            >
              <Input
                type="datetime-local"
                value={end}
                min={start || undefined}
                onChange={(e) => setEnd(e.target.value)}
              />
            </FormField>
          </div>
          <FormField label={t('entry.break')} error={errors.break} hint={t('entry.breakHint')}>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={600}
              value={breakMinutes}
              onChange={(e) => setBreakMinutes(e.target.value)}
            />
          </FormField>
          <FormField label={t('entry.note')}>
            <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          <FormField label={t('entry.reason')} error={errors.reason} hint={t('entry.reasonHint')}>
            <Textarea value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          </FormField>
          {mutation.isError && <FormError>{message(mutation.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {t('entry.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
