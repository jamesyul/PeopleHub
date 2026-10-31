import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useTeamTimesheets, useTimeToday } from '@/api/queries'
import { BatchApproveDialog } from '@/components/BatchApproveDialog'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { PeriodNav } from '@/components/PeriodNav'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { toIsoDate } from '@/lib/dates'
import { addDays, formatDateRange, formatMinutes, mondayOf } from '@/lib/time'

export function TeamTimePage() {
  const { t } = useTranslation('time')
  const [params, setParams] = useSearchParams()
  const today = useTimeToday()
  const todayDate = today.data?.workDate ?? toIsoDate()
  const week = mondayOf(params.get('week') ?? todayDate)
  const query = useTeamTimesheets(week)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [dialogOpen, setDialogOpen] = useState(false)
  const go = (monday: string) => {
    setSelected(new Set())
    setParams({ week: monday }, { replace: true })
  }
  const toggle = (taskId: number) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(taskId)) next.delete(taskId)
      else next.add(taskId)
      return next
    })

  return (
    <>
      <PageHeader title={t('team.title')} description={t('team.description')} />
      <div className="mb-4">
        <PeriodNav
          ariaLabel={t('week.navLabel')}
          label={formatDateRange(week, addDays(week, 6))}
          onPrev={() => go(addDays(week, -7))}
          onNext={() => go(addDays(week, 7))}
          onToday={() => go(mondayOf(todayDate))}
          todayLabel={t('week.thisWeek')}
        />
      </div>
      <QueryBoundary
        query={query}
        isEmpty={(rows) => rows.length === 0}
        emptyTitle={t('team.empty')}
        emptyText={t('team.emptyText')}
        rows={5}
      >
        {(rows) => {
          const approvable = rows.filter((r) => r.taskId !== null)
          const chosen = approvable.filter((r) => selected.has(r.taskId!))
          return (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3 rounded-lg bg-sunken p-3">
                <Checkbox
                  id="team-select-all"
                  disabled={approvable.length === 0}
                  checked={chosen.length > 0 && chosen.length === approvable.length}
                  onChange={() =>
                    setSelected(
                      chosen.length === approvable.length
                        ? new Set()
                        : new Set(approvable.map((r) => r.taskId!)),
                    )
                  }
                />
                <label htmlFor="team-select-all" className="text-sm font-medium">
                  {chosen.length > 0
                    ? t('team.selected', { count: chosen.length })
                    : t('team.selectAll', { count: approvable.length })}
                </label>
                <Button
                  size="sm"
                  className="min-h-11 sm:ml-auto sm:min-h-8"
                  disabled={chosen.length === 0}
                  onClick={() => setDialogOpen(true)}
                >
                  {t('team.approve')}
                </Button>
              </div>
              <DataTable
                caption={t('team.title')}
                rows={rows}
                rowKey={(r) => r.employeeId}
                columns={[
                  {
                    header: t('team.select'),
                    cell: (r) =>
                      r.taskId !== null ? (
                        <Checkbox
                          checked={selected.has(r.taskId)}
                          onChange={() => toggle(r.taskId!)}
                          aria-label={t('team.selectOne', { name: r.name })}
                        />
                      ) : (
                        <span className="text-muted" aria-label={t('team.nothingToApprove')}>
                          -
                        </span>
                      ),
                  },
                  {
                    header: t('team.person'),
                    cell: (r) => (
                      <PersonChip id={r.employeeId} name={r.name} subtitle={r.jobTitle} />
                    ),
                  },
                  {
                    header: t('team.status'),
                    cell: (r) => (
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={r.status} />
                        {r.taskId !== null && (
                          <Badge variant="accent">{t('team.awaitingYou')}</Badge>
                        )}
                      </span>
                    ),
                  },
                  {
                    header: t('team.total'),
                    cell: (r) => (
                      <span className="tabular-nums">{formatMinutes(r.totalMinutes)}</span>
                    ),
                  },
                ]}
              />
              <BatchApproveDialog
                key={dialogOpen ? 'open' : 'closed'}
                open={dialogOpen}
                items={chosen.map((r) => ({ taskId: r.taskId!, label: r.name }))}
                onClose={(done) => {
                  setDialogOpen(false)
                  if (done) setSelected(new Set())
                }}
              />
            </div>
          )
        }}
      </QueryBoundary>
    </>
  )
}
