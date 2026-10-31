import { useTranslation } from 'react-i18next'
import type { BpEvent } from '@/api/types'
import { formatDate } from '@/lib/format'
import { asPayload, pickString } from './payload'

/** Process history, oldest first. Comments live in the event data when the action had one. */
export function EventTimeline({ events }: { events: BpEvent[] }) {
  const { t } = useTranslation('inbox')
  return (
    <ol className="relative flex flex-col gap-4 border-l-2 border-line pl-5">
      {events.map((e, i) => {
        const comment = pickString(asPayload(e.data), 'comment')
        return (
          <li key={`${e.type}-${e.at}-${i}`} className="relative">
            <span
              aria-hidden="true"
              className="absolute top-1.5 -left-[1.6rem] size-3 rounded-full border-2 border-surface bg-brand"
            />
            <p className="text-sm font-semibold">
              {t(`event.${e.type}`, { defaultValue: e.type })}
            </p>
            <p className="text-xs text-muted">
              {[e.actorName, formatDate(e.at, { dateStyle: 'medium', timeStyle: 'short' })]
                .filter(Boolean)
                .join(' - ')}
            </p>
            {comment && (
              <blockquote className="mt-1 border-l-2 border-accent pl-2 text-sm">
                {comment}
              </blockquote>
            )}
          </li>
        )
      })}
    </ol>
  )
}
