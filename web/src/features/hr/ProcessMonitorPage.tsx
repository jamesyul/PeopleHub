import { useState } from 'react'
import { Eye, UserCog } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useProcessDetail, useProcesses, useReassignTask } from '@/api/queries'
import type { EmployeeCard, InstanceStatus } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { EmployeePicker } from '@/components/EmployeePicker'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { formatDate } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useApiError } from '@/lib/useApiError'
import { ProcessDrawer } from '@/features/inbox/ProcessDrawer'

const STATUSES: InstanceStatus[] = ['InProgress', 'Completed', 'Denied', 'Cancelled']

function ReassignDialog({ processId, onClose }: { processId: number; onClose: () => void }) {
  const { t } = useTranslation('hr')
  const { message } = useApiError()
  const detail = useProcessDetail(processId)
  const reassign = useReassignTask()
  const [person, setPerson] = useState<EmployeeCard | null>(null)
  const pending = detail.data?.tasks.filter((x) => x.status === 'Pending') ?? []

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('monitor.reassign')}</DialogTitle>
          <DialogDescription>{t('monitor.reassignHint')}</DialogDescription>
        </DialogHeader>
        <QueryBoundary query={detail} rows={2}>
          {() =>
            pending.length === 0 ? (
              <p className="text-sm text-muted">{t('monitor.noPending')}</p>
            ) : (
              <FormField label={t('monitor.newAssignee')}>
                <EmployeePicker value={person} onChange={setPerson} />
              </FormField>
            )
          }
        </QueryBoundary>
        {reassign.isError && <FormError>{message(reassign.error)}</FormError>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('form.cancel')}
          </Button>
          <Button
            disabled={!person || pending.length === 0 || reassign.isPending}
            onClick={() =>
              person &&
              pending[0] &&
              reassign.mutate(
                { id: pending[0].id, employeeId: person.id },
                {
                  onSuccess: () => {
                    toast.success(t('monitor.reassigned'))
                    onClose()
                  },
                },
              )
            }
          >
            {t('monitor.reassign')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** All in-scope processes (mine=false): status filter, detail drawer (with cancel), reassign. */
export function ProcessMonitorPage() {
  const { t } = useTranslation('hr')
  const loc = useLocalized()
  const [status, setStatus] = useState<InstanceStatus | ''>('')
  const query = useProcesses(false, status || undefined)
  const [open, setOpen] = useState<number | null>(null)
  const [reassigning, setReassigning] = useState<number | null>(null)

  return (
    <>
      <PageHeader title={t('processes.title')} description={t('monitor.description')} />
      <div className="mb-4 max-w-xs">
        <FormField label={t('monitor.status')}>
          <Select value={status} onChange={(e) => setStatus(e.target.value as InstanceStatus | '')}>
            <option value="">{t('monitor.all')}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}`, { ns: 'common' })}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <QueryBoundary query={query} isEmpty={(d) => d.length === 0} emptyTitle={t('monitor.empty')}>
        {(rows) => (
          <DataTable
            caption={t('processes.title')}
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                header: t('monitor.process'),
                cell: (r) => loc(r.definitionNameEn, r.definitionNameEs),
              },
              {
                header: t('monitor.subject'),
                cell: (r) => <PersonChip id={r.subjectEmployeeId} name={r.subjectName} size="sm" />,
              },
              { header: t('monitor.initiator'), cell: (r) => r.initiatorName },
              { header: t('monitor.started'), cell: (r) => formatDate(r.startedAt) },
              { header: t('monitor.status'), cell: (r) => <StatusBadge status={r.status} /> },
              {
                header: t('form.actions'),
                cell: (r) => (
                  <span className="flex flex-wrap gap-1">
                    <Button size="sm" variant="outline" onClick={() => setOpen(r.id)}>
                      <Eye aria-hidden="true" />
                      {t('monitor.view')}
                    </Button>
                    {r.status === 'InProgress' && (
                      <Button size="sm" variant="outline" onClick={() => setReassigning(r.id)}>
                        <UserCog aria-hidden="true" />
                        {t('monitor.reassign')}
                      </Button>
                    )}
                  </span>
                ),
              },
            ]}
          />
        )}
      </QueryBoundary>
      <ProcessDrawer processId={open} onClose={() => setOpen(null)} />
      {reassigning !== null && (
        <ReassignDialog processId={reassigning} onClose={() => setReassigning(null)} />
      )}
    </>
  )
}
