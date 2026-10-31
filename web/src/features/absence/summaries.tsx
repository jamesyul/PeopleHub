import { useTranslation } from 'react-i18next'
import { useLeaves } from '@/api/queries'
import { DefinitionList } from '@/components/DefinitionList'
import { asPayload, pickNumber, pickString, pick } from '@/features/inbox/payload'
import { parseIsoDate } from '@/lib/dates'
import { formatDate, formatNumber } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useCan } from '@/lib/permissions'
import { formatMinutes } from '@/lib/time'
import { AttachmentList } from './AttachmentList'

const date = (s: string | null) => (s ? formatDate(parseIsoDate(s.slice(0, 10))) : '')

/** "Nov 3 - Nov 7" (+ half-day marks) from a time off payload. */
export function payloadRange(payload: ReturnType<typeof asPayload>): string {
  const start = pickString(payload, 'startDate')
  const end = pickString(payload, 'endDate')
  if (!start) return ''
  return !end || end === start ? date(start) : `${date(start)} - ${date(end)}`
}

/** Payload of absence.time_off: type, dates, half days, days, balance after. */
export function TimeOffSummary({ payload: raw }: { payload: unknown }) {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  const payload = asPayload(raw)
  const days = pickNumber(payload, 'days')
  const after = pickNumber(payload, 'balanceAfter')
  const halves = [
    pick(payload, 'startHalf') === true && t('request.startHalfShort'),
    pick(payload, 'endHalf') === true && t('request.endHalfShort'),
  ].filter(Boolean)
  return (
    <DefinitionList
      items={[
        {
          label: t('summary.type'),
          value: loc(pickString(payload, 'nameEn'), pickString(payload, 'nameEs')),
        },
        { label: t('summary.dates'), value: payloadRange(payload) },
        { label: t('summary.halfDays'), value: halves.join(', ') },
        { label: t('summary.days'), value: days === null ? '' : formatNumber(days) },
        {
          label: t('summary.balanceAfter'),
          value: after === null ? '' : formatNumber(after, { maximumFractionDigits: 1 }),
        },
        { label: t('summary.comment'), value: pickString(payload, 'comment') ?? '' },
      ]}
    />
  )
}

/** Payload of absence.loa; the files of the leave are listed below when the viewer may see them. */
export function LoaSummary({ payload: raw, processId }: { payload: unknown; processId: number }) {
  const { t } = useTranslation('absence')
  const loc = useLocalized()
  const payload = asPayload(raw)
  // The task carries the process, not the leave: HR finds the leave by its process id.
  const can = useCan()
  const leaves = useLeaves(can('absence.manage'))
  const leave = leaves.data?.find((l) => l.processId === processId)
  return (
    <div className="flex flex-col gap-3">
      <DefinitionList
        items={[
          {
            label: t('summary.type'),
            value: loc(pickString(payload, 'nameEn'), pickString(payload, 'nameEs')),
          },
          { label: t('summary.start'), value: date(pickString(payload, 'startDate')) },
          { label: t('summary.expectedEnd'), value: date(pickString(payload, 'expectedEndDate')) },
          { label: t('summary.reason'), value: pickString(payload, 'reason') ?? '' },
          {
            label: t('summary.requiresFile'),
            value:
              pick(payload, 'requiresAttachment') === true ? t('summary.yes') : t('summary.no'),
          },
        ]}
      />
      {leave && (
        <div className="flex flex-col gap-1.5">
          <h4 className="text-xs font-bold text-muted uppercase">{t('files.title')}</h4>
          {leave.attachments.length > 0 ? (
            <AttachmentList attachments={leave.attachments} />
          ) : (
            <p className="text-sm text-muted">{t('summary.noFiles')}</p>
          )}
        </div>
      )}
    </div>
  )
}

/** Payload of time.timesheet: the week and the submitted total. */
export function TimesheetSummary({ payload: raw }: { payload: unknown }) {
  const { t } = useTranslation('time')
  const payload = asPayload(raw)
  const week = pickString(payload, 'weekStart')
  const total = pickNumber(payload, 'totalMinutes')
  return (
    <DefinitionList
      items={[
        { label: t('summary.week'), value: date(week) },
        { label: t('summary.total'), value: total === null ? '' : formatMinutes(total) },
      ]}
    />
  )
}
