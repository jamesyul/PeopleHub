import { useState } from 'react'
import { ArrowRightLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useReports } from '@/api/queries'
import type { EmployeeCard } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useMeContext } from '@/lib/auth/useMe'
import { ChangeJobForm } from '@/features/hr/ChangeJobForm'

export function TeamPage() {
  const { t } = useTranslation('people')
  const { data: me } = useMeContext()
  const query = useReports(me?.employee.id, true)
  const [target, setTarget] = useState<EmployeeCard | null>(null)

  return (
    <>
      <PageHeader title={t('team.title')} description={t('team.description')} />
      <QueryBoundary
        query={query}
        isEmpty={(r) => r.length === 0}
        emptyTitle={t('team.empty')}
        emptyText={t('team.emptyText')}
      >
        {(rows) => (
          <DataTable
            caption={t('team.title')}
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                header: t('col.name'),
                cell: (r) => <PersonChip id={r.id} name={r.displayName} subtitle={r.jobTitle} />,
              },
              { header: t('col.org'), cell: (r) => r.orgName },
              {
                header: t('col.relation'),
                cell: (r) =>
                  r.managerId === me?.employee.id ? (
                    <Badge variant="brand">{t('team.direct')}</Badge>
                  ) : (
                    <Badge>{t('team.indirect')}</Badge>
                  ),
              },
              { header: t('col.status'), cell: (r) => <StatusBadge status={r.status} /> },
              {
                header: t('form.actions'),
                cell: (r) => (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={r.status !== 'Active'}
                    onClick={() => setTarget(r)}
                  >
                    <ArrowRightLeft aria-hidden="true" />
                    {t('team.requestChange')}
                  </Button>
                ),
              },
            ]}
          />
        )}
      </QueryBoundary>
      <Dialog open={target !== null} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('team.requestChange')}</DialogTitle>
            <DialogDescription>{t('team.requestHint')}</DialogDescription>
          </DialogHeader>
          {target && <ChangeJobForm employeeId={target.id} onDone={() => setTarget(null)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}
