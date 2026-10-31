import { useTranslation } from 'react-i18next'
import { useEmployee, useLookups } from '@/api/queries'
import type { LookupItem, Lookups, ProcessItem } from '@/api/types'
import { DefinitionList } from '@/components/DefinitionList'
import { DiffTable, type DiffRow } from '@/components/DiffTable'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate } from '@/lib/format'
import { parseIsoDate } from '@/lib/dates'
import { BankSummary, CompChangeSummary, RequisitionSummary } from '@/features/pay/summaries'
import { LoaSummary, TimeOffSummary, TimesheetSummary } from '@/features/absence/summaries'
import { asPayload, pickNumber, pickString, pick } from './payload'

const date = (s: string | null) => (s ? formatDate(parseIsoDate(s.slice(0, 10))) : '')

function nameOf(list: LookupItem[] | undefined, id: number | null) {
  return id === null ? '' : (list?.find((i) => i.id === id)?.name ?? `#${id}`)
}

function ManagerName({ id }: { id: number | null }) {
  const q = useEmployee(id)
  if (id === null) return null
  return <>{q.data?.card.displayName ?? (q.isPending ? '...' : `#${id}`)}</>
}

/** Before/after rows for a job change. `current` comes from the subject's profile. */
function ChangeJobSummary({ process, payload, lookups }: Props & { lookups?: Lookups }) {
  const { t } = useTranslation('inbox')
  const subject = useEmployee(process.subjectEmployeeId)
  const job = subject.data?.job ?? null
  const card = subject.data?.card
  const reason = pickString(payload, 'reasonCode')
  const positionId = pickNumber(payload, 'positionId')
  const orgId = pickNumber(payload, 'supervisoryOrgId')
  const managerId = pickNumber(payload, 'managerId')
  const costId = pickNumber(payload, 'costCenterId')
  const locId = pickNumber(payload, 'locationId')
  const fte = pickNumber(payload, 'fte')

  const rows: DiffRow[] = []
  if (positionId !== null)
    rows.push({
      label: t('field.position'),
      current: card?.jobTitle,
      proposed: lookups?.positions.find((p) => p.id === positionId)?.title ?? `#${positionId}`,
    })
  if (orgId !== null)
    rows.push({
      label: t('field.org'),
      current: card?.orgName,
      proposed: nameOf(lookups?.orgs, orgId),
    })
  if (managerId !== null)
    rows.push({
      label: t('field.manager'),
      current: card?.managerName,
      proposed: <ManagerName id={managerId} />,
    })
  if (costId !== null)
    rows.push({
      label: t('field.costCenter'),
      current: job?.costCenterName,
      proposed: nameOf(lookups?.costCenters, costId),
    })
  if (locId !== null)
    rows.push({
      label: t('field.location'),
      current: card?.locationName,
      proposed: nameOf(lookups?.locations, locId),
    })
  if (fte !== null) rows.push({ label: t('field.fte'), current: job?.fte, proposed: fte })

  return (
    <div className="flex flex-col gap-3">
      <DefinitionList
        items={[
          { label: t('field.effectiveDate'), value: date(process.effectiveDate) },
          {
            label: t('field.reason'),
            value: reason ? t(`reason.${reason}`, { defaultValue: reason }) : '',
          },
        ]}
      />
      {subject.isPending ? <Skeleton className="h-16 w-full" /> : <DiffTable rows={rows} />}
    </div>
  )
}

interface Props {
  process: ProcessItem
  payload: ReturnType<typeof asPayload>
}

/** Renders a process payload nicely, per definition key (hcm.*, time.timesheet, absence.*). */
export function ProcessSummary({
  process,
  payload: raw,
}: {
  process: ProcessItem
  payload: unknown
}) {
  const { t } = useTranslation('inbox')
  const lookups = useLookups()
  const payload = asPayload(raw)

  switch (process.definitionKey) {
    case 'hcm.hire': {
      const positionId = pickNumber(payload, 'positionId')
      const pref = pickString(payload, 'preferredName')
      return (
        <DefinitionList
          items={[
            {
              label: t('field.name'),
              value:
                `${pickString(payload, 'legalFirstName') ?? ''} ${pickString(payload, 'legalLastName') ?? ''}`.trim() +
                (pref ? ` (${pref})` : ''),
            },
            { label: t('field.birthDate'), value: date(pickString(payload, 'birthDate')) },
            { label: t('field.hireDate'), value: date(pickString(payload, 'hireDate')) },
            {
              label: t('field.position'),
              value:
                lookups.data?.positions.find((p) => p.id === positionId)?.title ??
                (positionId ? `#${positionId}` : ''),
            },
            {
              label: t('field.org'),
              value: nameOf(lookups.data?.orgs, pickNumber(payload, 'supervisoryOrgId')),
            },
            {
              label: t('field.manager'),
              value: <ManagerName id={pickNumber(payload, 'managerId')} />,
            },
            {
              label: t('field.costCenter'),
              value: nameOf(lookups.data?.costCenters, pickNumber(payload, 'costCenterId')),
            },
            {
              label: t('field.location'),
              value: nameOf(lookups.data?.locations, pickNumber(payload, 'locationId')),
            },
            { label: t('field.workerType'), value: String(pick(payload, 'workerType') ?? '') },
            { label: t('field.fte'), value: String(pick(payload, 'fte') ?? '') },
          ]}
        />
      )
    }
    case 'hcm.change_job':
      return <ChangeJobSummary process={process} payload={payload} lookups={lookups.data} />
    case 'hcm.terminate': {
      const reason = pickString(payload, 'reasonCode')
      return (
        <DefinitionList
          items={[
            {
              label: t('field.terminationDate'),
              value: date(pickString(payload, 'terminationDate')),
            },
            {
              label: t('field.reason'),
              value: reason ? t(`reason.${reason}`, { defaultValue: reason }) : '',
            },
          ]}
        />
      )
    }
    case 'payroll.bank_account':
      return <BankSummary payload={raw} />
    case 'comp.change':
      return <CompChangeSummary payload={raw} />
    case 'recruiting.requisition':
      return <RequisitionSummary payload={raw} />
    case 'time.timesheet':
      return <TimesheetSummary payload={raw} />
    case 'absence.time_off':
      return <TimeOffSummary payload={raw} />
    case 'absence.loa':
      return <LoaSummary payload={raw} processId={process.id} />
    default:
      return (
        <pre className="max-h-48 overflow-auto rounded-md bg-sunken p-3 text-xs">
          {JSON.stringify(raw, null, 2)}
        </pre>
      )
  }
}
