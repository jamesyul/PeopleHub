import { useState, type FormEvent } from 'react'
import { CheckCircle2, Clock, ExternalLink, Play, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLearningMutations, useMyCourses } from '@/api/queries'
import type { CourseAssignment } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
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
import { parseIsoDate } from '@/lib/dates'
import { formatDate, formatNumber } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { formatMinutes } from '@/lib/time'
import { useApiError } from '@/lib/useApiError'

const day = (s: string) => formatDate(parseIsoDate(s))

function CompleteDialog({ item, onClose }: { item: CourseAssignment; onClose: () => void }) {
  const { t } = useTranslation('learning')
  const loc = useLocalized()
  const { message } = useApiError()
  const { complete } = useLearningMutations()
  const [score, setScore] = useState('')
  const [error, setError] = useState<string | null>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    let value: number | null = null
    if (score.trim()) {
      value = Number(score)
      if (!Number.isInteger(value) || value < 0 || value > 100) {
        setError(t('complete.scoreInvalid'))
        return
      }
    }
    setError(null)
    complete.mutate(
      { id: item.id, score: value },
      {
        onSuccess: () => {
          toast.success(t('complete.done'))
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
            <DialogTitle>{t('complete.title')}</DialogTitle>
            <DialogDescription>
              {t('complete.hint', { title: loc(item.titleEn, item.titleEs) })}
            </DialogDescription>
          </DialogHeader>
          <FormField label={t('complete.score')} error={error} hint={t('complete.scoreHint')}>
            <Input inputMode="numeric" value={score} onChange={(e) => setScore(e.target.value)} />
          </FormField>
          {complete.isError && <FormError>{message(complete.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={complete.isPending}>
              <CheckCircle2 aria-hidden="true" />
              {t('complete.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CourseCard({
  item,
  onComplete,
}: {
  item: CourseAssignment
  onComplete: (i: CourseAssignment) => void
}) {
  const { t } = useTranslation('learning')
  const loc = useLocalized()
  const { notify } = useApiError()
  const { start } = useLearningMutations()
  return (
    <Card className="gap-3 p-4">
      <CardHeader>
        <CardTitle as="h3">{loc(item.titleEn, item.titleEs)}</CardTitle>
        <StatusBadge status={item.status} />
      </CardHeader>
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <Clock className="size-4" aria-hidden="true" />
        {t('course.duration', { time: formatMinutes(item.durationMinutes) })}
        {item.mandatory && <Badge variant="brand">{t('course.mandatory')}</Badge>}
        {item.overdue && (
          <Badge variant="danger">
            <TriangleAlert aria-hidden="true" />
            {t('course.overdue')}
          </Badge>
        )}
      </p>
      <p className="text-sm">
        {item.dueDate ? t('course.due', { date: day(item.dueDate) }) : t('course.noDue')}
      </p>
      <div className="flex flex-wrap gap-2">
        {item.contentUrl && (
          <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-8">
            <a href={item.contentUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              {t('course.openContent')}
              <span className="sr-only"> {loc(item.titleEn, item.titleEs)}</span>
            </a>
          </Button>
        )}
        {item.status === 'Assigned' && (
          <Button
            size="sm"
            className="min-h-11 sm:min-h-8"
            disabled={start.isPending}
            onClick={() => start.mutate(item.id, { onError: notify })}
          >
            <Play aria-hidden="true" />
            {t('course.start')}
          </Button>
        )}
        {item.status === 'InProgress' && (
          <Button size="sm" className="min-h-11 sm:min-h-8" onClick={() => onComplete(item)}>
            <CheckCircle2 aria-hidden="true" />
            {t('course.complete')}
          </Button>
        )}
      </div>
    </Card>
  )
}

export function LearningPage() {
  const { t } = useTranslation('learning')
  const loc = useLocalized()
  const query = useMyCourses()
  const [completing, setCompleting] = useState<CourseAssignment | null>(null)

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('empty')}
        emptyText={t('emptyText')}
        rows={3}
      >
        {(all) => {
          const open = all
            .filter((a) => a.status !== 'Completed')
            .sort(
              (a, b) =>
                Number(b.overdue) - Number(a.overdue) ||
                (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'),
            )
          const done = all.filter((a) => a.status === 'Completed')
          return (
            <div className="flex flex-col gap-8">
              <section aria-labelledby="open-courses" className="flex flex-col gap-3">
                <h2 id="open-courses" className="text-lg font-semibold">
                  {t('open')}
                </h2>
                {open.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-line-strong bg-surface p-6 text-center text-muted">
                    {t('noneOpen')}
                  </p>
                ) : (
                  <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {open.map((i) => (
                      <li key={i.id}>
                        <CourseCard item={i} onComplete={setCompleting} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section aria-labelledby="history-courses" className="flex flex-col gap-3">
                <h2 id="history-courses" className="text-lg font-semibold">
                  {t('history')}
                </h2>
                {done.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-line-strong bg-surface p-6 text-center text-muted">
                    {t('noHistory')}
                  </p>
                ) : (
                  <DataTable
                    caption={t('history')}
                    rows={done}
                    rowKey={(r) => r.id}
                    columns={[
                      { header: t('col.course'), cell: (r) => loc(r.titleEn, r.titleEs) },
                      {
                        header: t('col.completed'),
                        cell: (r) => (r.completedOn ? day(r.completedOn) : '-'),
                      },
                      {
                        header: t('col.score'),
                        cell: (r) => (r.score === null ? '-' : formatNumber(r.score)),
                      },
                      {
                        header: t('col.type'),
                        cell: (r) => (r.mandatory ? t('course.mandatory') : t('course.optional')),
                      },
                    ]}
                  />
                )}
              </section>
            </div>
          )
        }}
      </QueryBoundary>
      {completing && <CompleteDialog item={completing} onClose={() => setCompleting(null)} />}
    </>
  )
}
