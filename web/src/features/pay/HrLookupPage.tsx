import { useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { EmployeeCard } from '@/api/types'
import { EmployeePicker } from '@/components/EmployeePicker'
import { FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useCan } from '@/lib/permissions'
import { LoggedNotice } from './HrCompensationPage'

/** HR entry point: pick a person, then open their compensation or payslips (both reads are logged). */
export function HrLookupPage() {
  const { t } = useTranslation('pay')
  const can = useCan()
  const [person, setPerson] = useState<EmployeeCard | null>(null)
  return (
    <>
      <PageHeader title={t('hr.lookupTitle')} description={t('hr.lookupDescription')} />
      <LoggedNotice />
      <Card className="max-w-xl">
        <FormField label={t('hr.person')}>
          <EmployeePicker value={person} onChange={setPerson} />
        </FormField>
        {person && (
          <div className="flex flex-wrap gap-2">
            {can('comp.view') && (
              <Button asChild>
                <Link to={`/hr/compensation/${person.id}`}>{t('hr.compOf')}</Link>
              </Button>
            )}
            {can('pay.view') && (
              <Button asChild variant="outline">
                <Link to={`/hr/payroll/${person.id}`}>{t('hr.payslipsOf')}</Link>
              </Button>
            )}
          </div>
        )}
      </Card>
    </>
  )
}
