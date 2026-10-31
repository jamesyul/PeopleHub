import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DefinitionList } from '@/components/DefinitionList'
import { Button } from '@/components/ui/button'
import { asPayload, pickNumber, pickString, pick } from '@/features/inbox/payload'
import { parseIsoDate } from '@/lib/dates'
import { formatCurrency, formatDate, formatNumber } from '@/lib/format'
import { formatIban, maskIban } from '@/lib/iban'

/** Percentage change from `before` to `after`; null when there is no base to compare with. */
export function percentChange(before: number | null, after: number | null): number | null {
  if (before === null || after === null || before === 0) return null
  return ((after - before) / before) * 100
}

/** IBAN with a reveal toggle: masked by default, in an element that announces the change politely. */
export function MaskedIban({ iban }: { iban: string }) {
  const { t } = useTranslation('pay')
  const [shown, setShown] = useState(false)
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-mono tabular-nums" aria-live="polite">
        {shown ? formatIban(iban) : maskIban(iban)}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 sm:min-h-8"
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
      >
        {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        {shown ? t('summary.hide') : t('summary.reveal')}
        <span className="sr-only"> {t('bank.iban')}</span>
      </Button>
    </span>
  )
}

/** Payload of payroll.bank_account. */
export function BankSummary({ payload: raw }: { payload: unknown }) {
  const { t } = useTranslation('pay')
  const p = asPayload(raw)
  const iban = pickString(p, 'iban')
  return (
    <DefinitionList
      items={[
        { label: t('bank.bankName'), value: pickString(p, 'bankName') ?? '' },
        { label: t('bank.holder'), value: pickString(p, 'accountHolder') ?? '' },
        { label: t('bank.iban'), value: iban ? <MaskedIban iban={iban} /> : '' },
      ]}
    />
  )
}

/** Payload of comp.change: before / after salary, % change, grade. */
export function CompChangeSummary({ payload: raw }: { payload: unknown }) {
  const { t } = useTranslation('pay')
  const p = asPayload(raw)
  const before = pickNumber(p, 'currentBaseSalary')
  const after = pickNumber(p, 'baseSalary')
  const currency = pickString(p, 'currency') ?? 'EUR'
  const pct = percentChange(before, after)
  const reason = pickString(p, 'reasonCode')
  const money = (n: number | null) => (n === null ? '-' : formatCurrency(n, currency))
  const effective = pickString(p, 'effectiveDate')
  return (
    <DefinitionList
      items={[
        { label: t('summary.currentSalary'), value: money(before) },
        { label: t('summary.newSalary'), value: <strong>{money(after)}</strong> },
        {
          label: t('summary.change'),
          value:
            pct === null
              ? ''
              : `${pct > 0 ? '+' : ''}${formatNumber(pct, { maximumFractionDigits: 1 })} %`,
        },
        {
          label: t('summary.grade'),
          value: [pickString(p, 'currentGrade'), pickString(p, 'grade')]
            .filter(Boolean)
            .join(' -> '),
        },
        {
          label: t('summary.reason'),
          value: reason ? t(`reason.${reason}`, { defaultValue: reason }) : '',
        },
        {
          label: t('summary.effective'),
          value: effective ? formatDate(parseIsoDate(effective.slice(0, 10))) : '',
        },
      ]}
    />
  )
}

/** Payload of recruiting.requisition. */
export function RequisitionSummary({ payload: raw }: { payload: unknown }) {
  const { t } = useTranslation('recruiting')
  const p = asPayload(raw)
  const closing = pickString(p, 'closingDate')
  return (
    <DefinitionList
      items={[
        { label: t('req.position'), value: pickString(p, 'positionTitle') ?? '' },
        { label: t('req.openings'), value: String(pickNumber(p, 'openings') ?? '') },
        {
          label: t('req.internal'),
          value: pick(p, 'isInternalPosting') === true ? t('summary.yes') : t('summary.no'),
        },
        {
          label: t('req.closing'),
          value: closing ? formatDate(parseIsoDate(closing.slice(0, 10))) : '',
        },
        { label: t('req.descriptionLabel'), value: pickString(p, 'description') ?? '' },
      ]}
    />
  )
}
