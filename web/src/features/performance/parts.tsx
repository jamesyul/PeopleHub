import { CheckCircle2, CircleDashed, Clock, Share2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Review, ReviewStatus } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Select } from '@/components/ui/select'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'

const STATUS: Record<
  ReviewStatus,
  { variant: 'neutral' | 'info' | 'accent' | 'success'; icon: typeof Clock }
> = {
  NotStarted: { variant: 'neutral', icon: CircleDashed },
  SelfSubmitted: { variant: 'info', icon: Clock },
  ManagerSubmitted: { variant: 'accent', icon: CheckCircle2 },
  Shared: { variant: 'success', icon: Share2 },
}

/** Status is always icon + text. */
export function ReviewStatusBadge({ status }: { status: ReviewStatus }) {
  const { t } = useTranslation('performance')
  const { variant, icon: Icon } = STATUS[status]
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {t(`status.${status}`)}
    </Badge>
  )
}

export const RATINGS = [1, 2, 3, 4, 5] as const

/** 1-5 rating with a text label per value; empty means "not rated". */
export function RatingSelect({
  id,
  value,
  onChange,
  label,
  invalid,
  describedBy,
}: {
  id?: string
  value: number | null
  onChange: (v: number | null) => void
  label?: string
  invalid?: boolean
  describedBy?: string
}) {
  const { t } = useTranslation('performance')
  return (
    <Select
      id={id}
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
    >
      <option value="">{t('rating.none')}</option>
      {RATINGS.map((r) => (
        <option key={r} value={r}>
          {r} - {t(`rating.${r}`)}
        </option>
      ))}
    </Select>
  )
}

export const ratingText = (t: (k: string) => string, v: number | null) =>
  v === null ? '-' : `${v} - ${t(`rating.${v}`)}`

/** Read-only view of a review: goals with both ratings and the comments that exist. */
export function ReviewReadOnly({ review }: { review: Review }) {
  const { t } = useTranslation('performance')
  const showManager = review.managerComments !== null || review.overallRating !== null
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className="font-semibold text-muted">{t('review.employee')}</dt>
        <dd>{review.employeeName}</dd>
        <dt className="font-semibold text-muted">{t('review.reviewer')}</dt>
        <dd>{review.reviewerName}</dd>
        <dt className="font-semibold text-muted">{t('review.dueDates')}</dt>
        <dd>
          {t('review.selfDue', { date: formatDate(parseIsoDate(review.selfDue)) })} -{' '}
          {t('review.managerDue', { date: formatDate(parseIsoDate(review.managerDue)) })}
        </dd>
        {review.sharedAt && (
          <>
            <dt className="font-semibold text-muted">{t('review.sharedOn')}</dt>
            <dd>{formatDate(review.sharedAt)}</dd>
          </>
        )}
      </dl>

      <section aria-labelledby={`goals-${review.id}`} className="flex flex-col gap-2">
        <h3 id={`goals-${review.id}`} className="text-sm font-bold">
          {t('review.goals')}
        </h3>
        {review.goals.length === 0 ? (
          <p className="text-sm text-muted">{t('review.noGoals')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {review.goals.map((g) => (
              <li key={g.id} className="rounded-md border border-line p-3 text-sm">
                <p className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  {g.title}
                  <Badge>{t('review.weight', { pct: g.weightPct })}</Badge>
                </p>
                {g.description && <p className="text-muted">{g.description}</p>}
                <p className="mt-1">
                  {t('review.selfRating')}: {ratingText(t, g.selfRating)}
                  {showManager && (
                    <>
                      {' '}
                      - {t('review.managerRating')}: {ratingText(t, g.managerRating)}
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`self-${review.id}`} className="flex flex-col gap-1">
        <h3 id={`self-${review.id}`} className="text-sm font-bold">
          {t('review.selfComments')}
        </h3>
        <p className="text-sm whitespace-pre-line">
          {review.selfComments || t('review.noComments')}
        </p>
      </section>

      {showManager && (
        <section aria-labelledby={`mgr-${review.id}`} className="flex flex-col gap-1">
          <h3 id={`mgr-${review.id}`} className="text-sm font-bold">
            {t('review.managerComments')}
          </h3>
          <p className="text-sm whitespace-pre-line">
            {review.managerComments || t('review.noComments')}
          </p>
          <p className="text-sm font-semibold">
            {t('review.overall')}: {ratingText(t, review.overallRating)}
          </p>
        </section>
      )}
    </div>
  )
}
