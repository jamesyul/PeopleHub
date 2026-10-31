import { useState } from 'react'
import { Eye, PenLine, Share2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useCycles, usePerformanceMutations, useTeamReviews } from '@/api/queries'
import type { Review } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { useApiError } from '@/lib/useApiError'
import { RatingSelect, ratingText, ReviewReadOnly, ReviewStatusBadge } from './parts'

function ManagerDialog({ review, onClose }: { review: Review; onClose: () => void }) {
  const { t } = useTranslation('performance')
  const { message } = useApiError()
  const { saveManager } = usePerformanceMutations()
  const [comments, setComments] = useState(review.managerComments ?? '')
  const [overall, setOverall] = useState<number | null>(review.overallRating)
  const [ratings, setRatings] = useState<Record<number, number | null>>(
    Object.fromEntries(review.goals.map((g) => [g.id, g.managerRating])),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})

  function send(submit: boolean) {
    const errs: Record<string, string> = {}
    if (submit) {
      if (overall === null) errs.overall = t('form.ratingRequired')
      if (review.goals.some((g) => ratings[g.id] == null))
        errs.goals = t('form.goalRatingsRequired')
      if (!comments.trim()) errs.comments = t('form.required')
    }
    setErrors(errs)
    if (Object.keys(errs).length) return
    saveManager.mutate(
      {
        id: review.id,
        body: {
          comments: comments.trim() || null,
          overallRating: overall,
          goals: review.goals.map((g) => ({ id: g.id, rating: ratings[g.id] ?? null })),
          submit,
        },
      },
      {
        onSuccess: () => {
          toast.success(t(submit ? 'form.submitted' : 'form.saved'))
          onClose()
        },
      },
    )
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('manager.title', { name: review.employeeName })}</DialogTitle>
          <DialogDescription>{t('manager.hint')}</DialogDescription>
        </DialogHeader>
        <section
          aria-labelledby="mgr-self"
          className="flex flex-col gap-2 rounded-md bg-sunken p-3"
        >
          <h3 id="mgr-self" className="text-sm font-bold">
            {t('manager.selfSection')}
          </h3>
          <p className="text-sm whitespace-pre-line">
            {review.selfComments || t('review.noComments')}
          </p>
        </section>
        <form onSubmit={(e) => e.preventDefault()} noValidate className="grid gap-4">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-bold">{t('manager.goalRatings')}</legend>
            {errors.goals && <FormError>{errors.goals}</FormError>}
            {review.goals.map((g) => (
              <div key={g.id} className="rounded-md border border-line p-3 text-sm">
                <p className="font-semibold">
                  {g.title}{' '}
                  <span className="font-normal text-muted">
                    ({t('review.weight', { pct: g.weightPct })})
                  </span>
                </p>
                <p className="mb-2 text-muted">
                  {t('review.selfRating')}: {ratingText(t, g.selfRating)}
                </p>
                <FormField label={t('review.managerRating')}>
                  <RatingSelect
                    value={ratings[g.id] ?? null}
                    onChange={(v) => setRatings({ ...ratings, [g.id]: v })}
                  />
                </FormField>
              </div>
            ))}
          </fieldset>
          <FormField label={t('review.overall')} error={errors.overall}>
            <RatingSelect value={overall} onChange={setOverall} />
          </FormField>
          <FormField label={t('review.managerComments')} error={errors.comments}>
            <Textarea
              value={comments}
              maxLength={2000}
              onChange={(e) => setComments(e.target.value)}
            />
          </FormField>
          {saveManager.isError && <FormError>{message(saveManager.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saveManager.isPending}
              onClick={() => send(false)}
            >
              {t('form.saveDraft')}
            </Button>
            <Button type="button" disabled={saveManager.isPending} onClick={() => send(true)}>
              {t('form.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function TeamPerformancePage() {
  const { t } = useTranslation('performance')
  const { notify } = useApiError()
  const cycles = useCycles()
  const [cycleId, setCycleId] = useState<number | undefined>(undefined)
  const query = useTeamReviews(cycleId)
  const { share } = usePerformanceMutations()
  const [writing, setWriting] = useState<Review | null>(null)
  const [viewing, setViewing] = useState<Review | null>(null)

  return (
    <>
      <PageHeader title={t('team.title')} description={t('team.description')} />
      <div className="mb-4 max-w-xs">
        <FormField label={t('team.cycle')}>
          <Select
            value={cycleId ?? ''}
            onChange={(e) => setCycleId(e.target.value ? Number(e.target.value) : undefined)}
          >
            <option value="">{t('team.currentCycle')}</option>
            {cycles.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('team.empty')}
        emptyText={t('team.emptyText')}
        rows={5}
      >
        {(rows) => (
          <DataTable
            caption={t('team.title')}
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                header: t('team.person'),
                cell: (r) => <PersonChip id={r.employeeId} name={r.employeeName} />,
              },
              { header: t('team.status'), cell: (r) => <ReviewStatusBadge status={r.status} /> },
              { header: t('review.overall'), cell: (r) => ratingText(t, r.overallRating) },
              {
                header: t('team.actions'),
                cell: (r) => (
                  <span className="flex flex-wrap justify-end gap-2 sm:justify-start">
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11 sm:min-h-8"
                      onClick={() => setViewing(r)}
                    >
                      <Eye aria-hidden="true" />
                      {t('team.view')}
                      <span className="sr-only"> {r.employeeName}</span>
                    </Button>
                    {r.canEditManager && (
                      <Button
                        size="sm"
                        className="min-h-11 sm:min-h-8"
                        onClick={() => setWriting(r)}
                      >
                        <PenLine aria-hidden="true" />
                        {t('team.write')}
                        <span className="sr-only"> {r.employeeName}</span>
                      </Button>
                    )}
                    {r.canShare && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11 sm:min-h-8"
                        disabled={share.isPending}
                        onClick={() =>
                          share.mutate(r.id, {
                            onSuccess: () => toast.success(t('team.shared')),
                            onError: notify,
                          })
                        }
                      >
                        <Share2 aria-hidden="true" />
                        {t('team.share')}
                        <span className="sr-only"> {r.employeeName}</span>
                      </Button>
                    )}
                  </span>
                ),
              },
            ]}
          />
        )}
      </QueryBoundary>
      {writing && <ManagerDialog review={writing} onClose={() => setWriting(null)} />}
      <Dialog open={viewing !== null} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{viewing?.employeeName}</DialogTitle>
            <DialogDescription>{viewing?.cycleName}</DialogDescription>
          </DialogHeader>
          {viewing && <ReviewReadOnly review={viewing} />}
        </DialogContent>
      </Dialog>
    </>
  )
}
