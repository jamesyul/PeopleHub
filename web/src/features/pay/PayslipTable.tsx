import { useEffect, useState } from 'react'
import { Download, Eye, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePayslips } from '@/api/queries'
import { fetchPayslip } from '@/api/attachments'
import type { Payslip } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { PeriodNav } from '@/components/PeriodNav'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatCurrency } from '@/lib/format'
import { formatMonth } from '@/lib/time'
import { useApiError } from '@/lib/useApiError'

const pdfLang = (l: string): 'en' | 'es' => (l.startsWith('es') ? 'es' : 'en')

/** Payslips of a year with an inline PDF viewer and a download button (own, or HR with employeeId). */
export function PayslipTable({ employeeId }: { employeeId?: number }) {
  const { t, i18n } = useTranslation('pay')
  const { notify } = useApiError()
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  const query = usePayslips(year, employeeId)
  const [viewing, setViewing] = useState<{ slip: Payslip; url: string } | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

  // the blob URL lives only while the viewer is open
  useEffect(() => {
    const url = viewing?.url
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [viewing])

  async function open(slip: Payslip) {
    setBusy(slip.id)
    try {
      const { url } = await fetchPayslip(slip.id, pdfLang(i18n.language), false)
      setViewing({ slip, url })
    } catch (err) {
      notify(err)
    } finally {
      setBusy(null)
    }
  }

  async function save(slip: Payslip) {
    setBusy(slip.id)
    try {
      const { url } = await fetchPayslip(slip.id, pdfLang(i18n.language), true)
      const a = document.createElement('a')
      a.href = url
      a.download = slip.fileName
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (err) {
      notify(err)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PeriodNav
        ariaLabel={t('payslips.yearNav')}
        label={String(year)}
        onPrev={() => setYear(year - 1)}
        onNext={() => setYear(year + 1)}
        onToday={year === thisYear ? undefined : () => setYear(thisYear)}
        todayLabel={t('rewards.thisYear')}
      />
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('payslips.empty')}
        emptyText={t('payslips.emptyText')}
      >
        {(rows) => (
          <DataTable
            caption={t('payslips.title')}
            rows={[...rows].sort((a, b) => b.periodMonth - a.periodMonth)}
            rowKey={(r) => r.id}
            columns={[
              {
                header: t('payslips.period'),
                cell: (r) => (
                  <span className="font-semibold">{formatMonth(r.periodYear, r.periodMonth)}</span>
                ),
              },
              { header: t('payslips.gross'), cell: (r) => formatCurrency(r.gross, r.currency) },
              {
                header: t('payslips.deductions'),
                cell: (r) => formatCurrency(r.incomeTax + r.socialSecurity, r.currency),
              },
              {
                header: t('payslips.net'),
                cell: (r) => <span className="font-bold">{formatCurrency(r.net, r.currency)}</span>,
              },
              {
                header: t('payslips.actions'),
                cell: (r) => (
                  <span className="flex flex-wrap justify-end gap-2 sm:justify-start">
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11 sm:min-h-8"
                      disabled={busy === r.id}
                      onClick={() => void open(r)}
                    >
                      {busy === r.id ? (
                        <Loader2 className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Eye aria-hidden="true" />
                      )}
                      {t('payslips.view')}
                      <span className="sr-only"> {formatMonth(r.periodYear, r.periodMonth)}</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="min-h-11 sm:min-h-8"
                      disabled={busy === r.id}
                      onClick={() => void save(r)}
                    >
                      <Download aria-hidden="true" />
                      {t('payslips.download')}
                      <span className="sr-only"> {formatMonth(r.periodYear, r.periodMonth)}</span>
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </QueryBoundary>

      <Dialog open={viewing !== null} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {viewing && formatMonth(viewing.slip.periodYear, viewing.slip.periodMonth)}
            </DialogTitle>
            <DialogDescription>{t('payslips.viewerHint')}</DialogDescription>
          </DialogHeader>
          {viewing && (
            <>
              <object
                data={viewing.url}
                type="application/pdf"
                aria-label={t('payslips.title')}
                className="h-[65dvh] w-full rounded-md border border-line"
              >
                <p className="p-4 text-sm">{t('payslips.noInline')}</p>
              </object>
              <Button asChild variant="outline" className="min-h-11 self-start">
                <a href={viewing.url} download={viewing.slip.fileName}>
                  <Download aria-hidden="true" />
                  {t('payslips.download')}
                </a>
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
