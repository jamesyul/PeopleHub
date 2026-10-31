import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useMyReview, usePerformanceMutations } from '@/api/queries'
import type { Review } from '@/api/types'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { useApiError } from '@/lib/useApiError'
import { RatingSelect, ReviewReadOnly, ReviewStatusBadge } from './parts'
import { weightsError, type GoalDraft } from './goals'

const MAX_GOALS = 8

function SelfForm({ review }: { review: Review }) {
  const { t } = useTranslation('performance')
  const { message } = useApiError()
  const { saveSelf } = usePerformanceMutations()
  const [comments, setComments] = useState(review.selfComments ?? '')
  const [goals, setGoals] = useState<GoalDraft[]>(
    review.goals.map((g) => ({
      id: g.id,
      title: g.title,
      description: g.description ?? '',
      weight: String(g.weightPct),
      rating: g.selfRating,
    })),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const total = goals.reduce((s, g) => s + (Number(g.weight) || 0), 0)

  const patch = (i: number, p: Partial<GoalDraft>) =>
    setGoals((prev) => prev.map((g, n) => (n === i ? { ...g, ...p } : g)))

  function send(submit: boolean) {
    const errs: Record<string, string> = {}
    goals.forEach((g, i) => {
      if (!g.title.trim()) errs[`title${i}`] = t('form.required')
      const w = Number(g.weight)
      if (!Number.isInteger(w) || w < 0 || w > 100) errs[`weight${i}`] = t('form.weightInvalid')
    })
    if (submit) {
      if (goals.length === 0) errs.goals = t('form.noGoals')
      else if (weightsError(goals) && !Object.keys(errs).length)
        errs.total = t('form.weights100', { total })
      if (!comments.trim()) errs.comments = t('form.required')
    }
    setErrors(errs)
    if (Object.keys(errs).length) return
    saveSelf.mutate(
      {
        id: review.id,
        body: {
          comments: comments.trim() || null,
          goals: goals.map((g) => ({
            id: g.id ?? null,
            title: g.title.trim(),
            description: g.description.trim() || null,
            weightPct: Number(g.weight),
            rating: g.rating,
          })),
          submit,
        },
      },
      { onSuccess: () => toast.success(t(submit ? 'form.submitted' : 'form.saved')) },
    )
  }

  return (
    <form onSubmit={(e) => e.preventDefault()} noValidate className="flex flex-col gap-5">
      <section aria-labelledby="my-goals" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="my-goals" className="text-lg font-semibold">
            {t('review.goals')}
          </h2>
          <p
            className={cn(
              'text-sm font-semibold tabular-nums',
              total === 100 ? 'text-success' : 'text-danger',
            )}
            role="status"
          >
            {t('form.weightTotal', { total })} {total === 100 ? t('form.ok') : t('form.mustBe100')}
          </p>
        </div>
        {errors.goals && <FormError>{errors.goals}</FormError>}
        {errors.total && <FormError>{errors.total}</FormError>}
        <ul className="flex flex-col gap-3">
          {goals.map((g, i) => (
            <li key={g.id ?? `new-${i}`}>
              <Card className="gap-3 p-4">
                <CardHeader>
                  <CardTitle as="h3">{t('form.goalN', { n: i + 1 })}</CardTitle>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-h-11 sm:min-h-8"
                    onClick={() => setGoals(goals.filter((_, n) => n !== i))}
                  >
                    <Trash2 aria-hidden="true" />
                    {t('form.removeGoal')}
                    <span className="sr-only"> {i + 1}</span>
                  </Button>
                </CardHeader>
                <FormField label={t('form.goalTitle')} error={errors[`title${i}`]}>
                  <Input
                    value={g.title}
                    maxLength={150}
                    onChange={(e) => patch(i, { title: e.target.value })}
                  />
                </FormField>
                <FormField label={t('form.goalDescription')}>
                  <Textarea
                    value={g.description}
                    maxLength={500}
                    onChange={(e) => patch(i, { description: e.target.value })}
                  />
                </FormField>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label={t('form.weight')} error={errors[`weight${i}`]}>
                    <Input
                      inputMode="numeric"
                      value={g.weight}
                      onChange={(e) => patch(i, { weight: e.target.value })}
                    />
                  </FormField>
                  <FormField label={t('review.selfRating')}>
                    <RatingSelect value={g.rating} onChange={(v) => patch(i, { rating: v })} />
                  </FormField>
                </div>
              </Card>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          disabled={goals.length >= MAX_GOALS}
          onClick={() =>
            setGoals([
              ...goals,
              { id: null, title: '', description: '', weight: '0', rating: null },
            ])
          }
        >
          <Plus aria-hidden="true" />
          {t('form.addGoal')}
        </Button>
      </section>

      <FormField
        label={t('review.selfComments')}
        error={errors.comments}
        hint={t('form.commentsHint')}
      >
        <Textarea value={comments} maxLength={2000} onChange={(e) => setComments(e.target.value)} />
      </FormField>

      {saveSelf.isError && <FormError>{message(saveSelf.error)}</FormError>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={saveSelf.isPending}
          onClick={() => send(false)}
        >
          {t('form.saveDraft')}
        </Button>
        <Button
          type="button"
          className="min-h-11"
          disabled={saveSelf.isPending}
          onClick={() => send(true)}
        >
          {t('form.submit')}
        </Button>
      </div>
    </form>
  )
}

export function PerformancePage() {
  const { t } = useTranslation('performance')
  const query = useMyReview()
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <QueryBoundary
        query={query}
        isEmpty={(d) => d === null}
        emptyTitle={t('none')}
        emptyText={t('noneText')}
        rows={4}
      >
        {(review) =>
          review && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold">{review.cycleName}</h2>
                <ReviewStatusBadge status={review.status} />
              </div>
              <p className="text-sm text-muted">{t(`hint.${review.status}`)}</p>
              {review.canEditSelf ? (
                <SelfForm key={review.id + review.status} review={review} />
              ) : (
                <ReviewReadOnly review={review} />
              )}
            </div>
          )
        }
      </QueryBoundary>
    </>
  )
}
