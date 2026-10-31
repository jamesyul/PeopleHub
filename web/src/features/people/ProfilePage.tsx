import { useState } from 'react'
import { History as HistoryIcon, Mail, MapPin, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { useEmployee } from '@/api/queries'
import { FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryBoundary } from '@/components/QueryBoundary'
import { StatusBadge } from '@/components/StatusBadge'
import { Avatar, AvatarFallback, initials } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMeContext } from '@/lib/auth/useMe'
import { parseIsoDate, toIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { DependentsTab, HistoryTab, JobTab, PersonalTab, ProfileActions } from './ProfileTabs'

/** Shared by /me and /people/:id. What each tab shows is decided by the API capabilities (`can`). */
export function ProfileView({ id, own }: { id: number; own: boolean }) {
  const { t } = useTranslation('people')
  const [asOf, setAsOf] = useState('')
  const query = useEmployee(id, asOf || undefined)
  const today = toIsoDate()

  return (
    <QueryBoundary query={query} rows={5}>
      {(detail) => {
        const { card, can } = detail
        const showDependents = own || can.viewPrivate
        return (
          <>
            <PageHeader
              title={own ? t('me.title') : card.displayName}
              actions={<ProfileActions detail={detail} />}
            />
            <div className="flex flex-col gap-6">
              <Card>
                <div className="flex flex-wrap items-center gap-4">
                  <Avatar className="size-20">
                    <AvatarFallback className="text-2xl">
                      {initials(card.displayName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-xl font-bold">{card.displayName}</p>
                    <p className="text-muted">{card.jobTitle}</p>
                    <ul className="mt-1 flex flex-col gap-1 text-sm text-muted sm:flex-row sm:flex-wrap sm:gap-x-4">
                      {card.orgName && <li>{card.orgName}</li>}
                      {card.locationName && (
                        <li className="flex items-center gap-1">
                          <MapPin className="size-3.5" aria-hidden="true" />
                          {card.locationName}
                        </li>
                      )}
                      <li className="flex items-center gap-1 break-all">
                        <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                        <a href={`mailto:${card.workEmail}`} className="hover:underline">
                          {card.workEmail}
                        </a>
                      </li>
                      {card.managerId && (
                        <li>
                          {t('profile.manager')}:{' '}
                          <Link
                            to={`/people/${card.managerId}`}
                            className="font-semibold hover:underline"
                          >
                            {card.managerName}
                          </Link>
                        </li>
                      )}
                    </ul>
                  </div>
                  <StatusBadge status={card.status} />
                </div>
              </Card>

              {can.viewJob && (
                <div className="flex flex-wrap items-end gap-3">
                  <div className="w-full max-w-56">
                    <FormField label={t('asOf.label')} hint={t('asOf.hint')}>
                      <Input
                        type="date"
                        value={asOf}
                        max={undefined}
                        onChange={(e) => setAsOf(e.target.value)}
                      />
                    </FormField>
                  </div>
                  {asOf && (
                    <Button variant="ghost" onClick={() => setAsOf('')}>
                      <RotateCcw aria-hidden="true" />
                      {t('asOf.reset')}
                    </Button>
                  )}
                </div>
              )}
              {asOf && asOf !== today && (
                <p
                  role="status"
                  className="flex items-center gap-2 rounded-md bg-info-soft p-3 text-sm text-info-soft-fg"
                >
                  <HistoryIcon className="size-4" aria-hidden="true" />
                  {t('asOf.banner', { date: formatDate(parseIsoDate(asOf)) })}
                </p>
              )}

              <Tabs defaultValue={can.viewJob ? 'job' : 'personal'}>
                <TabsList aria-label={t('profile.tabs')}>
                  {can.viewJob && <TabsTrigger value="job">{t('tab.job')}</TabsTrigger>}
                  {can.viewPrivate && (
                    <TabsTrigger value="personal">{t('tab.personal')}</TabsTrigger>
                  )}
                  {showDependents && (
                    <TabsTrigger value="dependents">{t('tab.dependents')}</TabsTrigger>
                  )}
                  {can.viewJob && <TabsTrigger value="history">{t('tab.history')}</TabsTrigger>}
                </TabsList>
                {can.viewJob && (
                  <TabsContent value="job">
                    <JobTab detail={detail} />
                  </TabsContent>
                )}
                {can.viewPrivate && (
                  <TabsContent value="personal">
                    <PersonalTab detail={detail} />
                  </TabsContent>
                )}
                {showDependents && (
                  <TabsContent value="dependents">
                    <DependentsTab employeeId={card.id} own={own} />
                  </TabsContent>
                )}
                {can.viewJob && (
                  <TabsContent value="history">
                    <HistoryTab employeeId={card.id} />
                  </TabsContent>
                )}
              </Tabs>
              {!can.viewJob && !can.viewPrivate && (
                <p className="text-sm text-muted">{t('profile.limited')}</p>
              )}
            </div>
          </>
        )
      }}
    </QueryBoundary>
  )
}

export function MePage() {
  const { data } = useMeContext()
  return data ? <ProfileView id={data.employee.id} own /> : null
}

export function PersonPage() {
  const { id } = useParams()
  const { data } = useMeContext()
  const n = Number(id)
  if (!Number.isInteger(n) || n <= 0) return <ProfileView id={0} own={false} />
  return <ProfileView id={n} own={data?.employee.id === n} />
}
