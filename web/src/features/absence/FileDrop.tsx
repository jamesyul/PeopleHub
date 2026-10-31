import { useId, useRef, useState, type DragEvent } from 'react'
import { FileUp, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { ATTACHMENT_MAX_BYTES, validateFile } from '@/lib/absence'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * Drop zone + file button for PDF/PNG/JPEG up to 5 MB. Files are only picked here; the form uploads them
 * after the request or leave exists. Keyboard users use the real button (the drop is a bonus).
 */
export function FileDrop({
  files,
  onChange,
  max = 3,
  hint,
}: {
  files: File[]
  onChange: (files: File[]) => void
  max?: number
  hint?: string
}) {
  const { t } = useTranslation('absence')
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [problems, setProblems] = useState<string[]>([])

  function add(list: FileList | File[]) {
    const next = [...files]
    const msgs: string[] = []
    for (const f of Array.from(list)) {
      const bad = validateFile(f)
      if (bad === 'type') msgs.push(t('files.badType', { name: f.name }))
      else if (bad === 'size')
        msgs.push(
          t('files.tooBig', {
            name: f.name,
            max: formatNumber(ATTACHMENT_MAX_BYTES / (1024 * 1024)),
          }),
        )
      else if (next.length >= max) msgs.push(t('files.tooMany', { max }))
      else next.push(f)
    }
    setProblems(msgs)
    onChange(next)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setOver(false)
    add(e.dataTransfer.files)
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-4 text-center',
          over ? 'border-brand bg-brand-soft' : 'border-line-strong bg-surface',
        )}
      >
        <FileUp className="size-6 text-muted" aria-hidden="true" />
        <p className="text-sm text-muted">{hint ?? t('files.dropHint')}</p>
        <input
          ref={input}
          id={inputId}
          aria-label={t('files.choose')}
          tabIndex={-1}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
          multiple={max > 1}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) add(e.target.files)
            e.target.value = ''
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => input.current?.click()}
        >
          {t('files.choose')}
        </Button>
        <p className="text-xs text-muted">{t('files.rules')}</p>
      </div>
      {problems.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-danger">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <ul className="flex flex-col gap-1.5" aria-label={t('files.chosen')}>
          {files.map((f) => (
            <li
              key={`${f.name}-${f.size}`}
              className="flex items-center justify-between gap-2 rounded-md bg-sunken px-3 py-2 text-sm"
            >
              <span className="min-w-0 break-all">{f.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 sm:min-h-8"
                onClick={() => onChange(files.filter((x) => x !== f))}
              >
                <X aria-hidden="true" />
                {t('files.remove')}
                <span className="sr-only"> {f.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
