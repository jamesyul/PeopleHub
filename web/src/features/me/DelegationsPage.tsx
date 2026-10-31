import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useBpDefinitions, useDelegationMutations, useDelegations } from '@/api/queries'
import type { Delegation, EmployeeCard } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { EmployeePicker } from '@/components/EmployeePicker'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { useMeContext } from '@/lib/auth/useMe'
import { parseIsoDate, toIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useApiError } from '@/lib/useApiError'

function CreateDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('me')
  const loc = useLocalized()
  const { message } = useApiError()
  const { data: me } = useMeContext()
  const defs = useBpDefinitions()
  const { create } = useDelegationMutations()
  const [delegate, setDelegate] = useState<EmployeeCard | null>(null)
  const [from, setFrom] = useState(toIsoDate())
  const [to, setTo] = useState('')
  const [definitionKey, setDefinitionKey] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!delegate) errs.delegate = t('form.required')
    if (!from) errs.from = t('form.required')
    if (!to) errs.to = t('form.required')
    else if (from && to < from) errs.to = t('delegations.toBeforeFrom')
    setErrors(errs)
    if (Object.keys(errs).length || !delegate) return
    create.mutate(
      { delegateId: delegate.id, fromDate: from, toDate: to, definitionKey: definitionKey || null },
      {
        onSuccess: () => {
          toast.success(t('delegations.created'))
          onClose()
        },
      },
    )
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t('delegations.new')}</DialogTitle>
            <DialogDescription>{t('delegations.newHint')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('delegations.delegate')} error={errors.delegate}>
            <EmployeePicker
              value={delegate}
              onChange={setDelegate}
              excludeIds={me ? [me.employee.id] : []}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('delegations.from')} error={errors.from}>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </FormField>
            <FormField label={t('delegations.to')} error={errors.to}>
              <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </FormField>
          </div>
          <FormField label={t('delegations.scope')}>
            <Select value={definitionKey} onChange={(e) => setDefinitionKey(e.target.value)}>
              <option value="">{t('delegations.allProcesses')}</option>
              {defs.data?.map((d) => (
                <option key={d.key} value={d.key}>
                  {loc(d.nameEn, d.nameEs)}
                </option>
              ))}
            </Select>
          </FormField>
          {create.isError && <FormError>{message(create.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {t('delegations.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DelegationsPage() {
  const { t } = useTranslation('me')
  const loc = useLocalized()
  const { notify } = useApiError()
  const { data: me } = useMeContext()
  const defs = useBpDefinitions()
  const query = useDelegations()
  const { remove } = useDelegationMutations()
  const [creating, setCreating] = useState(false)
  const [ending, setEnding] = useState<Delegation | null>(null)
  const day = (s: string) => formatDate(parseIsoDate(s))

  return (
    <>
      <PageHeader
        title={t('delegations.title')}
        description={t('delegations.description')}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            {t('delegations.new')}
          </Button>
        }
      />
      <QueryBoundary
        query={query}
        isEmpty={(r) => r.length === 0}
        emptyTitle={t('delegations.empty')}
        emptyText={t('delegations.emptyText')}
      >
        {(rows) => (
          <DataTable
            caption={t('delegations.title')}
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                header: t('delegations.direction'),
                cell: (r) =>
                  r.delegatorId === me?.employee.id ? t('delegations.byMe') : t('delegations.toMe'),
              },
              { header: t('delegations.delegator'), cell: (r) => r.delegatorName },
              { header: t('delegations.delegate'), cell: (r) => r.delegateName },
              {
                header: t('delegations.period'),
                cell: (r) => `${day(r.fromDate)} - ${day(r.toDate)}`,
              },
              {
                header: t('delegations.scope'),
                cell: (r) => {
                  const d = defs.data?.find((x) => x.key === r.definitionKey)
                  return r.definitionKey
                    ? d
                      ? loc(d.nameEn, d.nameEs)
                      : r.definitionKey
                    : t('delegations.allProcesses')
                },
              },
              {
                header: t('delegations.state'),
                cell: (r) => (
                  <Badge variant={r.isActive ? 'success' : 'neutral'}>
                    {r.isActive ? t('delegations.active') : t('delegations.inactive')}
                  </Badge>
                ),
              },
              {
                header: t('form.actions'),
                cell: (r) =>
                  r.delegatorId === me?.employee.id ? (
                    <Button size="sm" variant="ghost" onClick={() => setEnding(r)}>
                      <Trash2 aria-hidden="true" />
                      {t('delegations.end')}
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </QueryBoundary>
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
      <Dialog open={ending !== null} onOpenChange={(o) => !o && setEnding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('delegations.endTitle')}</DialogTitle>
            <DialogDescription>
              {t('delegations.endText', { name: ending?.delegateName ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEnding(null)}>
              {t('form.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() =>
                ending &&
                remove.mutate(ending.id, {
                  onSuccess: () => {
                    toast.success(t('delegations.ended'))
                    setEnding(null)
                  },
                  onError: notify,
                })
              }
            >
              {t('delegations.end')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
