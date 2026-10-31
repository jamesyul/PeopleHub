import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
  useAssignments,
  useDependentMutations,
  useDependents,
  useReports,
  useUpdateContact,
} from '@/api/queries'
import type { Dependent, DependentInput, EmployeeDetail } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { DefinitionList } from '@/components/DefinitionList'
import { FormError, FormField } from '@/components/FormField'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { useCan } from '@/lib/permissions'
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
import { parseIsoDate } from '@/lib/dates'
import { formatDate, formatNumber } from '@/lib/format'
import { useApiError } from '@/lib/useApiError'

const d = (s: string | null | undefined) => (s ? formatDate(parseIsoDate(s.slice(0, 10))) : '')

/* ------------------------------------------------------------------ Job */

export function JobTab({ detail }: { detail: EmployeeDetail }) {
  const { t } = useTranslation('people')
  const { card, job } = detail
  const reports = useReports(card.id)
  return (
    <div className="flex flex-col gap-6">
      <DefinitionList
        items={[
          { label: t('job.employeeNumber'), value: job?.employeeNumber },
          {
            label: t('job.position'),
            value: [card.jobTitle, job?.positionCode].filter(Boolean).join(' - '),
          },
          { label: t('job.org'), value: card.orgName },
          {
            label: t('job.manager'),
            value: card.managerId ? (
              <PersonChip size="sm" id={card.managerId} name={card.managerName ?? ''} />
            ) : (
              ''
            ),
          },
          { label: t('job.location'), value: card.locationName },
          { label: t('job.costCenter'), value: job?.costCenterName },
          {
            label: t('job.workerType'),
            value: job ? t(`workerType.${job.workerType}`, { defaultValue: job.workerType }) : '',
          },
          { label: t('job.fte'), value: job ? formatNumber(job.fte) : '' },
          { label: t('job.hireDate'), value: d(job?.hireDate) },
          { label: t('job.terminationDate'), value: d(job?.terminationDate) },
          { label: t('job.effectiveFrom'), value: d(job?.effectiveFrom) },
        ]}
      />
      <section aria-labelledby="reports-title">
        <h3 id="reports-title" className="mb-2 text-sm font-bold">
          {t('job.reports')}
        </h3>
        <QueryBoundary
          query={reports}
          rows={2}
          isEmpty={(r) => r.length === 0}
          emptyTitle={t('job.noReports')}
        >
          {(list) => (
            <ul className="grid gap-2 sm:grid-cols-2">
              {list.map((e) => (
                <li key={e.id}>
                  <PersonChip id={e.id} name={e.displayName} subtitle={e.jobTitle} />
                </li>
              ))}
            </ul>
          )}
        </QueryBoundary>
      </section>
    </div>
  )
}

/* ------------------------------------------------------------- Personal */

function ContactDialog({
  open,
  onClose,
  phone,
  preferredName: initialPreferred,
}: {
  open: boolean
  onClose: () => void
  phone: string
  preferredName: string
}) {
  const { t } = useTranslation('people')
  const { message } = useApiError()
  const update = useUpdateContact()
  const [preferredName, setPreferredName] = useState(initialPreferred)
  const [personalPhone, setPersonalPhone] = useState(phone)

  function submit(e: FormEvent) {
    e.preventDefault()
    update.mutate(
      { preferredName: preferredName.trim() || null, personalPhone: personalPhone.trim() || null },
      {
        onSuccess: () => {
          toast.success(t('contact.saved'))
          onClose()
        },
      },
    )
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t('contact.title')}</DialogTitle>
            <DialogDescription>{t('contact.description')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('contact.preferredName')} hint={t('contact.preferredHint')}>
            <Input
              value={preferredName}
              onChange={(e) => setPreferredName(e.target.value)}
              maxLength={100}
            />
          </FormField>
          <FormField label={t('contact.phone')}>
            <Input
              type="tel"
              value={personalPhone}
              onChange={(e) => setPersonalPhone(e.target.value)}
              maxLength={30}
            />
          </FormField>
          {update.isError && <FormError>{message(update.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={update.isPending}>
              {t('form.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function PersonalTab({ detail }: { detail: EmployeeDetail }) {
  const { t } = useTranslation('people')
  const [editing, setEditing] = useState(false)
  const p = detail.private
  return (
    <div className="flex flex-col gap-4">
      <DefinitionList
        items={[
          {
            label: t('personal.legalName'),
            value: p ? `${p.legalFirstName} ${p.legalLastName}` : '',
          },
          { label: t('personal.birthDate'), value: d(p?.birthDate) },
          { label: t('personal.phone'), value: p?.personalPhone },
          { label: t('personal.email'), value: detail.card.workEmail },
        ]}
      />
      {detail.can.editContact && (
        <>
          <Button variant="outline" className="self-start" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
            {t('contact.edit')}
          </Button>
          {editing && (
            <ContactDialog
              open
              onClose={() => setEditing(false)}
              phone={p?.personalPhone ?? ''}
              preferredName={p?.preferredName ?? ''}
            />
          )}
        </>
      )}
    </div>
  )
}

/* ----------------------------------------------------------- Dependents */

const RELATIONSHIPS = ['Spouse', 'Child', 'Other'] as const

function DependentDialog({ initial, onClose }: { initial: Dependent | null; onClose: () => void }) {
  const { t } = useTranslation('people')
  const { message } = useApiError()
  const { create, update } = useDependentMutations()
  const [form, setForm] = useState<DependentInput>({
    firstName: initial?.firstName ?? '',
    lastName: initial?.lastName ?? '',
    relationship: initial?.relationship ?? 'Child',
    birthDate: initial?.birthDate ?? '',
    isBeneficiary: initial?.isBeneficiary ?? false,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const mutation = initial ? update : create

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!form.firstName.trim()) errs.firstName = t('form.required')
    if (!form.lastName.trim()) errs.lastName = t('form.required')
    if (!form.birthDate) errs.birthDate = t('form.required')
    setErrors(errs)
    if (Object.keys(errs).length) return
    const body = { ...form, firstName: form.firstName.trim(), lastName: form.lastName.trim() }
    const onSuccess = () => {
      toast.success(t('dependents.saved'))
      onClose()
    }
    if (initial) update.mutate({ id: initial.id, body }, { onSuccess })
    else create.mutate(body, { onSuccess })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{initial ? t('dependents.edit') : t('dependents.add')}</DialogTitle>
            <DialogDescription>{t('dependents.description')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('dependents.firstName')} error={errors.firstName}>
              <Input
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              />
            </FormField>
            <FormField label={t('dependents.lastName')} error={errors.lastName}>
              <Input
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              />
            </FormField>
            <FormField label={t('dependents.relationship')}>
              <Select
                value={form.relationship}
                onChange={(e) =>
                  setForm({
                    ...form,
                    relationship: e.target.value as DependentInput['relationship'],
                  })
                }
              >
                {RELATIONSHIPS.map((r) => (
                  <option key={r} value={r}>
                    {t(`relationship.${r}`)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={t('dependents.birthDate')} error={errors.birthDate}>
              <Input
                type="date"
                value={form.birthDate}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
              />
            </FormField>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={form.isBeneficiary ?? false}
              onChange={(e) => setForm({ ...form, isBeneficiary: e.target.checked })}
            />
            {t('dependents.beneficiary')}
          </label>
          {mutation.isError && <FormError>{message(mutation.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {t('form.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DependentsTab({ employeeId, own }: { employeeId: number; own: boolean }) {
  const { t } = useTranslation('people')
  const { notify } = useApiError()
  const query = useDependents(employeeId, true)
  const { remove } = useDependentMutations()
  const [editing, setEditing] = useState<Dependent | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Dependent | null>(null)

  return (
    <div className="flex flex-col gap-4">
      {own && (
        <Button className="self-start" onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" />
          {t('dependents.add')}
        </Button>
      )}
      <QueryBoundary
        query={query}
        isEmpty={(r) => r.length === 0}
        emptyTitle={t('dependents.empty')}
      >
        {(rows) => (
          <DataTable
            caption={t('tab.dependents')}
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: t('dependents.name'), cell: (r) => `${r.firstName} ${r.lastName}` },
              {
                header: t('dependents.relationship'),
                cell: (r) => t(`relationship.${r.relationship}`),
              },
              { header: t('dependents.birthDate'), cell: (r) => d(r.birthDate) },
              {
                header: t('dependents.beneficiary'),
                cell: (r) =>
                  r.isBeneficiary ? <Badge variant="brand">{t('form.yes')}</Badge> : t('form.no'),
              },
              ...(own
                ? [
                    {
                      header: t('form.actions'),
                      cell: (r: Dependent) => (
                        <span className="flex gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditing(r)}
                            aria-label={t('dependents.editNamed', { name: r.firstName })}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDeleting(r)}
                            aria-label={t('dependents.deleteNamed', { name: r.firstName })}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </span>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </QueryBoundary>
      {editing && (
        <DependentDialog
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('dependents.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {t('dependents.deleteText', {
                name: deleting ? `${deleting.firstName} ${deleting.lastName}` : '',
              })}
            </DialogDescription>
          </DialogHeader>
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
                    toast.success(t('dependents.deleted'))
                    setDeleting(null)
                  },
                  onError: notify,
                })
              }
            >
              {t('form.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* -------------------------------------------------------------- History */

export function HistoryTab({ employeeId }: { employeeId: number }) {
  const { t } = useTranslation('people')
  const query = useAssignments(employeeId, true)
  return (
    <QueryBoundary query={query} isEmpty={(r) => r.length === 0} emptyTitle={t('history.empty')}>
      {(rows) => (
        <ol className="relative flex flex-col gap-4 border-l-2 border-line pl-5">
          {[...rows]
            .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
            .map((a) => (
              <li key={a.id} className="relative rounded-lg border border-line bg-surface p-4">
                <span
                  aria-hidden="true"
                  className={`absolute top-5 -left-[1.6rem] size-3 rounded-full border-2 border-bg ${a.isCurrent ? 'bg-brand' : a.isFuture ? 'bg-accent' : 'bg-line-strong'}`}
                />
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{a.jobTitle}</p>
                  {a.isCurrent && <Badge variant="success">{t('history.current')}</Badge>}
                  {a.isFuture && <Badge variant="accent">{t('history.future')}</Badge>}
                </div>
                <p className="mb-2 text-xs text-muted">
                  {d(a.effectiveFrom)} - {a.effectiveTo ? d(a.effectiveTo) : t('history.open')}
                  {a.reasonCode &&
                    ` - ${t(`reason.${a.reasonCode}`, { defaultValue: a.reasonCode })}`}
                </p>
                <DefinitionList
                  items={[
                    { label: t('job.org'), value: a.orgName },
                    { label: t('job.manager'), value: a.managerName },
                    { label: t('job.location'), value: a.locationName },
                    { label: t('job.costCenter'), value: a.costCenterName },
                    { label: t('job.fte'), value: formatNumber(a.fte) },
                  ]}
                />
              </li>
            ))}
        </ol>
      )}
    </QueryBoundary>
  )
}

export function ProfileActions({ detail }: { detail: EmployeeDetail }) {
  const { t } = useTranslation('people')
  const { can, card } = detail
  const allowed = useCan()
  const seeComp = allowed('comp.view')
  const seePay = allowed('pay.view')
  if (!can.changeJob && !can.terminate && !seeComp && !seePay) return null
  return (
    <div className="flex flex-wrap gap-2">
      {can.changeJob && (
        <Button asChild variant="outline">
          <Link to={`/hr/employees/${card.id}/change-job`}>{t('actions.changeJob')}</Link>
        </Button>
      )}
      {can.terminate && (
        <Button asChild variant="outline">
          <Link to={`/hr/employees/${card.id}/terminate`}>{t('actions.terminate')}</Link>
        </Button>
      )}
      {seeComp && (
        <Button asChild variant="outline">
          <Link to={`/hr/compensation/${card.id}`}>{t('actions.compensation')}</Link>
        </Button>
      )}
      {seePay && (
        <Button asChild variant="outline">
          <Link to={`/hr/payroll/${card.id}`}>{t('actions.payslips')}</Link>
        </Button>
      )}
    </div>
  )
}
