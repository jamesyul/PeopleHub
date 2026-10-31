import { Link, useParams } from 'react-router'
import { Landmark, Banknote } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useEmployee } from '@/api/queries'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { useCan } from '@/lib/permissions'
import { LoggedNotice } from './HrCompensationPage'
import { PayslipTable } from './PayslipTable'

export function PayslipsPage() {
  const { t } = useTranslation('pay')
  return (
    <>
      <PageHeader
        title={t('payslips.title')}
        description={t('payslips.description')}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/pay/bank">
                <Landmark aria-hidden="true" />
                {t('nav.bank')}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/compensation">
                <Banknote aria-hidden="true" />
                {t('nav.comp')}
              </Link>
            </Button>
          </>
        }
      />
      <PayslipTable />
    </>
  )
}

/** HR: payslips of one person. Every read is logged by the API. */
export function HrPayrollPage() {
  const { t } = useTranslation('pay')
  const id = Number(useParams().id)
  const can = useCan()
  const person = useEmployee(id)
  const name = person.data?.card.displayName ?? `#${id}`
  return (
    <>
      <PageHeader
        title={t('hr.payrollTitle', { name })}
        description={t('hr.payrollDescription')}
        actions={
          can('comp.view') && (
            <Button asChild variant="outline">
              <Link to={`/hr/compensation/${id}`}>{t('hr.compOf')}</Link>
            </Button>
          )
        }
      />
      <LoggedNotice />
      <PayslipTable employeeId={id} />
    </>
  )
}
