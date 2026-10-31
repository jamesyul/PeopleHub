import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { CircleAlert, Info, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAbsenceMutations, useAbsencePreview, useRequestableTypes } from '@/api/queries'
import type { AbsencePreview, AbsenceRequestInput } from '@/api/types'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { previewLevel, validateRange } from '@/lib/absence'
import { parseIsoDate } from '@/lib/dates'
import { formatDate, formatNumber } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useApiError } from '@/lib/useApiError'
import { useDebounce } from '@/lib/useDebounce'
import { cn } from '@/lib/utils'
import { FileDrop } from './FileDrop'
import { useUploadFiles } from './useUploads'

const num = (n: number) => formatNumber(n, { maximumFractionDigits: 1 })

/** Live result of POST /absence/preview: days, balance before/after, holidays, and a warning when over. */
export function PreviewPanel({
  preview,
  loading,
  error,
  notice,
}: {
  preview: AbsencePreview | undefined
  loading: boolean
  error: unknown
  /** plain-text hint shown instead of a result (e.g. dates not valid yet) */
  notice?: string
}) {
  const { t } = useTranslation('absence')
  const { message } = useApiError()
  const level = previewLevel(preview)

  return (
    <section
      aria-labelledby="preview-title"
      aria-live="polite"
      aria-busy={loading}
      className="flex flex-col gap-3 rounded-lg border border-line bg-sunken p-4"
    >
      <h2 id="preview-title" className="text-sm font-bold">
        {t('preview.title')}
      </h2>
      {error ? (
        <p className="flex items-start gap-2 text-sm text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {message(error)}
        </p>
      ) : !preview ? (
        <p className="text-sm text-muted">
          {notice ?? (loading ? t('preview.loading') : t('preview.empty'))}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3 text-center">
            <div>
              <dt className="text-xs font-semibold text-muted">{t('preview.days')}</dt>
              <dd className="text-2xl font-bold tabular-nums">{num(preview.days)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted">{t('preview.before')}</dt>
              <dd className="text-2xl font-bold tabular-nums">{num(preview.balanceBefore)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted">{t('preview.after')}</dt>
              <dd
                className={cn(
                  'text-2xl font-bold tabular-nums',
                  preview.balanceAfter < 0 && 'text-danger',
                )}
              >
                {num(preview.balanceAfter)}
              </dd>
            </div>
          </dl>
          {preview.holidays.length > 0 && (
            <p className="flex items-start gap-2 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
              <span>
                {t('preview.holidays', {
                  dates: preview.holidays
                    .map((h) => formatDate(parseIsoDate(h), { day: 'numeric', month: 'short' }))
                    .join(', '),
                })}
              </span>
            </p>
          )}
          {preview.days <= 0 && (
            <p className="flex items-start gap-2 text-sm text-warning-soft-fg">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t('preview.noWorkingDays')}
            </p>
          )}
          {level === 'blocked' && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md bg-danger-soft p-3 text-sm font-semibold text-danger-soft-fg"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t('preview.exceeds')}
            </p>
          )}
          {level === 'warn' && (
            <p className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-sm font-semibold text-warning-soft-fg">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t('preview.exceedsAllowed')}
            </p>
          )}
        </>
      )}
    </section>
  )
}

type Errors = Partial<Record<'type' | 'start' | 'end', string>>

export function RequestPage() {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  const navigate = useNavigate()
  const { message } = useApiError()
  const types = useRequestableTypes()
  const { request } = useAbsenceMutations()
  const uploadAll = useUploadFiles()
  const [typeId, setTypeId] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [startHalf, setStartHalf] = useState(false)
  const [endHalf, setEndHalf] = useState(false)
  const [comment, setComment] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  const rangeProblem = validateRange(start, end)
  const body = useMemo<AbsenceRequestInput | null>(
    () =>
      typeId && start && end && !rangeProblem
        ? { absenceTypeId: Number(typeId), startDate: start, endDate: end, startHalf, endHalf }
        : null,
    [typeId, start, end, rangeProblem, startHalf, endHalf],
  )
  const settled = useDebounce(body, 350)
  const preview = useAbsencePreview(settled)
  const level = previewLevel(preview.data)
  const type = types.data?.absenceTypes.find((x) => String(x.id) === typeId)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Errors = {}
    if (!typeId) errs.type = t('form.required')
    if (!start) errs.start = t('form.required')
    if (!end) errs.end = t('form.required')
    else if (rangeProblem === 'order') errs.end = t('form.endBeforeStart')
    else if (rangeProblem === 'crossYear') errs.end = t('form.crossYear')
    setErrors(errs)
    if (Object.keys(errs).length || !body) return
    setBusy(true)
    try {
      const created = await request.mutateAsync({ ...body, comment: comment.trim() || null })
      const failed = files.length > 0 ? await uploadAll('request', created.id, files) : []
      if (failed.length > 0) toast.warning(`${t('request.filesFailed')} ${failed.join(' ')}`)
      else toast.success(t('request.created'))
      void navigate('/absence')
    } catch {
      /* the mutation state shows the error below */
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={t('request.title')} description={t('request.description')} />
      <QueryBoundary query={types} rows={3}>
        {(data) => (
          <form
            onSubmit={(e) => void submit(e)}
            noValidate
            className="grid gap-6 lg:grid-cols-[minmax(0,34rem)_minmax(0,24rem)] lg:items-start"
          >
            <Card>
              <FormField label={t('request.type')} error={errors.type}>
                <Select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                  <option value="">{t('request.choose')}</option>
                  {data.absenceTypes.map((x) => (
                    <option key={x.id} value={x.id}>
                      {loc(x.nameEn, x.nameEs)}
                    </option>
                  ))}
                </Select>
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label={t('request.start')} error={errors.start}>
                  <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
                </FormField>
                <FormField label={t('request.end')} error={errors.end}>
                  <Input
                    type="date"
                    value={end}
                    min={start || undefined}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </FormField>
              </div>
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 text-sm font-medium">{t('request.halfDays')}</legend>
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <Checkbox checked={startHalf} onChange={(e) => setStartHalf(e.target.checked)} />
                  {t('request.startHalf')}
                </label>
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <Checkbox checked={endHalf} onChange={(e) => setEndHalf(e.target.checked)} />
                  {t('request.endHalf')}
                </label>
              </fieldset>
              <FormField label={t('request.comment')} hint={t('request.commentHint')}>
                <Textarea
                  value={comment}
                  maxLength={500}
                  onChange={(e) => setComment(e.target.value)}
                />
              </FormField>
              {type?.requiresAttachment && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">{t('request.attachment')}</p>
                  <p className="text-xs text-muted">{t('request.attachmentHint')}</p>
                  <FileDrop files={files} onChange={setFiles} />
                </div>
              )}
              {request.isError && <FormError>{message(request.error)}</FormError>}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  className="min-h-11"
                  disabled={busy || level === 'blocked' || (preview.data?.days ?? 1) <= 0}
                >
                  {t('request.submit')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => void navigate('/absence')}
                >
                  {t('form.cancel')}
                </Button>
              </div>
            </Card>
            <PreviewPanel
              preview={body ? preview.data : undefined}
              loading={body !== null && (preview.isFetching || body !== settled)}
              error={body ? preview.error : null}
              notice={
                rangeProblem === 'order'
                  ? t('form.endBeforeStart')
                  : rangeProblem === 'crossYear'
                    ? t('form.crossYear')
                    : undefined
              }
            />
          </form>
        )}
      </QueryBoundary>
    </>
  )
}
