import { useState } from 'react'
import { Link } from 'react-router'
import { CalendarPlus, HeartPulse, Paperclip, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAbsenceMutations, useAbsenceRequests, useRequestableTypes } from '@/api/queries'
import type { AbsenceRequest } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { PeriodNav } from '@/components/PeriodNav'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from '@/components/ui/sonner'
import { tokenStyle } from '@/lib/colorToken'
import { parseIsoDate } from '@/lib/dates'
import { formatDate, formatNumber } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useApiError } from '@/lib/useApiError'
import { cn } from '@/lib/utils'
import { AddFileDialog } from './AddFileDialog'
import { AttachmentList } from './AttachmentList'
import { BalanceCards } from './BalanceCards'

export function RequestRange({
  r,
}: {
  r: Pick<AbsenceRequest, 'startDate' | 'endDate' | 'startHalf' | 'endHalf'>
}) {
  const { t } = useTranslation('absence')
  const d = (s: string) => formatDate(parseIsoDate(s))
  return (
    <span>
      {r.startDate === r.endDate ? d(r.startDate) : `${d(r.startDate)} - ${d(r.endDate)}`}
      {(r.startHalf || r.endHalf) && (
        <span className="block text-xs text-muted">
          {[r.startHalf && t('request.startHalfShort'), r.endHalf && t('request.endHalfShort')]
            .filter(Boolean)
            .join(', ')}
        </span>
      )}
    </span>
  )
}

function MyRequests({ year }: { year: number }) {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  const { notify } = useApiError()
  const query = useAbsenceRequests(year)
  const types = useRequestableTypes()
  const { cancel } = useAbsenceMutations()
  const [cancelling, setCancelling] = useState<AbsenceRequest | null>(null)
  const [adding, setAdding] = useState<AbsenceRequest | null>(null)

  return (
    <>
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('requests.empty')}
        emptyText={t('requests.emptyText')}
      >
        {(rows) => (
          <DataTable
            caption={t('requests.title')}
            rows={[...rows].sort((a, b) => b.startDate.localeCompare(a.startDate))}
            rowKey={(r) => r.id}
            columns={[
              {
                header: t('requests.type'),
                cell: (r) => (
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <span
                      aria-hidden="true"
                      className={cn('size-3 shrink-0 rounded-full', tokenStyle(r.colorToken).bar)}
                    />
                    {loc(r.typeNameEn, r.typeNameEs)}
                  </span>
                ),
              },
              { header: t('requests.dates'), cell: (r) => <RequestRange r={r} /> },
              {
                header: t('requests.days'),
                cell: (r) => (
                  <span className="tabular-nums">
                    {formatNumber(r.days, { maximumFractionDigits: 1 })}
                  </span>
                ),
              },
              { header: t('requests.status'), cell: (r) => <StatusBadge status={r.status} /> },
              {
                header: t('requests.files'),
                cell: (r) => (
                  <div className="flex flex-col items-end gap-2 sm:items-start">
                    {r.attachments.length > 0 ? (
                      <AttachmentList attachments={r.attachments} canDelete={r.canCancel} />
                    ) : types.data?.absenceTypes.find((x) => x.id === r.absenceTypeId)
                        ?.requiresAttachment && r.canCancel ? (
                      <span className="text-xs text-warning">
                        <Paperclip className="mr-1 inline size-3" aria-hidden="true" />
                        {t('requests.needsFile')}
                      </span>
                    ) : (
                      '-'
                    )}
                    {r.canCancel && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-11 sm:min-h-8"
                        onClick={() => setAdding(r)}
                      >
                        <Upload aria-hidden="true" />
                        {t('files.add')}
                      </Button>
                    )}
                  </div>
                ),
              },
              {
                header: t('form.actions'),
                cell: (r) =>
                  r.canCancel ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11 sm:min-h-8"
                      onClick={() => setCancelling(r)}
                    >
                      {t('requests.cancel')}
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </QueryBoundary>

      {adding && <AddFileDialog kind="request" id={adding.id} onClose={() => setAdding(null)} />}

      <Dialog open={cancelling !== null} onOpenChange={(o) => !o && setCancelling(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('requests.cancelTitle')}</DialogTitle>
            <DialogDescription>
              {cancelling &&
                t('requests.cancelText', {
                  type: loc(cancelling.typeNameEn, cancelling.typeNameEs),
                  start: formatDate(parseIsoDate(cancelling.startDate)),
                })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelling(null)}>
              {t('requests.keep')}
            </Button>
            <Button
              variant="destructive"
              disabled={cancel.isPending}
              onClick={() =>
                cancelling &&
                cancel.mutate(cancelling.id, {
                  onSuccess: () => {
                    toast.success(t('requests.cancelled'))
                    setCancelling(null)
                  },
                  onError: (e) => {
                    notify(e)
                    setCancelling(null)
                  },
                })
              }
            >
              {t('requests.cancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function AbsencePage() {
  const { t } = useTranslation('absence')
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <>
            <Button asChild>
              <Link to="/absence/new">
                <CalendarPlus aria-hidden="true" />
                {t('actions.requestTimeOff')}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/absence/loa/new">
                <HeartPulse aria-hidden="true" />
                {t('actions.requestLeave')}
              </Link>
            </Button>
          </>
        }
      />
      <div className="mb-4">
        <PeriodNav
          ariaLabel={t('year.nav')}
          label={String(year)}
          onPrev={() => setYear(year - 1)}
          onNext={() => setYear(year + 1)}
          onToday={year === thisYear ? undefined : () => setYear(thisYear)}
          todayLabel={t('year.current')}
        />
      </div>
      <div className="flex flex-col gap-8">
        <section aria-labelledby="balances" className="flex flex-col gap-3">
          <h2 id="balances" className="text-lg font-semibold">
            {t('balance.title')}
          </h2>
          <BalanceCards year={year} />
        </section>
        <section aria-labelledby="my-requests" className="flex flex-col gap-3">
          <h2 id="my-requests" className="text-lg font-semibold">
            {t('requests.title')}
          </h2>
          <MyRequests year={year} />
        </section>
      </div>
    </>
  )
}
