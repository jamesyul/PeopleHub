import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { CalendarDays, Inbox, Scale, Undo2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAbsenceMutations, useLeaves, useRequestableTypes, useTasks } from '@/api/queries'
import type { EmployeeCard, Loa, LoaStatus } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { EmployeePicker } from '@/components/EmployeePicker'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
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
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { ProcessDrawer } from '@/features/inbox/ProcessDrawer'
import { parseIsoDate, toIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useApiError } from '@/lib/useApiError'
import { AttachmentList } from './AttachmentList'

const STATUSES: LoaStatus[] = ['Pending', 'Approved', 'Active', 'Returned', 'Denied', 'Cancelled']

function ReturnDialog({ leave, onClose }: { leave: Loa; onClose: () => void }) {
  const { t } = useTranslation('absence')
  const { message } = useApiError()
  const { returnFromLeave } = useAbsenceMutations()
  const [date, setDate] = useState(toIsoDate())
  const [error, setError] = useState<string | null>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!date) return setError(t('form.required'))
    if (date < leave.startDate) return setError(t('hr.returnBeforeStart'))
    setError(null)
    returnFromLeave.mutate(
      { id: leave.id, returnDate: date },
      {
        onSuccess: () => {
          toast.success(t('hr.returnRecorded'))
          onClose()
        },
      },
    )
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t('hr.returnTitle')}</DialogTitle>
            <DialogDescription>
              {t('hr.returnHint', { name: leave.employeeName })}
            </DialogDescription>
          </DialogHeader>
          <FormField label={t('hr.returnDate')} error={error}>
            <Input
              type="date"
              value={date}
              min={leave.startDate}
              onChange={(e) => setDate(e.target.value)}
            />
          </FormField>
          {returnFromLeave.isError && <FormError>{message(returnFromLeave.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={returnFromLeave.isPending}>
              {t('hr.recordReturn')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type AdjustErrors = Partial<Record<'employee' | 'type' | 'amount' | 'note', string>>

function AdjustDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  const { message } = useApiError()
  const types = useRequestableTypes()
  const { adjust } = useAbsenceMutations()
  const [employee, setEmployee] = useState<EmployeeCard | null>(null)
  const [typeId, setTypeId] = useState('')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<AdjustErrors>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: AdjustErrors = {}
    const value = Number(amount.replace(',', '.'))
    if (!employee) errs.employee = t('form.required')
    if (!typeId) errs.type = t('form.required')
    if (!amount || !Number.isFinite(value) || value === 0) errs.amount = t('hr.amountInvalid')
    if (!note.trim()) errs.note = t('form.required')
    setErrors(errs)
    if (Object.keys(errs).length || !employee) return
    adjust.mutate(
      {
        employeeId: employee.id,
        absenceTypeId: Number(typeId),
        year: Number(year),
        amount: value,
        note: note.trim(),
      },
      {
        onSuccess: () => {
          toast.success(t('hr.adjusted'))
          onClose()
        },
      },
    )
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t('hr.adjustTitle')}</DialogTitle>
            <DialogDescription>{t('hr.adjustHint')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('hr.employee')} error={errors.employee}>
            <EmployeePicker value={employee} onChange={setEmployee} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('hr.type')} error={errors.type}>
              <Select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                <option value="">{t('request.choose')}</option>
                {types.data?.absenceTypes.map((x) => (
                  <option key={x.id} value={x.id}>
                    {loc(x.nameEn, x.nameEs)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={t('hr.year')}>
              <Input
                type="number"
                inputMode="numeric"
                min={2000}
                max={2100}
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </FormField>
          </div>
          <FormField label={t('hr.amount')} error={errors.amount} hint={t('hr.amountHint')}>
            <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </FormField>
          <FormField label={t('hr.note')} error={errors.note}>
            <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          {adjust.isError && <FormError>{message(adjust.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={adjust.isPending}>
              {t('hr.adjust')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function LoaQueue() {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  const [status, setStatus] = useState<'' | LoaStatus>('')
  const query = useLeaves(true, status || undefined)
  const tasks = useTasks(false)
  const [returning, setReturning] = useState<Loa | null>(null)
  const [reviewTask, setReviewTask] = useState<number | null>(null)
  const d = (s: string) => formatDate(parseIsoDate(s))

  return (
    <section aria-labelledby="loa-queue" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="loa-queue" className="text-lg font-semibold">
          {t('hr.queue')}
        </h2>
        <div className="w-full max-w-56">
          <FormField label={t('hr.filterStatus')}>
            <Select value={status} onChange={(e) => setStatus(e.target.value as '' | LoaStatus)}>
              <option value="">{t('hr.allStatuses')}</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`status.${s}`, { ns: 'common' })}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
      </div>
      <QueryBoundary
        query={query}
        isEmpty={(r) => r.length === 0}
        emptyTitle={t('hr.queueEmpty')}
        emptyText={t('hr.queueEmptyText')}
      >
        {(rows) => (
          <DataTable
            caption={t('hr.queue')}
            rows={[...rows].sort((a, b) => b.startDate.localeCompare(a.startDate))}
            rowKey={(r) => r.id}
            columns={[
              {
                header: t('hr.employee'),
                cell: (r) => <PersonChip id={r.employeeId} name={r.employeeName} />,
              },
              { header: t('hr.type'), cell: (r) => loc(r.typeNameEn, r.typeNameEs) },
              {
                header: t('calendar.dates'),
                cell: (r) => `${d(r.startDate)} - ${d(r.actualReturnDate ?? r.expectedEndDate)}`,
              },
              { header: t('calendar.status'), cell: (r) => <StatusBadge status={r.status} /> },
              {
                header: t('requests.files'),
                cell: (r) =>
                  r.attachments.length > 0 ? (
                    <AttachmentList attachments={r.attachments} />
                  ) : (
                    <span className="text-muted">{t('summary.noFiles')}</span>
                  ),
              },
              {
                header: t('form.actions'),
                cell: (r) => {
                  const task = tasks.data?.find(
                    (x) => x.instanceId === r.processId && x.status === 'Pending',
                  )
                  return (
                    <div className="flex flex-wrap justify-end gap-2 sm:justify-start">
                      {r.status === 'Pending' && task && (
                        <Button
                          size="sm"
                          className="min-h-11 sm:min-h-8"
                          onClick={() => setReviewTask(task.id)}
                        >
                          {t('hr.review')}
                        </Button>
                      )}
                      {r.status === 'Pending' && (
                        <Button asChild size="sm" variant="outline" className="min-h-11 sm:min-h-8">
                          <Link to="/inbox">
                            <Inbox aria-hidden="true" />
                            {t('hr.openInbox')}
                          </Link>
                        </Button>
                      )}
                      {r.status === 'Active' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-11 sm:min-h-8"
                          onClick={() => setReturning(r)}
                        >
                          <Undo2 aria-hidden="true" />
                          {t('hr.recordReturn')}
                        </Button>
                      )}
                    </div>
                  )
                },
              },
            ]}
          />
        )}
      </QueryBoundary>
      {returning && <ReturnDialog leave={returning} onClose={() => setReturning(null)} />}
      <ProcessDrawer taskId={reviewTask} onClose={() => setReviewTask(null)} />
    </section>
  )
}

export function HrAbsencePage() {
  const { t } = useTranslation('absence')
  const [adjusting, setAdjusting] = useState(false)
  return (
    <>
      <PageHeader
        title={t('hr.title')}
        description={t('hr.description')}
        actions={
          <>
            <Button onClick={() => setAdjusting(true)}>
              <Scale aria-hidden="true" />
              {t('hr.adjustTitle')}
            </Button>
            <Button asChild variant="outline">
              <Link to="/absence/team">
                <CalendarDays aria-hidden="true" />
                {t('hr.calendar')}
              </Link>
            </Button>
          </>
        }
      />
      <LoaQueue />
      {adjusting && <AdjustDialog onClose={() => setAdjusting(false)} />}
    </>
  )
}
