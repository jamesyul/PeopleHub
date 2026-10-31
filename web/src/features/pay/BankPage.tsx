import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Clock, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useBankAccounts, usePayMutations } from '@/api/queries'
import type { BankAccount, BankAccounts } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/sonner'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { isValidIban, normalizeIban } from '@/lib/iban'
import { useApiError } from '@/lib/useApiError'

const day = (s: string | null) => (s ? formatDate(parseIsoDate(s)) : '-')

function AccountCard({ title, account }: { title: string; account: BankAccount | null }) {
  const { t } = useTranslation('pay')
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {account && <Badge>{t(`bankStatus.${account.status}`)}</Badge>}
      </CardHeader>
      {account ? (
        <dl className="grid gap-1 text-sm">
          <dt className="sr-only">{t('bank.iban')}</dt>
          <dd className="text-xl font-bold tracking-wide tabular-nums">{account.maskedIban}</dd>
          <dt className="sr-only">{t('bank.bankName')}</dt>
          <dd>{account.bankName}</dd>
          <dt className="sr-only">{t('bank.holder')}</dt>
          <dd className="text-muted">{account.accountHolder}</dd>
          {account.validFrom && (
            <>
              <dt className="sr-only">{t('bank.validFrom')}</dt>
              <dd className="text-muted">{t('bank.since', { date: day(account.validFrom) })}</dd>
            </>
          )}
        </dl>
      ) : (
        <CardDescription>{t('bank.none')}</CardDescription>
      )}
    </Card>
  )
}

type Errors = Partial<Record<'bank' | 'holder' | 'iban', string>>

function ChangeForm({ locked }: { locked: boolean }) {
  const { t } = useTranslation('pay')
  const { message } = useApiError()
  const { changeBank } = usePayMutations()
  const [bank, setBank] = useState('')
  const [holder, setHolder] = useState('')
  const [iban, setIban] = useState('')
  const [errors, setErrors] = useState<Errors>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Errors = {}
    if (!bank.trim()) errs.bank = t('form.required')
    if (!holder.trim()) errs.holder = t('form.required')
    if (!iban.trim()) errs.iban = t('form.required')
    else if (!isValidIban(iban)) errs.iban = t('bank.ibanInvalid')
    setErrors(errs)
    if (Object.keys(errs).length) return
    changeBank.mutate(
      { bankName: bank.trim(), accountHolder: holder.trim(), iban: normalizeIban(iban) },
      {
        onSuccess: () => {
          toast.success(t('bank.requested'))
          setBank('')
          setHolder('')
          setIban('')
        },
      },
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('bank.changeTitle')}</CardTitle>
      </CardHeader>
      <CardDescription>{t('bank.changeHint')}</CardDescription>
      {locked && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning-soft-fg"
        >
          <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t('bank.pendingLock')}
        </p>
      )}
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormField label={t('bank.bankName')} error={errors.bank}>
          <Input
            value={bank}
            maxLength={80}
            disabled={locked}
            onChange={(e) => setBank(e.target.value)}
          />
        </FormField>
        <FormField label={t('bank.holder')} error={errors.holder}>
          <Input
            value={holder}
            maxLength={100}
            disabled={locked}
            onChange={(e) => setHolder(e.target.value)}
          />
        </FormField>
        <FormField label={t('bank.iban')} error={errors.iban} hint={t('bank.ibanHint')}>
          <Input
            value={iban}
            maxLength={42}
            autoComplete="off"
            disabled={locked}
            onChange={(e) => setIban(e.target.value)}
          />
        </FormField>
        {changeBank.isError && <FormError>{message(changeBank.error)}</FormError>}
        <div>
          <Button type="submit" className="min-h-11" disabled={locked || changeBank.isPending}>
            {t('bank.request')}
          </Button>
        </div>
      </form>
    </Card>
  )
}

function BankBody({ data }: { data: BankAccounts }) {
  const { t } = useTranslation('pay')
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-2">
        <AccountCard title={t('bank.current')} account={data.active} />
        <AccountCard title={t('bank.pending')} account={data.pending} />
      </div>
      <ChangeForm locked={data.pending !== null} />
      <section aria-labelledby="bank-history" className="flex flex-col gap-3">
        <h2 id="bank-history" className="text-lg font-semibold">
          {t('bank.history')}
        </h2>
        {data.history.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong bg-surface p-6 text-center text-muted">
            {t('bank.historyEmpty')}
          </p>
        ) : (
          <DataTable
            caption={t('bank.history')}
            rows={data.history}
            rowKey={(a) => a.id}
            columns={[
              {
                header: t('bank.iban'),
                cell: (a) => <span className="tabular-nums">{a.maskedIban}</span>,
              },
              { header: t('bank.bankName'), cell: (a) => a.bankName },
              {
                header: t('bank.status'),
                cell: (a) => <Badge>{t(`bankStatus.${a.status}`)}</Badge>,
              },
              { header: t('bank.validFrom'), cell: (a) => day(a.validFrom) },
              { header: t('bank.validTo'), cell: (a) => day(a.validTo) },
            ]}
          />
        )}
      </section>
    </div>
  )
}

export function BankPage() {
  const { t } = useTranslation('pay')
  const query = useBankAccounts()
  return (
    <>
      <PageHeader
        title={t('bank.title')}
        description={t('bank.description')}
        actions={
          <Button asChild variant="outline">
            <Link to="/pay">
              <Wallet aria-hidden="true" />
              {t('nav.payslips')}
            </Link>
          </Button>
        }
      />
      <QueryBoundary query={query} rows={3}>
        {(d) => <BankBody data={d} />}
      </QueryBoundary>
    </>
  )
}
