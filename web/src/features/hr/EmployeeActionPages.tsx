import { useState, type FormEvent } from 'react'
import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { useEmployee, useHcmMutations } from '@/api/queries'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { toIsoDate } from '@/lib/dates'
import { useApiError } from '@/lib/useApiError'
import { ChangeJobForm } from './ChangeJobForm'

const useEmployeeId = () => {
  const n = Number(useParams().id)
  return Number.isInteger(n) && n > 0 ? n : 0
}

export function ChangeJobPage() {
  const { t } = useTranslation('hr')
  const id = useEmployeeId()
  const navigate = useNavigate()
  return (
    <>
      <PageHeader title={t('changeJob.title')} description={t('changeJob.description')} />
      <Card className="max-w-3xl">
        <ChangeJobForm employeeId={id} onDone={() => void navigate('/inbox?tab=requests')} />
      </Card>
    </>
  )
}

export const TERMINATE_REASONS = [
  'Resignation',
  'Dismissal',
  'EndOfContract',
  'Retirement',
  'Other',
] as const

export function TerminatePage() {
  const { t } = useTranslation('hr')
  const { message } = useApiError()
  const id = useEmployeeId()
  const navigate = useNavigate()
  const employee = useEmployee(id)
  const { terminate } = useHcmMutations()
  const [date, setDate] = useState(toIsoDate())
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!date) errs.date = t('form.required')
    if (!reason) errs.reason = t('form.required')
    setErrors(errs)
    if (Object.keys(errs).length) return
    terminate.mutate(
      { id, body: { terminationDate: date, reasonCode: reason } },
      {
        onSuccess: () => {
          toast.success(t('terminate.submitted'))
          void navigate('/inbox?tab=requests')
        },
      },
    )
  }

  return (
    <>
      <PageHeader title={t('terminate.title')} description={t('terminate.description')} />
      <QueryBoundary query={employee} rows={2}>
        {(detail) => (
          <Card className="max-w-2xl">
            <PersonChip
              name={detail.card.displayName}
              subtitle={[detail.card.jobTitle, detail.card.orgName].filter(Boolean).join(' - ')}
            />
            <p className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning-soft-fg">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t('terminate.warning')}
            </p>
            <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('terminate.date')}
                hint={t('terminate.dateHint')}
                error={errors.date}
              >
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </FormField>
              <FormField label={t('field.reason')} error={errors.reason}>
                <Select value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="">{t('form.choose')}</option>
                  {TERMINATE_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {t(`reason.${r}`)}
                    </option>
                  ))}
                </Select>
              </FormField>
              {terminate.isError && (
                <div className="sm:col-span-2">
                  <FormError>{message(terminate.error)}</FormError>
                </div>
              )}
              <div className="sm:col-span-2">
                <Button type="submit" variant="destructive" disabled={terminate.isPending}>
                  {t('terminate.submit')}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </QueryBoundary>
    </>
  )
}
