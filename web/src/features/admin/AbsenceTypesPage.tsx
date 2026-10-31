import { useState, type FormEvent } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAbsenceTypes, useLoaTypes, useTypeMutations } from '@/api/queries'
import type { AbsenceType, LoaType } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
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
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toast } from '@/components/ui/sonner'
import { useCan } from '@/lib/permissions'
import { useApiError } from '@/lib/useApiError'
import { formatNumber } from '@/lib/format'

const COLORS = ['brand', 'accent', 'success', 'warning', 'danger', 'info', 'muted'] as const

function Flag({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <Checkbox checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function TypeDialog<T extends AbsenceType | LoaType>({
  kind,
  initial,
  onClose,
}: {
  kind: 'absence' | 'loa'
  initial: T | null
  onClose: () => void
}) {
  const { t } = useTranslation('admin')
  const { message } = useApiError()
  const { saveAbsence, saveLoa } = useTypeMutations()
  const mutation = kind === 'absence' ? saveAbsence : saveLoa
  const [v, setV] = useState<Record<string, unknown>>({
    code: '',
    nameEn: '',
    nameEs: '',
    isActive: true,
    unit: 'Days',
    annualEntitlement: 0,
    allowNegative: false,
    requiresApproval: true,
    requiresAttachment: false,
    countsWorkingDaysOnly: true,
    colorToken: 'brand',
    ...(initial ?? {}),
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (k: string, val: unknown) => setV((p) => ({ ...p, [k]: val }))
  const str = (k: string) => String(v[k] ?? '')
  const bool = (k: string) => Boolean(v[k])

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    for (const k of ['code', 'nameEn', 'nameEs']) if (!str(k).trim()) errs[k] = t('form.required')
    setErrors(errs)
    if (Object.keys(errs).length) return
    const onSuccess = () => {
      toast.success(t('types.saved'))
      onClose()
    }
    if (kind === 'absence') {
      saveAbsence.mutate(
        {
          id: initial?.id,
          code: str('code').trim(),
          nameEn: str('nameEn').trim(),
          nameEs: str('nameEs').trim(),
          unit: v.unit as AbsenceType['unit'],
          annualEntitlement: Number(v.annualEntitlement) || 0,
          allowNegative: bool('allowNegative'),
          requiresApproval: bool('requiresApproval'),
          requiresAttachment: bool('requiresAttachment'),
          countsWorkingDaysOnly: bool('countsWorkingDaysOnly'),
          colorToken: str('colorToken'),
          isActive: bool('isActive'),
        },
        { onSuccess },
      )
    } else {
      saveLoa.mutate(
        {
          id: initial?.id,
          code: str('code').trim(),
          nameEn: str('nameEn').trim(),
          nameEs: str('nameEs').trim(),
          requiresAttachment: bool('requiresAttachment'),
          isActive: bool('isActive'),
        },
        { onSuccess },
      )
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{initial ? t('types.edit') : t('types.new')}</DialogTitle>
            <DialogDescription>{t('types.description')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('types.code')} error={errors.code}>
            <Input
              value={str('code')}
              onChange={(e) => set('code', e.target.value)}
              maxLength={30}
              disabled={!!initial}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('types.nameEn')} error={errors.nameEn}>
              <Input
                value={str('nameEn')}
                onChange={(e) => set('nameEn', e.target.value)}
                lang="en"
              />
            </FormField>
            <FormField label={t('types.nameEs')} error={errors.nameEs}>
              <Input
                value={str('nameEs')}
                onChange={(e) => set('nameEs', e.target.value)}
                lang="es"
              />
            </FormField>
          </div>
          {kind === 'absence' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('types.unit')}>
                <Select value={str('unit')} onChange={(e) => set('unit', e.target.value)}>
                  <option value="Days">{t('types.days')}</option>
                  <option value="Hours">{t('types.hours')}</option>
                </Select>
              </FormField>
              <FormField label={t('types.entitlement')}>
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={str('annualEntitlement')}
                  onChange={(e) => set('annualEntitlement', e.target.value)}
                />
              </FormField>
              <FormField label={t('types.color')}>
                <Select
                  value={str('colorToken')}
                  onChange={(e) => set('colorToken', e.target.value)}
                >
                  {COLORS.map((c) => (
                    <option key={c} value={c}>
                      {t(`types.colors.${c}`)}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
          )}
          <div className="grid gap-2">
            {kind === 'absence' && (
              <>
                <Flag
                  label={t('types.requiresApproval')}
                  checked={bool('requiresApproval')}
                  onChange={(x) => set('requiresApproval', x)}
                />
                <Flag
                  label={t('types.allowNegative')}
                  checked={bool('allowNegative')}
                  onChange={(x) => set('allowNegative', x)}
                />
                <Flag
                  label={t('types.workingDays')}
                  checked={bool('countsWorkingDaysOnly')}
                  onChange={(x) => set('countsWorkingDaysOnly', x)}
                />
              </>
            )}
            <Flag
              label={t('types.requiresAttachment')}
              checked={bool('requiresAttachment')}
              onChange={(x) => set('requiresAttachment', x)}
            />
            <Flag
              label={t('types.active')}
              checked={bool('isActive')}
              onChange={(x) => set('isActive', x)}
            />
          </div>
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

type Editing =
  { kind: 'absence'; item: AbsenceType | null } | { kind: 'loa'; item: LoaType | null } | null

export function AbsenceTypesPage() {
  const { t } = useTranslation('admin')
  const canEdit = useCan()('config.manage')
  const absence = useAbsenceTypes()
  const loa = useLoaTypes()
  const [tab, setTab] = useState('absence')
  const [editing, setEditing] = useState<Editing>(null)
  const active = (b: boolean) => (
    <Badge variant={b ? 'success' : 'neutral'}>{b ? t('types.active') : t('types.inactive')}</Badge>
  )
  const editButton = (kind: 'absence' | 'loa', item: AbsenceType | LoaType) =>
    canEdit ? (
      <Button
        size="sm"
        variant="ghost"
        aria-label={t('types.editNamed', { code: item.code })}
        onClick={() => setEditing({ kind, item } as Editing)}
      >
        <Pencil aria-hidden="true" />
      </Button>
    ) : null

  return (
    <>
      <PageHeader
        title={t('absenceTypes.title')}
        description={canEdit ? t('absenceTypes.description') : t('absenceTypes.readOnly')}
        actions={
          canEdit && (
            <Button
              onClick={() =>
                setEditing({ kind: tab === 'loa' ? 'loa' : 'absence', item: null } as Editing)
              }
            >
              <Plus aria-hidden="true" />
              {t('types.new')}
            </Button>
          )
        }
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label={t('absenceTypes.title')}>
          <TabsTrigger value="absence">{t('types.tabAbsence')}</TabsTrigger>
          <TabsTrigger value="loa">{t('types.tabLoa')}</TabsTrigger>
        </TabsList>
        <TabsContent value="absence">
          <QueryBoundary
            query={absence}
            isEmpty={(r) => r.length === 0}
            emptyTitle={t('types.empty')}
          >
            {(rows) => (
              <DataTable
                caption={t('types.tabAbsence')}
                rows={rows}
                rowKey={(r) => r.id ?? r.code}
                columns={[
                  { header: t('types.code'), cell: (r) => <code>{r.code}</code> },
                  { header: t('types.nameEn'), cell: (r) => r.nameEn },
                  { header: t('types.nameEs'), cell: (r) => r.nameEs },
                  {
                    header: t('types.entitlement'),
                    cell: (r) =>
                      `${formatNumber(r.annualEntitlement ?? 0)} ${r.unit === 'Hours' ? t('types.hours') : t('types.days')}`,
                  },
                  { header: t('types.state'), cell: (r) => active(r.isActive ?? true) },
                  { header: t('roles.actions'), cell: (r) => editButton('absence', r) },
                ]}
              />
            )}
          </QueryBoundary>
        </TabsContent>
        <TabsContent value="loa">
          <QueryBoundary query={loa} isEmpty={(r) => r.length === 0} emptyTitle={t('types.empty')}>
            {(rows) => (
              <DataTable
                caption={t('types.tabLoa')}
                rows={rows}
                rowKey={(r) => r.id ?? r.code}
                columns={[
                  { header: t('types.code'), cell: (r) => <code>{r.code}</code> },
                  { header: t('types.nameEn'), cell: (r) => r.nameEn },
                  { header: t('types.nameEs'), cell: (r) => r.nameEs },
                  {
                    header: t('types.requiresAttachment'),
                    cell: (r) => (r.requiresAttachment ? t('form.yes') : t('form.no')),
                  },
                  { header: t('types.state'), cell: (r) => active(r.isActive ?? true) },
                  { header: t('roles.actions'), cell: (r) => editButton('loa', r) },
                ]}
              />
            )}
          </QueryBoundary>
        </TabsContent>
      </Tabs>
      {editing && (
        <TypeDialog kind={editing.kind} initial={editing.item} onClose={() => setEditing(null)} />
      )}
    </>
  )
}
