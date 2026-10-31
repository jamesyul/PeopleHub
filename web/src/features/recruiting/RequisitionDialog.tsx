import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLookups, useRecruitingMutations } from '@/api/queries'
import type { EmployeeCard, Requisition } from '@/api/types'
import { EmployeePicker } from '@/components/EmployeePicker'
import { FormError, FormField } from '@/components/FormField'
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
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { toIsoDate } from '@/lib/dates'
import { useCan } from '@/lib/permissions'
import { useApiError } from '@/lib/useApiError'

type Errors = Partial<Record<'position' | 'openings' | 'closing', string>>

/** Create or edit a draft requisition. Submitting it for approval is a separate step on the list. */
export function RequisitionDialog({
  requisition,
  onClose,
}: {
  requisition: Requisition | null
  onClose: () => void
}) {
  const { t } = useTranslation('recruiting')
  const { message } = useApiError()
  const can = useCan()
  const lookups = useLookups()
  const { saveRequisition } = useRecruitingMutations()
  const [positionId, setPositionId] = useState(requisition ? String(requisition.positionId) : '')
  const [openings, setOpenings] = useState(String(requisition?.openings ?? 1))
  const [internal, setInternal] = useState(requisition?.isInternalPosting ?? true)
  const [closing, setClosing] = useState(requisition?.closingDate ?? '')
  const [description, setDescription] = useState(requisition?.description ?? '')
  const [manager, setManager] = useState<EmployeeCard | null>(null)
  const [errors, setErrors] = useState<Errors>({})

  const positions = (lookups.data?.positions ?? []).filter(
    (p) => p.status === 'Open' || String(p.id) === positionId,
  )

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Errors = {}
    const n = Number(openings)
    if (!positionId) errs.position = t('form.required')
    if (!Number.isInteger(n) || n < 1 || n > 50) errs.openings = t('req.openingsInvalid')
    if (closing && closing < toIsoDate()) errs.closing = t('req.closingPast')
    setErrors(errs)
    if (Object.keys(errs).length) return
    saveRequisition.mutate(
      {
        id: requisition?.id,
        body: {
          positionId: Number(positionId),
          openings: n,
          isInternalPosting: internal,
          closingDate: closing || null,
          description: description.trim() || null,
          hiringManagerId: manager?.id ?? requisition?.hiringManagerId ?? null,
        },
      },
      {
        onSuccess: () => {
          toast.success(t('req.saved'))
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
            <DialogTitle>{requisition ? t('req.editTitle') : t('req.newTitle')}</DialogTitle>
            <DialogDescription>{t('req.hint')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('req.position')} error={errors.position} hint={t('req.openOnly')}>
            <Select
              value={positionId}
              disabled={!!requisition}
              onChange={(e) => setPositionId(e.target.value)}
            >
              <option value="">{t('form.choose')}</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.code})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('req.openings')} error={errors.openings}>
            <Input
              inputMode="numeric"
              value={openings}
              onChange={(e) => setOpenings(e.target.value)}
            />
          </FormField>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <Checkbox checked={internal} onChange={(e) => setInternal(e.target.checked)} />
            {t('req.internal')}
          </label>
          <FormField label={t('req.closing')} error={errors.closing}>
            <Input type="date" value={closing} onChange={(e) => setClosing(e.target.value)} />
          </FormField>
          <FormField label={t('req.descriptionLabel')}>
            <Textarea
              value={description}
              maxLength={2000}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>
          {can('recruiting.manage') && (
            <FormField
              label={t('req.manager')}
              hint={
                requisition
                  ? t('req.managerCurrent', { name: requisition.hiringManagerName })
                  : t('req.managerHint')
              }
            >
              <EmployeePicker value={manager} onChange={setManager} />
            </FormField>
          )}
          {saveRequisition.isError && <FormError>{message(saveRequisition.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={saveRequisition.isPending}>
              {t('req.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
