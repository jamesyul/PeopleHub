import { useState } from 'react'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useHcmMutations, useLookups } from '@/api/queries'
import type { EmployeeCard, HireInput } from '@/api/types'
import { DefinitionList } from '@/components/DefinitionList'
import { EmployeePicker } from '@/components/EmployeePicker'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { parseIsoDate, toIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useApiError } from '@/lib/useApiError'

const STEPS = ['person', 'job', 'placement', 'review'] as const
const WORKER_TYPES = ['Employee', 'Contractor', 'Intern'] as const

interface Form {
  legalFirstName: string
  legalLastName: string
  preferredName: string
  birthDate: string
  hireDate: string
  orgId: string
  positionId: string
  workerType: HireInput['workerType']
  fte: string
  manager: EmployeeCard | null
  costCenterId: string
  locationId: string
}

/** Hire wizard: identity, job, placement, review. Starts the hcm.hire process (HR approval). */
export function HirePage() {
  const { t } = useTranslation('hr')
  const { message } = useApiError()
  const navigate = useNavigate()
  const lookups = useLookups()
  const { hire } = useHcmMutations()
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [f, setF] = useState<Form>({
    legalFirstName: '',
    legalLastName: '',
    preferredName: '',
    birthDate: '',
    hireDate: toIsoDate(),
    orgId: '',
    positionId: '',
    workerType: 'Employee',
    fte: '1',
    manager: null,
    costCenterId: '',
    locationId: '',
  })
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((prev) => ({ ...prev, [k]: v }))

  function validate(s: number) {
    const e: Record<string, string> = {}
    const req = t('form.required')
    if (s === 0) {
      if (!f.legalFirstName.trim()) e.legalFirstName = req
      if (!f.legalLastName.trim()) e.legalLastName = req
      if (!f.birthDate) e.birthDate = req
      else if (parseIsoDate(f.birthDate) > new Date()) e.birthDate = t('hire.birthFuture')
    }
    if (s === 1) {
      if (!f.hireDate) e.hireDate = req
      if (!f.orgId) e.orgId = req
      if (!f.positionId) e.positionId = req
      const fte = Number(f.fte.replace(',', '.'))
      if (!(fte > 0 && fte <= 1)) e.fte = t('form.fteRange')
    }
    if (s === 2) {
      if (!f.costCenterId) e.costCenterId = req
      if (!f.locationId) e.locationId = req
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function next() {
    if (validate(step)) setStep(step + 1)
  }

  function submit() {
    const body: HireInput = {
      legalFirstName: f.legalFirstName.trim(),
      legalLastName: f.legalLastName.trim(),
      preferredName: f.preferredName.trim() || null,
      birthDate: f.birthDate,
      hireDate: f.hireDate,
      positionId: Number(f.positionId),
      supervisoryOrgId: Number(f.orgId),
      managerId: f.manager?.id ?? null,
      costCenterId: Number(f.costCenterId),
      locationId: Number(f.locationId),
      workerType: f.workerType,
      fte: Number(f.fte.replace(',', '.')),
    }
    hire.mutate(body, {
      onSuccess: () => {
        toast.success(t('hire.submitted'))
        void navigate('/inbox?tab=requests')
      },
    })
  }

  return (
    <>
      <PageHeader title={t('newEmployee.title')} description={t('hire.description')} />
      <ol className="mb-6 flex flex-wrap gap-2" aria-label={t('hire.steps')}>
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm',
              i === step
                ? 'border-brand bg-brand-soft font-semibold text-brand-soft-fg'
                : 'border-line text-muted',
            )}
          >
            <span className="flex size-5 items-center justify-center rounded-full bg-sunken text-xs font-bold">
              {i < step ? <Check className="size-3" aria-hidden="true" /> : i + 1}
            </span>
            {t(`hire.step.${s}`)}
          </li>
        ))}
      </ol>

      <QueryBoundary query={lookups} rows={3}>
        {(l) => {
          const positions = l.positions.filter(
            (p) => p.status === 'Open' && p.supervisoryOrgId === Number(f.orgId),
          )
          return (
            <Card className="max-w-3xl">
              {step === 0 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label={t('hire.firstName')} error={errors.legalFirstName}>
                    <Input
                      value={f.legalFirstName}
                      onChange={(e) => set('legalFirstName', e.target.value)}
                      autoComplete="off"
                    />
                  </FormField>
                  <FormField label={t('hire.lastName')} error={errors.legalLastName}>
                    <Input
                      value={f.legalLastName}
                      onChange={(e) => set('legalLastName', e.target.value)}
                      autoComplete="off"
                    />
                  </FormField>
                  <FormField label={t('hire.preferredName')}>
                    <Input
                      value={f.preferredName}
                      onChange={(e) => set('preferredName', e.target.value)}
                      autoComplete="off"
                    />
                  </FormField>
                  <FormField label={t('hire.birthDate')} error={errors.birthDate}>
                    <Input
                      type="date"
                      value={f.birthDate}
                      onChange={(e) => set('birthDate', e.target.value)}
                    />
                  </FormField>
                </div>
              )}

              {step === 1 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label={t('field.org')} error={errors.orgId}>
                    <Select
                      value={f.orgId}
                      onChange={(e) => {
                        set('orgId', e.target.value)
                        set('positionId', '')
                      }}
                    >
                      <option value="">{t('form.choose')}</option>
                      {l.orgs.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField
                    label={t('field.position')}
                    error={errors.positionId}
                    hint={
                      f.orgId && positions.length === 0
                        ? t('hire.noOpenPositions')
                        : t('hire.openOnly')
                    }
                  >
                    <Select
                      value={f.positionId}
                      onChange={(e) => set('positionId', e.target.value)}
                      disabled={!f.orgId}
                    >
                      <option value="">{t('form.choose')}</option>
                      {positions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({p.code})
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label={t('field.hireDate')} error={errors.hireDate}>
                    <Input
                      type="date"
                      value={f.hireDate}
                      onChange={(e) => set('hireDate', e.target.value)}
                    />
                  </FormField>
                  <FormField label={t('field.workerType')}>
                    <Select
                      value={f.workerType}
                      onChange={(e) => set('workerType', e.target.value as Form['workerType'])}
                    >
                      {WORKER_TYPES.map((w) => (
                        <option key={w} value={w}>
                          {t(`workerType.${w}`)}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label={t('field.fte')} hint={t('form.fteHint')} error={errors.fte}>
                    <Input
                      inputMode="decimal"
                      value={f.fte}
                      onChange={(e) => set('fte', e.target.value)}
                    />
                  </FormField>
                </div>
              )}

              {step === 2 && (
                <div className="grid gap-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label={t('field.costCenter')} error={errors.costCenterId}>
                      <Select
                        value={f.costCenterId}
                        onChange={(e) => set('costCenterId', e.target.value)}
                      >
                        <option value="">{t('form.choose')}</option>
                        {l.costCenters.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField label={t('field.location')} error={errors.locationId}>
                      <Select
                        value={f.locationId}
                        onChange={(e) => set('locationId', e.target.value)}
                      >
                        <option value="">{t('form.choose')}</option>
                        {l.locations.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                  </div>
                  <FormField label={t('field.manager')} hint={t('hire.managerHint')}>
                    <EmployeePicker value={f.manager} onChange={(m) => set('manager', m)} />
                  </FormField>
                </div>
              )}

              {step === 3 && (
                <DefinitionList
                  items={[
                    {
                      label: t('hire.name'),
                      value:
                        `${f.legalFirstName} ${f.legalLastName}`.trim() +
                        (f.preferredName ? ` (${f.preferredName})` : ''),
                    },
                    { label: t('hire.birthDate'), value: formatDate(parseIsoDate(f.birthDate)) },
                    { label: t('field.hireDate'), value: formatDate(parseIsoDate(f.hireDate)) },
                    {
                      label: t('field.org'),
                      value: l.orgs.find((o) => o.id === Number(f.orgId))?.name,
                    },
                    {
                      label: t('field.position'),
                      value: l.positions.find((p) => p.id === Number(f.positionId))?.title,
                    },
                    { label: t('field.manager'), value: f.manager?.displayName },
                    {
                      label: t('field.costCenter'),
                      value: l.costCenters.find((c) => c.id === Number(f.costCenterId))?.name,
                    },
                    {
                      label: t('field.location'),
                      value: l.locations.find((x) => x.id === Number(f.locationId))?.name,
                    },
                    {
                      label: t('field.workerType'),
                      value: t(`workerType.${f.workerType ?? 'Employee'}`),
                    },
                    { label: t('field.fte'), value: f.fte },
                  ]}
                />
              )}

              {hire.isError && <FormError>{message(hire.error)}</FormError>}
              <div className="flex flex-wrap gap-2">
                {step > 0 && (
                  <Button variant="outline" onClick={() => setStep(step - 1)}>
                    {t('form.back')}
                  </Button>
                )}
                {step < STEPS.length - 1 ? (
                  <Button onClick={next}>{t('form.next')}</Button>
                ) : (
                  <Button disabled={hire.isPending} onClick={submit}>
                    {t('hire.submit')}
                  </Button>
                )}
              </div>
            </Card>
          )
        }}
      </QueryBoundary>
    </>
  )
}
