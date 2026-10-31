import { useState, type FormEvent } from 'react'
import { CalendarDays, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLocalized } from '@/lib/localized'
import { useCalendarMutations, useCalendars, useLookups } from '@/api/queries'
import type { Holiday, HolidayCalendar } from '@/api/types'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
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
import { formatDate } from '@/lib/format'
import { useCan } from '@/lib/permissions'
import { useApiError } from '@/lib/useApiError'

function CreateDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('admin')
  const { message } = useApiError()
  const { create } = useCalendarMutations()
  const [v, setV] = useState({ code: '', name: '', country: 'ES' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!v.code.trim()) errs.code = t('form.required')
    if (!v.name.trim()) errs.name = t('form.required')
    if (!v.country.trim()) errs.country = t('form.required')
    setErrors(errs)
    if (Object.keys(errs).length) return
    create.mutate(
      { code: v.code.trim(), name: v.name.trim(), country: v.country.trim().toUpperCase() },
      {
        onSuccess: () => {
          toast.success(t('calendars.created'))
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
            <DialogTitle>{t('calendars.new')}</DialogTitle>
            <DialogDescription>{t('calendars.newHint')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('types.code')} error={errors.code}>
            <Input
              value={v.code}
              onChange={(e) => setV({ ...v, code: e.target.value })}
              maxLength={30}
            />
          </FormField>
          <FormField label={t('calendars.name')} error={errors.name}>
            <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          </FormField>
          <FormField
            label={t('calendars.country')}
            hint={t('calendars.countryHint')}
            error={errors.country}
          >
            <Input
              value={v.country}
              onChange={(e) => setV({ ...v, country: e.target.value })}
              maxLength={2}
            />
          </FormField>
          {create.isError && <FormError>{message(create.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {t('calendars.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function HolidaysDialog({ calendar, onClose }: { calendar: HolidayCalendar; onClose: () => void }) {
  const { t } = useTranslation('admin')
  const { message } = useApiError()
  const { saveHolidays } = useCalendarMutations()
  const [rows, setRows] = useState<Holiday[]>(() =>
    [...calendar.holidays].sort((a, b) => a.date.localeCompare(b.date)),
  )
  const [error, setError] = useState<string | null>(null)
  const patch = (i: number, p: Partial<Holiday>) =>
    setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)))

  function save() {
    if (rows.some((r) => !r.date || !r.nameEn.trim() || !r.nameEs.trim())) {
      setError(t('calendars.incomplete'))
      return
    }
    setError(null)
    saveHolidays.mutate(
      { id: calendar.id, holidays: rows },
      {
        onSuccess: () => {
          toast.success(t('calendars.saved'))
          onClose()
        },
      },
    )
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('calendars.holidaysTitle', { name: calendar.name })}</DialogTitle>
          <DialogDescription>{t('calendars.holidaysHint')}</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-3">
          {rows.map((r, i) => (
            <li
              key={i}
              className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-[9rem_1fr_1fr_auto_auto] sm:items-end"
            >
              <FormField label={t('calendars.date')}>
                <Input
                  type="date"
                  value={r.date}
                  onChange={(e) => patch(i, { date: e.target.value })}
                />
              </FormField>
              <FormField label={t('types.nameEn')}>
                <Input
                  value={r.nameEn}
                  onChange={(e) => patch(i, { nameEn: e.target.value })}
                  lang="en"
                />
              </FormField>
              <FormField label={t('types.nameEs')}>
                <Input
                  value={r.nameEs}
                  onChange={(e) => patch(i, { nameEs: e.target.value })}
                  lang="es"
                />
              </FormField>
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <Checkbox
                  checked={r.isHalfDay ?? false}
                  onChange={(e) => patch(i, { isHalfDay: e.target.checked })}
                />
                {t('calendars.halfDay')}
              </label>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('calendars.removeHoliday', { name: r.nameEn || r.date })}
                onClick={() => setRows((x) => x.filter((_, j) => j !== i))}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
        <Button
          variant="outline"
          className="self-start"
          onClick={() =>
            setRows((r) => [...r, { date: '', nameEn: '', nameEs: '', isHalfDay: false }])
          }
        >
          <Plus aria-hidden="true" />
          {t('calendars.addHoliday')}
        </Button>
        {error && <FormError>{error}</FormError>}
        {saveHolidays.isError && <FormError>{message(saveHolidays.error)}</FormError>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('form.cancel')}
          </Button>
          <Button disabled={saveHolidays.isPending} onClick={save}>
            {t('form.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Locations({ calendars }: { calendars: HolidayCalendar[] }) {
  const { t } = useTranslation('admin')
  const { notify } = useApiError()
  const lookups = useLookups()
  const { assignLocation } = useCalendarMutations()
  const canEdit = useCan()('config.manage')
  return (
    <Card>
      <CardTitle>{t('calendars.locations')}</CardTitle>
      <QueryBoundary query={lookups} rows={2}>
        {(l) => (
          <ul className="grid gap-3 sm:grid-cols-2">
            {l.locations.map((loc) => {
              const current = calendars.find((c) => c.locations.includes(loc.name))
              return (
                <li key={loc.id}>
                  <FormField label={loc.name}>
                    <Select
                      value={current?.id ?? ''}
                      disabled={!canEdit}
                      onChange={(e) =>
                        assignLocation.mutate(
                          { locationId: loc.id, calendarId: Number(e.target.value) },
                          {
                            onSuccess: () => toast.success(t('calendars.assigned')),
                            onError: notify,
                          },
                        )
                      }
                    >
                      {!current && <option value="">{t('calendars.none')}</option>}
                      {calendars.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                </li>
              )
            })}
          </ul>
        )}
      </QueryBoundary>
    </Card>
  )
}

export function CalendarsPage() {
  const { t } = useTranslation('admin')
  const loc = useLocalized()
  const canEdit = useCan()('config.manage')
  const query = useCalendars()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<HolidayCalendar | null>(null)
  return (
    <>
      <PageHeader
        title={t('calendars.title')}
        description={canEdit ? t('calendars.description') : t('absenceTypes.readOnly')}
        actions={
          canEdit && (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" />
              {t('calendars.new')}
            </Button>
          )
        }
      />
      <QueryBoundary
        query={query}
        isEmpty={(r) => r.length === 0}
        emptyTitle={t('calendars.empty')}
      >
        {(calendars) => (
          <div className="flex flex-col gap-6">
            <ul className="grid gap-4 md:grid-cols-2">
              {calendars.map((c) => (
                <li key={c.id}>
                  <Card className="h-full">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <CardTitle className="flex items-center gap-2">
                          <CalendarDays className="size-4" aria-hidden="true" />
                          {c.name}
                        </CardTitle>
                        <p className="text-sm text-muted">
                          <code>{c.code}</code> - {c.country}
                        </p>
                      </div>
                      <Badge variant="brand">
                        {t('calendars.count', { count: c.holidays.length })}
                      </Badge>
                    </div>
                    {c.locations.length > 0 && (
                      <p className="text-sm">
                        <span className="font-semibold">{t('calendars.locations')}:</span>{' '}
                        {c.locations.join(', ')}
                      </p>
                    )}
                    <ul className="max-h-40 overflow-y-auto text-sm">
                      {[...c.holidays]
                        .sort((a, b) => a.date.localeCompare(b.date))
                        .map((h) => (
                          <li
                            key={h.date}
                            className="flex justify-between gap-3 border-t border-line py-1 first:border-t-0"
                          >
                            <span>{loc(h.nameEn, h.nameEs)}</span>
                            <span className="shrink-0 text-muted">
                              {formatDate(parseIsoDate(h.date))}
                              {h.isHalfDay ? ` (${t('calendars.halfDay')})` : ''}
                            </span>
                          </li>
                        ))}
                    </ul>
                    {canEdit && (
                      <Button
                        variant="outline"
                        className="self-start"
                        onClick={() => setEditing(c)}
                      >
                        {t('calendars.editHolidays')}
                      </Button>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
            <Locations calendars={calendars} />
          </div>
        )}
      </QueryBoundary>
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
      {editing && <HolidaysDialog calendar={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
