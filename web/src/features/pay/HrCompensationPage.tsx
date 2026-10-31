import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { ShieldAlert, TrendingUp, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useEmployee, useEmployeeComp, usePayMutations } from '@/api/queries'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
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
import { toIsoDate } from '@/lib/dates'
import { useCan } from '@/lib/permissions'
import { useApiError } from '@/lib/useApiError'
import { CompView } from './CompView'

export const COMP_REASONS = ['Merit', 'Promotion', 'MarketAdjustment', 'Correction'] as const

/** Banner shown on every HR view of someone else's pay: reads are written to the access log. */
export function LoggedNotice() {
  const { t } = useTranslation('pay')
  return (
    <p
      role="note"
      className="mb-4 flex items-start gap-2 rounded-lg bg-info-soft p-3 text-sm text-info-soft-fg"
    >
      <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {t('hr.logged')}
    </p>
  )
}

type Errors = Partial<Record<'date' | 'salary' | 'reason', string>>

function ChangeDialog({
  employeeId,
  currency,
  currentGrade,
  onClose,
}: {
  employeeId: number
  currency: string
  currentGrade: string | null
  onClose: () => void
}) {
  const { t } = useTranslation('pay')
  const { message } = useApiError()
  const { changeComp } = usePayMutations()
  const [date, setDate] = useState(toIsoDate())
  const [salary, setSalary] = useState('')
  const [grade, setGrade] = useState(currentGrade ?? '')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Errors>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Errors = {}
    const value = Number(salary.replace(',', '.'))
    if (!date) errs.date = t('form.required')
    if (!salary || !Number.isFinite(value) || value <= 0) errs.salary = t('hr.salaryInvalid')
    if (!reason) errs.reason = t('form.required')
    setErrors(errs)
    if (Object.keys(errs).length) return
    changeComp.mutate(
      {
        employeeId,
        body: {
          effectiveDate: date,
          baseSalary: value,
          grade: grade.trim() || null,
          reasonCode: reason,
        },
      },
      {
        onSuccess: () => {
          toast.success(t('hr.proposed'))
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
            <DialogTitle>{t('hr.changeTitle')}</DialogTitle>
            <DialogDescription>{t('hr.changeHint')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('hr.effective')} error={errors.date}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <FormField
            label={t('hr.newSalary', { currency })}
            error={errors.salary}
            hint={t('hr.salaryHint')}
          >
            <Input inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} />
          </FormField>
          <FormField label={t('hr.grade')}>
            <Input value={grade} maxLength={20} onChange={(e) => setGrade(e.target.value)} />
          </FormField>
          <FormField label={t('hr.reason')} error={errors.reason}>
            <Select value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">{t('hr.choose')}</option>
              {COMP_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(`reason.${r}`)}
                </option>
              ))}
            </Select>
          </FormField>
          {changeComp.isError && <FormError>{message(changeComp.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={changeComp.isPending}>
              {t('hr.propose')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function HrCompensationPage() {
  const { t } = useTranslation('pay')
  const id = Number(useParams().id)
  const can = useCan()
  const person = useEmployee(id)
  const query = useEmployeeComp(id)
  const [changing, setChanging] = useState(false)
  const name = person.data?.card.displayName ?? `#${id}`

  return (
    <>
      <PageHeader
        title={t('hr.compTitle', { name })}
        description={t('hr.compDescription')}
        actions={
          <>
            {can('comp.change') && (
              <Button onClick={() => setChanging(true)} disabled={!query.data}>
                <TrendingUp aria-hidden="true" />
                {t('hr.changeTitle')}
              </Button>
            )}
            {can('pay.view') && (
              <Button asChild variant="outline">
                <Link to={`/hr/payroll/${id}`}>
                  <Wallet aria-hidden="true" />
                  {t('hr.payslipsOf')}
                </Link>
              </Button>
            )}
          </>
        }
      />
      <LoggedNotice />
      <QueryBoundary query={query} rows={4}>
        {(d) => (
          <>
            <CompView summary={d.summary} history={d.history} rewards={d.rewards} />
            {changing && (
              <ChangeDialog
                employeeId={id}
                currency={d.summary.currency}
                currentGrade={d.summary.current?.grade ?? null}
                onClose={() => setChanging(false)}
              />
            )}
          </>
        )}
      </QueryBoundary>
    </>
  )
}
