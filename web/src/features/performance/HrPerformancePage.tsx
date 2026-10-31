import { useState, type FormEvent } from 'react'
import { Lock, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useCycles, usePerformanceMutations, useTeamReviews } from '@/api/queries'
import type { ReviewCycle, ReviewStatus } from '@/api/types'
import { StackedBar } from '@/components/charts/charts'
import { DataTable } from '@/components/DataTable'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/sonner'
import { parseIsoDate, toIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { addDays } from '@/lib/time'
import { useApiError } from '@/lib/useApiError'

const day = (s: string) => formatDate(parseIsoDate(s))
const ORDER: ReviewStatus[] = ['NotStarted', 'SelfSubmitted', 'ManagerSubmitted', 'Shared']
const TONES: Record<ReviewStatus, string> = {
  NotStarted: 'bg-line-strong',
  SelfSubmitted: 'bg-info',
  ManagerSubmitted: 'bg-accent',
  Shared: 'bg-success',
}

type Errors = Partial<Record<'name' | 'start' | 'self' | 'manager', string>>

function CycleDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('performance')
  const { message } = useApiError()
  const { openCycle } = usePerformanceMutations()
  const today = toIsoDate()
  const [name, setName] = useState('')
  const [start, setStart] = useState(today)
  const [self, setSelf] = useState(addDays(today, 30))
  const [manager, setManager] = useState(addDays(today, 60))
  const [errors, setErrors] = useState<Errors>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Errors = {}
    if (!name.trim()) errs.name = t('form.required')
    if (!start) errs.start = t('form.required')
    if (!self || self < start) errs.self = t('hr.selfDueInvalid')
    if (!manager || manager < self) errs.manager = t('hr.managerDueInvalid')
    setErrors(errs)
    if (Object.keys(errs).length) return
    openCycle.mutate(
      {
        name: name.trim(),
        year: Number(start.slice(0, 4)),
        startDate: start,
        selfDue: self,
        managerDue: manager,
      },
      {
        onSuccess: () => {
          toast.success(t('hr.opened'))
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
            <DialogTitle>{t('hr.newCycle')}</DialogTitle>
            <DialogDescription>{t('hr.newCycleHint')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('hr.name')} error={errors.name}>
            <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t('hr.start')} error={errors.start}>
            <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </FormField>
          <FormField label={t('hr.selfDue')} error={errors.self}>
            <Input type="date" value={self} onChange={(e) => setSelf(e.target.value)} />
          </FormField>
          <FormField label={t('hr.managerDue')} error={errors.manager}>
            <Input type="date" value={manager} onChange={(e) => setManager(e.target.value)} />
          </FormField>
          {openCycle.isError && <FormError>{message(openCycle.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={openCycle.isPending}>
              {t('hr.open')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Progress({ cycle }: { cycle: ReviewCycle }) {
  const { t } = useTranslation('performance')
  const query = useTeamReviews(cycle.id)
  return (
    <Card>
      <CardTitle>{t('hr.progress', { name: cycle.name })}</CardTitle>
      <QueryBoundary
        query={query}
        rows={2}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('hr.noReviews')}
      >
        {(rows) => (
          <StackedBar
            label={t('hr.progressLabel')}
            segments={ORDER.map((s) => ({
              key: s,
              label: t(`status.${s}`),
              value: rows.filter((r) => r.status === s).length,
              tone: TONES[s],
            }))}
          />
        )}
      </QueryBoundary>
    </Card>
  )
}

export function HrPerformancePage() {
  const { t } = useTranslation('performance')
  const { notify } = useApiError()
  const query = useCycles()
  const { closeCycle } = usePerformanceMutations()
  const [creating, setCreating] = useState(false)
  const [closing, setClosing] = useState<ReviewCycle | null>(null)

  return (
    <>
      <PageHeader
        title={t('hr.title')}
        description={t('hr.description')}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            {t('hr.newCycle')}
          </Button>
        }
      />
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('hr.empty')}
        emptyText={t('hr.emptyText')}
      >
        {(cycles) => (
          <div className="flex flex-col gap-6">
            <DataTable
              caption={t('hr.title')}
              rows={cycles}
              rowKey={(c) => c.id}
              columns={[
                {
                  header: t('hr.name'),
                  cell: (c) => <span className="font-semibold">{c.name}</span>,
                },
                { header: t('hr.start'), cell: (c) => day(c.startDate) },
                { header: t('hr.selfDue'), cell: (c) => day(c.selfDue) },
                { header: t('hr.managerDue'), cell: (c) => day(c.managerDue) },
                {
                  header: t('team.status'),
                  cell: (c) => (
                    <Badge variant={c.status === 'Open' ? 'success' : 'neutral'}>
                      {t(`cycle.${c.status}`)}
                    </Badge>
                  ),
                },
                {
                  header: t('team.actions'),
                  cell: (c) =>
                    c.status === 'Open' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11 sm:min-h-8"
                        onClick={() => setClosing(c)}
                      >
                        <Lock aria-hidden="true" />
                        {t('hr.close')}
                        <span className="sr-only"> {c.name}</span>
                      </Button>
                    ) : null,
                },
              ]}
            />
            {cycles
              .filter((c) => c.status !== 'Draft')
              .slice(0, 2)
              .map((c) => (
                <Progress key={c.id} cycle={c} />
              ))}
          </div>
        )}
      </QueryBoundary>
      {creating && <CycleDialog onClose={() => setCreating(false)} />}
      <Dialog open={closing !== null} onOpenChange={(o) => !o && setClosing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('hr.closeTitle')}</DialogTitle>
            <DialogDescription>
              {t('hr.closeText', { name: closing?.name ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosing(null)}>
              {t('form.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={closeCycle.isPending}
              onClick={() =>
                closing &&
                closeCycle.mutate(closing.id, {
                  onSuccess: () => {
                    toast.success(t('hr.closed'))
                    setClosing(null)
                  },
                  onError: (e) => {
                    notify(e)
                    setClosing(null)
                  },
                })
              }
            >
              {t('hr.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
