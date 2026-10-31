import { useState } from 'react'
import { CheckCircle2, Send } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useJobs, useRecruitingMutations } from '@/api/queries'
import type { JobPosting } from '@/api/types'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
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
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useApiError } from '@/lib/useApiError'

const day = (s: string) => formatDate(parseIsoDate(s))

function ApplyDialog({ job, onClose }: { job: JobPosting; onClose: () => void }) {
  const { t } = useTranslation('recruiting')
  const { message } = useApiError()
  const { apply } = useRecruitingMutations()
  const [note, setNote] = useState('')
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{job.title}</DialogTitle>
          <DialogDescription>
            {job.orgName}
            {job.closingDate ? ` - ${t('jobs.closes', { date: day(job.closingDate) })}` : ''}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm whitespace-pre-line">{job.description || t('jobs.noDescription')}</p>
        {job.isMine ? (
          <p role="status" className="rounded-md bg-sunken p-3 text-sm">
            {t('jobs.isMine')}
          </p>
        ) : job.applied ? (
          <p
            role="status"
            className="flex items-center gap-2 rounded-md bg-success-soft p-3 text-sm text-success-soft-fg"
          >
            <CheckCircle2 className="size-4" aria-hidden="true" />
            {t('jobs.alreadyApplied')}
          </p>
        ) : (
          <form
            noValidate
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              apply.mutate(
                { id: job.id, note: note.trim() || null },
                {
                  onSuccess: () => {
                    toast.success(t('jobs.applied'))
                    onClose()
                  },
                },
              )
            }}
          >
            <FormField label={t('jobs.note')} hint={t('jobs.noteHint')}>
              <Textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </FormField>
            {apply.isError && <FormError>{message(apply.error)}</FormError>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {t('form.cancel')}
              </Button>
              <Button type="submit" disabled={apply.isPending}>
                <Send aria-hidden="true" />
                {t('jobs.apply')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function JobsPage() {
  const { t } = useTranslation('recruiting')
  const query = useJobs()
  const [open, setOpen] = useState<JobPosting | null>(null)
  return (
    <>
      <PageHeader title={t('jobs.title')} description={t('jobs.description')} />
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('jobs.empty')}
        emptyText={t('jobs.emptyText')}
        rows={4}
      >
        {(jobs) => (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {jobs.map((j) => (
              <li key={j.id}>
                <Card className="h-full gap-3 p-4">
                  <CardHeader>
                    <CardTitle as="h2">{j.title}</CardTitle>
                    {j.applied && (
                      <Badge variant="success">
                        <CheckCircle2 aria-hidden="true" />
                        {t('jobs.appliedBadge')}
                      </Badge>
                    )}
                  </CardHeader>
                  <p className="text-sm text-muted">
                    {j.orgName} - {t('jobs.openings', { count: j.openings })}
                  </p>
                  <p className="line-clamp-3 text-sm">{j.description || t('jobs.noDescription')}</p>
                  <p className="text-xs text-muted">
                    {j.postedOn ? t('jobs.posted', { date: day(j.postedOn) }) : ''}
                    {j.closingDate ? ` - ${t('jobs.closes', { date: day(j.closingDate) })}` : ''}
                  </p>
                  <Button
                    variant="outline"
                    className="mt-auto min-h-11 self-start"
                    onClick={() => setOpen(j)}
                  >
                    {j.applied || j.isMine ? t('jobs.details') : t('jobs.viewApply')}
                    <span className="sr-only"> {j.title}</span>
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </QueryBoundary>
      {open && <ApplyDialog job={open} onClose={() => setOpen(null)} />}
    </>
  )
}
