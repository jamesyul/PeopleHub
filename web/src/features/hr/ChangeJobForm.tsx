import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useEmployee, useHcmMutations, useLookups } from '@/api/queries'
import type { ChangeJobInput, EmployeeCard } from '@/api/types'
import { DiffTable, type DiffRow } from '@/components/DiffTable'
import { EmployeePicker } from '@/components/EmployeePicker'
import { FormError, FormField } from '@/components/FormField'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { toIsoDate } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { useApiError } from '@/lib/useApiError'

export const CHANGE_REASONS = [
  'Promotion',
  'Transfer',
  'ManagerChange',
  'WorkingTimeChange',
  'Other',
] as const

/** Effective-dated job change with a before/after preview. Starts hcm.change_job (needs approval). */
export function ChangeJobForm({ employeeId, onDone }: { employeeId: number; onDone: () => void }) {
  const { t } = useTranslation('hr')
  const { message } = useApiError()
  const employee = useEmployee(employeeId)
  const lookups = useLookups()
  const { changeJob } = useHcmMutations()

  const [effectiveDate, setEffectiveDate] = useState(toIsoDate())
  const [reasonCode, setReasonCode] = useState('')
  const [orgId, setOrgId] = useState('')
  const [positionId, setPositionId] = useState('')
  const [manager, setManager] = useState<EmployeeCard | null>(null)
  const [costCenterId, setCostCenterId] = useState('')
  const [locationId, setLocationId] = useState('')
  const [fte, setFte] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const num = (v: string) => (v === '' ? null : Number(v))

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!effectiveDate) errs.effectiveDate = t('form.required')
    if (!reasonCode) errs.reasonCode = t('form.required')
    const fteValue = fte === '' ? null : Number(fte.replace(',', '.'))
    if (fteValue !== null && !(fteValue > 0 && fteValue <= 1)) errs.fte = t('form.fteRange')
    const changed =
      [positionId, orgId, costCenterId, locationId, fte].some((v) => v !== '') || manager !== null
    if (!changed) errs.form = t('changeJob.nothing')
    setErrors(errs)
    if (Object.keys(errs).length) return

    const body: ChangeJobInput = {
      effectiveDate,
      reasonCode,
      positionId: num(positionId),
      supervisoryOrgId: num(orgId),
      managerId: manager?.id ?? null,
      costCenterId: num(costCenterId),
      locationId: num(locationId),
      fte: fteValue,
    }
    changeJob.mutate(
      { id: employeeId, body },
      {
        onSuccess: () => {
          toast.success(t('changeJob.submitted'))
          onDone()
        },
      },
    )
  }

  return (
    <QueryBoundary query={employee} rows={3}>
      {(detail) => {
        const { card, job } = detail
        const l = lookups.data
        const openPositions = (l?.positions ?? []).filter(
          (p) => p.status === 'Open' && (orgId === '' || p.supervisoryOrgId === Number(orgId)),
        )
        const rows: DiffRow[] = []
        if (positionId)
          rows.push({
            label: t('field.position'),
            current: card.jobTitle,
            proposed: l?.positions.find((p) => p.id === Number(positionId))?.title,
          })
        if (orgId)
          rows.push({
            label: t('field.org'),
            current: card.orgName,
            proposed: l?.orgs.find((o) => o.id === Number(orgId))?.name,
          })
        if (manager)
          rows.push({
            label: t('field.manager'),
            current: card.managerName,
            proposed: manager.displayName,
          })
        if (costCenterId)
          rows.push({
            label: t('field.costCenter'),
            current: job?.costCenterName,
            proposed: l?.costCenters.find((c) => c.id === Number(costCenterId))?.name,
          })
        if (locationId)
          rows.push({
            label: t('field.location'),
            current: card.locationName,
            proposed: l?.locations.find((x) => x.id === Number(locationId))?.name,
          })
        if (fte)
          rows.push({
            label: t('field.fte'),
            current: job ? formatNumber(job.fte) : '',
            proposed: fte,
          })

        return (
          <form onSubmit={submit} noValidate className="grid gap-5">
            <PersonChip
              name={card.displayName}
              subtitle={[card.jobTitle, card.orgName].filter(Boolean).join(' - ')}
            />
            <p className="text-sm text-muted">{t('changeJob.hint')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('field.effectiveDate')} error={errors.effectiveDate}>
                <Input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                />
              </FormField>
              <FormField label={t('field.reason')} error={errors.reasonCode}>
                <Select value={reasonCode} onChange={(e) => setReasonCode(e.target.value)}>
                  <option value="">{t('form.choose')}</option>
                  {CHANGE_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {t(`reason.${r}`)}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('field.org')}>
                <Select
                  value={orgId}
                  onChange={(e) => {
                    setOrgId(e.target.value)
                    setPositionId('')
                  }}
                >
                  <option value="">{t('changeJob.noChange')}</option>
                  {l?.orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('field.position')} hint={t('changeJob.positionHint')}>
                <Select value={positionId} onChange={(e) => setPositionId(e.target.value)}>
                  <option value="">{t('changeJob.noChange')}</option>
                  {openPositions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.code})
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('field.costCenter')}>
                <Select value={costCenterId} onChange={(e) => setCostCenterId(e.target.value)}>
                  <option value="">{t('changeJob.noChange')}</option>
                  {l?.costCenters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('field.location')}>
                <Select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                  <option value="">{t('changeJob.noChange')}</option>
                  {l?.locations.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('field.fte')} hint={t('form.fteHint')} error={errors.fte}>
                <Input
                  inputMode="decimal"
                  value={fte}
                  onChange={(e) => setFte(e.target.value)}
                  placeholder={t('changeJob.noChange')}
                />
              </FormField>
            </div>
            <FormField label={t('field.manager')}>
              <EmployeePicker value={manager} onChange={setManager} excludeIds={[employeeId]} />
            </FormField>

            <section aria-labelledby="preview-title" className="flex flex-col gap-2">
              <h3 id="preview-title" className="text-sm font-bold">
                {t('changeJob.preview')}
              </h3>
              <DiffTable rows={rows} />
            </section>

            {errors.form && <FormError>{errors.form}</FormError>}
            {changeJob.isError && <FormError>{message(changeJob.error)}</FormError>}
            <div>
              <Button type="submit" disabled={changeJob.isPending}>
                {t('changeJob.submit')}
              </Button>
            </div>
          </form>
        )
      }}
    </QueryBoundary>
  )
}
