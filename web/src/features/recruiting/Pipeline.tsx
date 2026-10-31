import { useState, type DragEvent, type FormEvent } from 'react'
import { UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useApplications, useLookups, useRecruitingMutations } from '@/api/queries'
import type { ApplicationStage, JobApplication, Requisition } from '@/api/types'
import { FormError, FormField } from '@/components/FormField'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { parseIsoDate, toIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useCan } from '@/lib/permissions'
import { useApiError } from '@/lib/useApiError'
import { cn } from '@/lib/utils'

export const STAGES: ApplicationStage[] = [
  'Applied',
  'Screening',
  'Interview',
  'Offer',
  'Hired',
  'Rejected',
]
/** Stages a person can move a candidate to by hand; Hired only comes from the hire action. */
export const MOVABLE: ApplicationStage[] = [
  'Applied',
  'Screening',
  'Interview',
  'Offer',
  'Rejected',
]

const day = (s: string) => formatDate(parseIsoDate(s))

function HireDialog({ app, onClose }: { app: JobApplication; onClose: () => void }) {
  const { t } = useTranslation('recruiting')
  const { message } = useApiError()
  const lookups = useLookups()
  const { hire } = useRecruitingMutations()
  const [start, setStart] = useState('')
  const [birth, setBirth] = useState('')
  const [cost, setCost] = useState('')
  const [loc, setLoc] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!start) errs.start = t('form.required')
    if (!app.internal && !birth) errs.birth = t('hire.birthRequired')
    if (!cost) errs.cost = t('form.required')
    if (!loc) errs.loc = t('form.required')
    setErrors(errs)
    if (Object.keys(errs).length) return
    hire.mutate(
      {
        id: app.id,
        body: {
          startDate: start,
          birthDate: app.internal ? null : birth,
          costCenterId: Number(cost),
          locationId: Number(loc),
        },
      },
      {
        onSuccess: () => {
          toast.success(t('hire.started'))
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
            <DialogTitle>{t('hire.title', { name: app.candidateName })}</DialogTitle>
            <DialogDescription>
              {app.internal ? t('hire.internalHint') : t('hire.externalHint')}
            </DialogDescription>
          </DialogHeader>
          <FormField label={t('hire.start')} error={errors.start}>
            <Input
              type="date"
              value={start}
              min={toIsoDate()}
              onChange={(e) => setStart(e.target.value)}
            />
          </FormField>
          {!app.internal && (
            <FormField label={t('hire.birth')} error={errors.birth}>
              <Input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} />
            </FormField>
          )}
          <FormField label={t('hire.cost')} error={errors.cost}>
            <Select value={cost} onChange={(e) => setCost(e.target.value)}>
              <option value="">{t('form.choose')}</option>
              {lookups.data?.costCenters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('hire.location')} error={errors.loc}>
            <Select value={loc} onChange={(e) => setLoc(e.target.value)}>
              <option value="">{t('form.choose')}</option>
              {lookups.data?.locations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </FormField>
          {hire.isError && <FormError>{message(hire.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={hire.isPending}>
              {t('hire.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CandidateDrawer({
  app,
  requisition,
  onClose,
}: {
  app: JobApplication | null
  requisition: Requisition
  onClose: () => void
}) {
  const { t } = useTranslation('recruiting')
  const { message } = useApiError()
  const can = useCan()
  const { moveStage } = useRecruitingMutations()
  const [stage, setStage] = useState<ApplicationStage>(app?.stage ?? 'Applied')
  const [rating, setRating] = useState(app?.rating ? String(app.rating) : '')
  const [note, setNote] = useState('')
  const [hiring, setHiring] = useState(false)
  const closed = app?.stage === 'Hired' || app?.stage === 'Rejected'

  return (
    <Sheet open={app !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full max-w-md overflow-y-auto sm:max-w-md">
        <SheetHeader className="pr-10">
          <SheetTitle>{app?.candidateName}</SheetTitle>
          <SheetDescription>{requisition.positionTitle}</SheetDescription>
        </SheetHeader>
        {app && (
          <div className="flex flex-col gap-4">
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
              <dt className="font-semibold text-muted">{t('cand.email')}</dt>
              <dd className="break-all">{app.email}</dd>
              <dt className="font-semibold text-muted">{t('cand.source')}</dt>
              <dd>
                {t(`source.${app.source}`)}{' '}
                {app.internal && <Badge variant="brand">{t('cand.internal')}</Badge>}
              </dd>
              <dt className="font-semibold text-muted">{t('cand.applied')}</dt>
              <dd>{day(app.appliedOn)}</dd>
              <dt className="font-semibold text-muted">{t('cand.stage')}</dt>
              <dd>{t(`stage.${app.stage}`)}</dd>
              <dt className="font-semibold text-muted">{t('cand.rating')}</dt>
              <dd>{app.rating ?? '-'}</dd>
            </dl>
            {app.notes && (
              <p className="rounded-md bg-sunken p-3 text-sm whitespace-pre-line">{app.notes}</p>
            )}
            {!closed && (
              <form
                noValidate
                className="grid gap-3 border-t border-line pt-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  moveStage.mutate(
                    {
                      id: app.id,
                      stage,
                      rating: rating ? Number(rating) : null,
                      note: note.trim() || null,
                    },
                    {
                      onSuccess: () => {
                        toast.success(t('cand.moved'))
                        onClose()
                      },
                    },
                  )
                }}
              >
                <FormField label={t('cand.moveTo')}>
                  <Select
                    value={stage}
                    onChange={(e) => setStage(e.target.value as ApplicationStage)}
                  >
                    {MOVABLE.map((s) => (
                      <option key={s} value={s}>
                        {t(`stage.${s}`)}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={t('cand.ratingLabel')}>
                  <Select value={rating} onChange={(e) => setRating(e.target.value)}>
                    <option value="">{t('cand.noRating')}</option>
                    {[1, 2, 3, 4, 5].map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={t('cand.note')}>
                  <Textarea
                    value={note}
                    maxLength={500}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </FormField>
                {moveStage.isError && <FormError>{message(moveStage.error)}</FormError>}
                <Button
                  type="submit"
                  className="min-h-11 self-start"
                  disabled={moveStage.isPending}
                >
                  {t('cand.save')}
                </Button>
              </form>
            )}
            {app.stage === 'Offer' && can('recruiting.manage') && (
              <Button className="min-h-11 self-start" onClick={() => setHiring(true)}>
                {t('hire.button')}
              </Button>
            )}
            {hiring && (
              <HireDialog
                app={app}
                onClose={() => {
                  setHiring(false)
                  onClose()
                }}
              />
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

function AddCandidateDialog({
  requisition,
  onClose,
}: {
  requisition: Requisition
  onClose: () => void
}) {
  const { t } = useTranslation('recruiting')
  const { message } = useApiError()
  const { addCandidate } = useRecruitingMutations()
  const [f, setF] = useState({
    first: '',
    last: '',
    email: '',
    phone: '',
    source: 'Web' as 'Web' | 'Referral' | 'Agency',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }))

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!f.first.trim()) errs.first = t('form.required')
    if (!f.last.trim()) errs.last = t('form.required')
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) errs.email = t('cand.emailInvalid')
    setErrors(errs)
    if (Object.keys(errs).length) return
    addCandidate.mutate(
      {
        requisitionId: requisition.id,
        firstName: f.first.trim(),
        lastName: f.last.trim(),
        email: f.email.trim(),
        phone: f.phone.trim() || null,
        source: f.source,
      },
      {
        onSuccess: () => {
          toast.success(t('cand.added'))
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
            <DialogTitle>{t('cand.addTitle')}</DialogTitle>
            <DialogDescription>{requisition.positionTitle}</DialogDescription>
          </DialogHeader>
          <FormField label={t('cand.first')} error={errors.first}>
            <Input value={f.first} maxLength={80} onChange={(e) => set('first', e.target.value)} />
          </FormField>
          <FormField label={t('cand.last')} error={errors.last}>
            <Input value={f.last} maxLength={80} onChange={(e) => set('last', e.target.value)} />
          </FormField>
          <FormField label={t('cand.email')} error={errors.email}>
            <Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
          </FormField>
          <FormField label={t('cand.phone')}>
            <Input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
          </FormField>
          <FormField label={t('cand.source')}>
            <Select value={f.source} onChange={(e) => set('source', e.target.value)}>
              {(['Web', 'Referral', 'Agency'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`source.${s}`)}
                </option>
              ))}
            </Select>
          </FormField>
          {addCandidate.isError && <FormError>{message(addCandidate.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={addCandidate.isPending}>
              {t('cand.add')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Pick the target stage, then press Move: a change of the select alone never moves anyone (WCAG 3.2.2). */
export function MoveControl({
  app,
  onMove,
}: {
  app: JobApplication
  onMove: (app: JobApplication, stage: ApplicationStage) => void
}) {
  const { t } = useTranslation('recruiting')
  const [target, setTarget] = useState('')
  return (
    <div className="mt-1 flex gap-1">
      <Select
        aria-label={t('cand.moveCard', { name: app.candidateName })}
        className="h-11 min-w-0 flex-1 sm:h-8"
        value={target}
        onChange={(e) => setTarget(e.target.value)}
      >
        <option value="">{t('cand.moveTo')}...</option>
        {MOVABLE.filter((s) => s !== app.stage).map((s) => (
          <option key={s} value={s}>
            {t(`stage.${s}`)}
          </option>
        ))}
      </Select>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-11 sm:h-8"
        disabled={!target}
        onClick={() => {
          onMove(app, target as ApplicationStage)
          setTarget('')
        }}
      >
        {t('cand.moveGo')}
        <span className="sr-only"> {app.candidateName}</span>
      </Button>
    </div>
  )
}

/**
 * Kanban-style board, one column per stage. Dragging a card onto a column moves it; every card also has
 * a "Move to" select, which is the keyboard and touch way to do the same.
 */
export function Pipeline({ requisition }: { requisition: Requisition }) {
  const { t } = useTranslation('recruiting')
  const { notify } = useApiError()
  const can = useCan()
  const query = useApplications(requisition.id)
  const { moveStage } = useRecruitingMutations()
  const [open, setOpen] = useState<JobApplication | null>(null)
  const [adding, setAdding] = useState(false)
  const [over, setOver] = useState<ApplicationStage | null>(null)

  function move(app: JobApplication, stage: ApplicationStage) {
    if (stage === app.stage || !MOVABLE.includes(stage)) return
    moveStage.mutate(
      { id: app.id, stage },
      { onSuccess: () => toast.success(t('cand.moved')), onError: notify },
    )
  }

  function drop(e: DragEvent, rows: JobApplication[], stage: ApplicationStage) {
    e.preventDefault()
    setOver(null)
    const app = rows.find((r) => r.id === Number(e.dataTransfer.getData('text/plain')))
    if (app) move(app, stage)
  }

  return (
    <section aria-labelledby="pipeline-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="pipeline-title" className="text-lg font-semibold">
          {t('pipeline.title', { position: requisition.positionTitle })}
        </h2>
        {can('recruiting.manage') && requisition.status === 'Open' && (
          <Button variant="outline" className="min-h-11" onClick={() => setAdding(true)}>
            <UserPlus aria-hidden="true" />
            {t('cand.addTitle')}
          </Button>
        )}
      </div>
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('pipeline.empty')}
        emptyText={t('pipeline.emptyText')}
        rows={3}
      >
        {(rows) => (
          <ul className="flex gap-3 overflow-x-auto pb-2" role="list">
            {STAGES.map((stage) => {
              const inStage = rows.filter((r) => r.stage === stage)
              return (
                <li
                  key={stage}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setOver(stage)
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={(e) => drop(e, rows, stage)}
                  className={cn(
                    'flex w-64 shrink-0 flex-col gap-2 rounded-lg border bg-sunken p-2',
                    over === stage ? 'border-brand ring-2 ring-brand' : 'border-line',
                  )}
                >
                  <h3 className="flex items-center justify-between px-1 text-sm font-bold">
                    {t(`stage.${stage}`)}
                    <Badge>{inStage.length}</Badge>
                  </h3>
                  <ul className="flex flex-col gap-2" role="list">
                    {inStage.map((a) => (
                      <li
                        key={a.id}
                        draggable={MOVABLE.includes(a.stage)}
                        onDragStart={(e) => e.dataTransfer.setData('text/plain', String(a.id))}
                        className="rounded-md border border-line bg-surface p-2 text-sm shadow-sm"
                      >
                        <button
                          type="button"
                          onClick={() => setOpen(a)}
                          className="block min-h-11 w-full text-left font-semibold underline-offset-4 hover:underline"
                        >
                          {a.candidateName}
                          {a.internal && (
                            <Badge variant="brand" className="ml-2">
                              {t('cand.internal')}
                            </Badge>
                          )}
                        </button>
                        <p className="text-xs text-muted">
                          {t(`source.${a.source}`)} - {day(a.appliedOn)}
                          {a.rating ? ` - ${a.rating}/5` : ''}
                        </p>
                        {MOVABLE.includes(a.stage) && <MoveControl app={a} onMove={move} />}
                      </li>
                    ))}
                  </ul>
                </li>
              )
            })}
          </ul>
        )}
      </QueryBoundary>
      <CandidateDrawer
        key={open?.id ?? 'none'}
        app={open}
        requisition={requisition}
        onClose={() => setOpen(null)}
      />
      {adding && <AddCandidateDialog requisition={requisition} onClose={() => setAdding(false)} />}
    </section>
  )
}
