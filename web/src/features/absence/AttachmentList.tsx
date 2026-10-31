import { useEffect, useState } from 'react'
import { Download, Eye, FileText, Loader2, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAbsenceMutations } from '@/api/queries'
import { fetchAttachment } from '@/api/attachments'
import type { Attachment } from '@/api/types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from '@/components/ui/sonner'
import { formatDate, formatNumber } from '@/lib/format'
import { useApiError } from '@/lib/useApiError'

interface Viewing {
  url: string
  name: string
  type: string
}

const sizeLabel = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${formatNumber(bytes / (1024 * 1024), { maximumFractionDigits: 1 })} MB`
    : `${formatNumber(Math.max(1, Math.round(bytes / 1024)))} KB`

/**
 * Files of a request or leave. They are fetched with the bearer token and shown from a blob URL
 * (never a plain link: the download needs authentication and is audited on the server).
 */
export function AttachmentList({
  attachments,
  canDelete = false,
}: {
  attachments: readonly Attachment[]
  canDelete?: boolean
}) {
  const { t } = useTranslation('absence')
  const { notify } = useApiError()
  const { removeFile } = useAbsenceMutations()
  const [viewing, setViewing] = useState<Viewing | null>(null)
  const [loading, setLoading] = useState<number | null>(null)

  // the blob URL lives only while the viewer is open
  useEffect(() => {
    const url = viewing?.url
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [viewing])

  async function open(a: Attachment) {
    setLoading(a.id)
    try {
      const { url, blob } = await fetchAttachment(a.id)
      setViewing({ url, name: a.fileName, type: blob.type || a.contentType })
    } catch (err) {
      notify(err)
    } finally {
      setLoading(null)
    }
  }

  if (attachments.length === 0) return null
  return (
    <>
      <ul className="flex flex-col gap-1.5" aria-label={t('files.title')}>
        {attachments.map((a) => (
          <li
            key={a.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-sunken px-3 py-2 text-sm"
          >
            <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-all">
              <span className="font-semibold">{a.fileName}</span>{' '}
              <span className="text-muted">
                ({sizeLabel(a.sizeBytes)}, {formatDate(a.uploadedAt)})
              </span>
            </span>
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 sm:min-h-8"
              disabled={loading === a.id}
              onClick={() => void open(a)}
            >
              {loading === a.id ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Eye aria-hidden="true" />
              )}
              {t('files.open')}
              <span className="sr-only"> {a.fileName}</span>
            </Button>
            {canDelete && (
              <Button
                variant="ghost"
                size="sm"
                className="min-h-11 sm:min-h-8"
                disabled={removeFile.isPending}
                onClick={() =>
                  removeFile.mutate(a.id, {
                    onSuccess: () => toast.success(t('files.removed')),
                    onError: notify,
                  })
                }
              >
                <Trash2 aria-hidden="true" />
                {t('files.remove')}
                <span className="sr-only"> {a.fileName}</span>
              </Button>
            )}
          </li>
        ))}
      </ul>

      <Dialog open={viewing !== null} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="break-all">{viewing?.name}</DialogTitle>
            <DialogDescription>{t('files.viewerHint')}</DialogDescription>
          </DialogHeader>
          {viewing &&
            (viewing.type.startsWith('image/') ? (
              <img
                src={viewing.url}
                alt={viewing.name}
                className="max-h-[65dvh] w-full rounded-md object-contain"
              />
            ) : (
              <iframe
                src={viewing.url}
                title={viewing.name}
                className="h-[65dvh] w-full rounded-md border border-line"
              />
            ))}
          {viewing && (
            <Button asChild variant="outline" className="self-start">
              <a href={viewing.url} download={viewing.name}>
                <Download aria-hidden="true" />
                {t('files.download')}
              </a>
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
