import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Paperclip, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAbsenceMutations, useLeaves, useRequestableTypes } from '@/api/queries'
import type { Loa } from '@/api/types'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useApiError } from '@/lib/useApiError'
import { AddFileDialog } from './AddFileDialog'
import { AttachmentList } from './AttachmentList'
import { FileDrop } from './FileDrop'
import { useUploadFiles } from './useUploads'

type Errors = Partial<Record<'type' | 'start' | 'end', string>>

function LoaForm() {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  const { message } = useApiError()
  const types = useRequestableTypes()
  const { createLeave } = useAbsenceMutations()
  const uploadAll = useUploadFiles()
  const [typeId, setTypeId] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [reason, setReason] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const type = types.data?.loaTypes.find((x) => String(x.id) === typeId)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Errors = {}
    if (!typeId) errs.type = t('form.required')
    if (!start) errs.start = t('form.required')
    if (!end) errs.end = t('form.required')
    else if (start && end < start) errs.end = t('form.endBeforeStart')
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const created = await createLeave.mutateAsync({
        loaTypeId: Number(typeId),
        startDate: start,
        expectedEndDate: end,
        reason: reason.trim() || null,
      })
      const failed = files.length > 0 ? await uploadAll('loa', created.id, files) : []
      if (failed.length > 0) toast.warning(`${t('loa.filesFailed')} ${failed.join(' ')}`)
      else toast.success(t('loa.created'))
      setTypeId('')
      setStart('')
      setEnd('')
      setReason('')
      setFiles([])
      createLeave.reset()
    } catch {
      /* the mutation state shows the error below */
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
        <QueryBoundary query={types} rows={2}>
          {(data) => (
            <FormField label={t('loa.type')} error={errors.type}>
              <Select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                <option value="">{t('request.choose')}</option>
                {data.loaTypes.map((x) => (
                  <option key={x.id} value={x.id}>
                    {loc(x.nameEn, x.nameEs)}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
        </QueryBoundary>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('loa.start')} error={errors.start}>
            <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </FormField>
          <FormField label={t('loa.end')} error={errors.end}>
            <Input
              type="date"
              value={end}
              min={start || undefined}
              onChange={(e) => setEnd(e.target.value)}
            />
          </FormField>
        </div>
        <FormField label={t('loa.reason')} hint={t('loa.reasonHint')}>
          <Textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </FormField>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{t('loa.attachment')}</p>
          <p className="text-xs text-muted">
            {type?.requiresAttachment ? t('loa.attachmentRequired') : t('loa.attachmentHint')}
          </p>
          <FileDrop files={files} onChange={setFiles} />
        </div>
        {createLeave.isError && <FormError>{message(createLeave.error)}</FormError>}
        <div>
          <Button type="submit" className="min-h-11" disabled={busy}>
            {t('loa.submit')}
          </Button>
        </div>
      </form>
    </Card>
  )
}

function MyLeaves() {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  const query = useLeaves(false)
  const [adding, setAdding] = useState<Loa | null>(null)
  const d = (s: string) => formatDate(parseIsoDate(s))
  return (
    <>
      <QueryBoundary
        query={query}
        isEmpty={(r) => r.length === 0}
        emptyTitle={t('loa.empty')}
        emptyText={t('loa.emptyText')}
      >
        {(rows) => (
          <ul className="flex flex-col gap-3">
            {[...rows]
              .sort((a, b) => b.startDate.localeCompare(a.startDate))
              .map((l) => (
                <li key={l.id}>
                  <Card className="gap-3 p-4">
                    <CardHeader>
                      <CardTitle as="h3">{loc(l.typeNameEn, l.typeNameEs)}</CardTitle>
                      <StatusBadge status={l.status} />
                    </CardHeader>
                    <p className="text-sm">
                      {d(l.startDate)} - {d(l.actualReturnDate ?? l.expectedEndDate)}
                      {l.actualReturnDate && (
                        <span className="text-muted"> ({t('loa.returned')})</span>
                      )}
                    </p>
                    {l.reason && <p className="text-sm text-muted">{l.reason}</p>}
                    <AttachmentList
                      attachments={l.attachments}
                      canDelete={l.status === 'Pending'}
                    />
                    {l.requiresAttachment && l.attachments.length === 0 && (
                      <p className="text-xs text-warning">
                        <Paperclip className="mr-1 inline size-3" aria-hidden="true" />
                        {t('requests.needsFile')}
                      </p>
                    )}
                    {l.status === 'Pending' && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-11 self-start sm:min-h-8"
                        onClick={() => setAdding(l)}
                      >
                        <Upload aria-hidden="true" />
                        {t('files.add')}
                      </Button>
                    )}
                  </Card>
                </li>
              ))}
          </ul>
        )}
      </QueryBoundary>
      {adding && <AddFileDialog kind="loa" id={adding.id} onClose={() => setAdding(null)} />}
    </>
  )
}

export function LoaPage() {
  const { t } = useTranslation('absence')
  return (
    <>
      <PageHeader
        title={t('loa.title')}
        description={t('loa.description')}
        actions={
          <Button asChild variant="outline">
            <Link to="/absence">{t('actions.backToAbsence')}</Link>
          </Button>
        }
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,32rem)_minmax(0,1fr)] lg:items-start">
        <section aria-labelledby="loa-form-title" className="flex flex-col gap-3">
          <h2 id="loa-form-title" className="text-lg font-semibold">
            {t('loa.formTitle')}
          </h2>
          <LoaForm />
        </section>
        <section aria-labelledby="loa-list-title" className="flex flex-col gap-3">
          <h2 id="loa-list-title" className="text-lg font-semibold">
            {t('loa.mine')}
          </h2>
          <MyLeaves />
        </section>
      </div>
    </>
  )
}
