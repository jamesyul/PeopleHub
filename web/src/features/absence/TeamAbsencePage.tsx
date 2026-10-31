import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useOrgs, useTasks, useTeamCalendar } from '@/api/queries'
import type { TaskItem, TeamCalendarItem, TeamCalendarRow } from '@/api/types'
import { BatchApproveDialog } from '@/components/BatchApproveDialog'
import { DataTable } from '@/components/DataTable'
import { FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { PeriodNav } from '@/components/PeriodNav'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ProcessDrawer } from '@/features/inbox/ProcessDrawer'
import { eachDay, isWeekend } from '@/lib/absence'
import { tokenStyle } from '@/lib/colorToken'
import { parseIsoDate, toIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useCan } from '@/lib/permissions'
import { addDays, formatMonth, monthRange } from '@/lib/time'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------ pending list */

function PendingRow({
  task,
  selected,
  onToggle,
  onOpen,
}: {
  task: TaskItem
  selected: boolean
  onToggle: () => void
  onOpen: () => void
}) {
  const { t } = useTranslation('absence')
  return (
    <li className="flex items-stretch gap-3 rounded-lg border border-line bg-surface p-3 shadow-sm">
      <div className="flex items-center">
        <Checkbox
          checked={selected}
          onChange={onToggle}
          aria-label={t('team.selectOne', { name: task.subjectName })}
        />
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-md text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{task.subjectName}</span>
          <span className="block text-sm text-muted">
            {t('team.startsOn', { date: formatDate(parseIsoDate(task.effectiveDate)) })} -{' '}
            {t('team.openToSee')}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </button>
    </li>
  )
}

function PendingRequests() {
  const { t } = useTranslation('absence')
  const query = useTasks(false)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [open, setOpen] = useState<number | null>(null)
  const [dialog, setDialog] = useState(false)

  return (
    <section aria-labelledby="pending-title" className="flex min-w-0 flex-col gap-3">
      <h2 id="pending-title" className="text-lg font-semibold">
        {t('team.pending')}
      </h2>
      <QueryBoundary
        query={query}
        isEmpty={(d) => !d.some((x) => x.definitionKey === 'absence.time_off')}
        emptyTitle={t('team.noPending')}
        emptyText={t('team.noPendingText')}
        rows={2}
      >
        {(all) => {
          const tasks = all.filter((x) => x.definitionKey === 'absence.time_off')
          const chosen = tasks.filter((x) => selected.has(x.id))
          const toggle = (id: number) =>
            setSelected((prev) => {
              const next = new Set(prev)
              if (next.has(id)) next.delete(id)
              else next.add(id)
              return next
            })
          return (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3 rounded-lg bg-sunken p-3">
                <Checkbox
                  id="pending-select-all"
                  checked={chosen.length === tasks.length}
                  onChange={() =>
                    setSelected(
                      chosen.length === tasks.length ? new Set() : new Set(tasks.map((x) => x.id)),
                    )
                  }
                />
                <label htmlFor="pending-select-all" className="text-sm font-medium">
                  {chosen.length > 0
                    ? t('team.selected', { count: chosen.length })
                    : t('team.selectAll')}
                </label>
                <Button
                  size="sm"
                  className="min-h-11 sm:ml-auto sm:min-h-8"
                  disabled={chosen.length === 0}
                  onClick={() => setDialog(true)}
                >
                  {t('team.approveSelected')}
                </Button>
              </div>
              <ul className="flex flex-col gap-2">
                {tasks.map((task) => (
                  <PendingRow
                    key={task.id}
                    task={task}
                    selected={selected.has(task.id)}
                    onToggle={() => toggle(task.id)}
                    onOpen={() => setOpen(task.id)}
                  />
                ))}
              </ul>
              <BatchApproveDialog
                key={dialog ? 'open' : 'closed'}
                open={dialog}
                items={chosen.map((x) => ({ taskId: x.id, label: x.subjectName }))}
                onClose={(done) => {
                  setDialog(false)
                  if (done) setSelected(new Set())
                }}
              />
            </div>
          )
        }}
      </QueryBoundary>
      <ProcessDrawer taskId={open} onClose={() => setOpen(null)} />
    </section>
  )
}

/* ---------------------------------------------------------------- calendar */

function useItemLabel() {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  /** Type name; leaves show the generic label when the API hides the type (health data). */
  return (i: TeamCalendarItem) =>
    i.nameEn || i.nameEs
      ? loc(i.nameEn, i.nameEs)
      : i.kind === 'Leave'
        ? t('calendar.leave')
        : t('calendar.out')
}

export function CalendarGrid({
  rows,
  from,
  to,
  today,
}: {
  rows: readonly TeamCalendarRow[]
  from: string
  to: string
  today: string
}) {
  const { t, i18n } = useTranslation('absence')
  const labelOf = useItemLabel()
  const days = eachDay(from, to)
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow', timeZone: 'UTC' })
  const long = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'full', timeZone: 'UTC' })
  const inRows = rows.filter((r) => r.items.length > 0)
  const legend = new Map<string, TeamCalendarItem>()
  for (const r of rows) for (const i of r.items) legend.set(i.typeCode ?? i.kind, i)

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-3">
      <div className="relative max-w-full overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full border-collapse text-xs">
          <caption className="sr-only">{t('calendar.caption')}</caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 min-w-36 bg-surface px-3 py-2 text-left text-sm font-semibold"
              >
                {t('calendar.person')}
              </th>
              {days.map((d) => (
                <th
                  key={d}
                  scope="col"
                  className={cn(
                    'min-w-8 px-0 py-1 text-center font-normal',
                    isWeekend(d) && 'bg-sunken',
                    d === today && 'font-bold text-brand',
                  )}
                  aria-label={long.format(new Date(`${d}T00:00:00Z`))}
                >
                  <span className="block text-muted">
                    {weekday.format(new Date(`${d}T00:00:00Z`))}
                  </span>
                  <span className="block tabular-nums">{Number(d.slice(8))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.employeeId} className="border-t border-line">
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-surface px-3 py-1.5 text-left text-sm font-semibold"
                >
                  {r.name}
                </th>
                {days.map((d) => {
                  const item = r.items.find((i) => i.startDate <= d && i.endDate >= d)
                  const half =
                    item &&
                    ((item.startHalf && d === item.startDate) ||
                      (item.endHalf && d === item.endDate))
                  const label = item ? labelOf(item) : ''
                  return (
                    <td
                      key={d}
                      className={cn(
                        'h-9 border-l border-line p-0.5 text-center',
                        isWeekend(d) && 'bg-sunken',
                      )}
                    >
                      {item && (
                        <span
                          className={cn(
                            'flex h-7 items-center justify-center rounded-sm font-bold',
                            tokenStyle(item.kind === 'Leave' ? 'muted' : item.colorToken).chip,
                            item.status === 'Pending' && 'border-2 border-dashed border-current',
                          )}
                        >
                          <span aria-hidden="true">
                            {half ? '½' : label.charAt(0).toUpperCase()}
                          </span>
                          <span className="sr-only">
                            {label}
                            {half ? `, ${t('calendar.halfDay')}` : ''}
                            {item.status === 'Pending' ? `, ${t('calendar.pendingMark')}` : ''}
                          </span>
                        </span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs" aria-label={t('calendar.legend')}>
        {[...legend.values()].map((i) => (
          <li key={i.typeCode ?? i.kind} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn(
                'inline-flex size-5 items-center justify-center rounded-sm font-bold',
                tokenStyle(i.kind === 'Leave' ? 'muted' : i.colorToken).chip,
              )}
            >
              {labelOf(i).charAt(0).toUpperCase()}
            </span>
            {labelOf(i)}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-flex size-5 items-center justify-center rounded-sm border-2 border-dashed border-current"
          />
          {t('calendar.pendingLegend')}
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="font-bold">
            {'½'}
          </span>
          {t('calendar.halfLegend')}
        </li>
      </ul>
      {inRows.length === 0 && <p className="text-sm text-muted">{t('calendar.nobody')}</p>}
    </div>
  )
}

function CalendarList({ rows }: { rows: readonly TeamCalendarRow[] }) {
  const { t } = useTranslation('absence')
  const labelOf = useItemLabel()
  const flat = rows.flatMap((r) => r.items.map((i) => ({ person: r, item: i })))
  const d = (s: string) => formatDate(parseIsoDate(s))
  if (flat.length === 0) return <p className="text-sm text-muted">{t('calendar.nobody')}</p>
  return (
    <DataTable
      caption={t('calendar.listCaption')}
      rows={flat}
      rowKey={(x) => `${x.person.employeeId}-${x.item.kind}-${x.item.startDate}`}
      columns={[
        {
          header: t('calendar.person'),
          cell: (x) => (
            <PersonChip
              id={x.person.employeeId}
              name={x.person.name}
              subtitle={x.person.jobTitle}
            />
          ),
        },
        { header: t('calendar.type'), cell: (x) => labelOf(x.item) },
        {
          header: t('calendar.dates'),
          cell: (x) =>
            x.item.startDate === x.item.endDate
              ? d(x.item.startDate)
              : `${d(x.item.startDate)} - ${d(x.item.endDate)}`,
        },
        { header: t('calendar.status'), cell: (x) => <StatusBadge status={x.item.status} /> },
      ]}
    />
  )
}

function Calendar() {
  const { t } = useTranslation('absence')
  const can = useCan()
  const today = toIsoDate()
  const [first, setFirst] = useState(() => `${today.slice(0, 7)}-01`)
  const [orgId, setOrgId] = useState('')
  const year = Number(first.slice(0, 4))
  const month = Number(first.slice(5, 7))
  const { from, to } = monthRange(year, month)
  const orgs = useOrgs()
  const query = useTeamCalendar(from, to, orgId ? Number(orgId) : undefined)
  const shift = (delta: -1 | 1) =>
    setFirst(delta < 0 ? `${addDays(first, -1).slice(0, 7)}-01` : addDays(to, 1))

  return (
    <section aria-labelledby="who-off" className="flex min-w-0 flex-col gap-3">
      <h2 id="who-off" className="text-lg font-semibold">
        {t('calendar.title')}
      </h2>
      <div className="flex flex-wrap items-end gap-4">
        <PeriodNav
          ariaLabel={t('calendar.nav')}
          label={formatMonth(year, month)}
          onPrev={() => shift(-1)}
          onNext={() => shift(1)}
          onToday={() => setFirst(`${today.slice(0, 7)}-01`)}
          todayLabel={t('calendar.thisMonth')}
        />
        {can('absence.view_team', 'Org') && (
          <div className="w-full max-w-xs">
            <FormField label={t('calendar.org')}>
              <Select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
                <option value="">{t('calendar.allOrgs')}</option>
                {orgs.data?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        )}
      </div>
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('calendar.empty')}
        emptyText={t('calendar.emptyText')}
        rows={4}
      >
        {(rows) => (
          <Tabs defaultValue="grid" className="min-w-0">
            <TabsList aria-label={t('calendar.views')}>
              <TabsTrigger value="grid">{t('calendar.viewGrid')}</TabsTrigger>
              <TabsTrigger value="list">{t('calendar.viewList')}</TabsTrigger>
            </TabsList>
            <TabsContent value="grid" className="min-w-0">
              <CalendarGrid rows={rows} from={from} to={to} today={today} />
            </TabsContent>
            <TabsContent value="list" className="min-w-0">
              <CalendarList rows={rows} />
            </TabsContent>
          </Tabs>
        )}
      </QueryBoundary>
    </section>
  )
}

export function TeamAbsencePage() {
  const { t } = useTranslation('absence')
  return (
    <>
      <PageHeader title={t('team.title')} description={t('team.description')} />
      <div className="flex min-w-0 flex-col gap-10">
        <PendingRequests />
        <Calendar />
      </div>
    </>
  )
}
