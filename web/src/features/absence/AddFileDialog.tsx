import { useState } from 'react'
import { Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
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
import { FileDrop } from './FileDrop'
import { useUploadFiles } from './useUploads'

/** Add justification files to an existing time off request or leave of absence. */
export function AddFileDialog({
  kind,
  id,
  onClose,
}: {
  kind: 'request' | 'loa'
  id: number
  onClose: () => void
}) {
  const { t } = useTranslation('absence')
  const uploadAll = useUploadFiles()
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [failures, setFailures] = useState<string[]>([])

  async function send() {
    setBusy(true)
    const failed = await uploadAll(kind, id, files)
    setBusy(false)
    setFailures(failed)
    if (failed.length === 0) {
      toast.success(t('files.uploaded'))
      onClose()
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('files.addTitle')}</DialogTitle>
          <DialogDescription>{t('files.addHint')}</DialogDescription>
        </DialogHeader>
        <FileDrop files={files} onChange={setFiles} />
        {failures.length > 0 && (
          <ul role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger-soft-fg">
            {failures.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('form.cancel')}
          </Button>
          <Button disabled={busy || files.length === 0} onClick={() => void send()}>
            <Upload aria-hidden="true" />
            {t('files.upload')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
