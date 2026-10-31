import type { ReactNode } from 'react'
import { ArrowRight, CheckCircle2, Megaphone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { PageHeader } from '@/components/PageHeader'
import { ProfileHeader } from '@/components/ProfileHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CURRENT_PHASE, isEnabled, MENU } from '@/config/menu'
import { useMeContext } from '@/lib/auth/useMe'
import { useInboxCount } from '@/api/queries'
import { useAccess } from '@/lib/permissions'
import { useRoleView } from '@/lib/roleView'
import { cn } from '@/lib/utils'
import { BalanceCard, CheckInCard, TeamOutCard } from './TimeCards'
import { LearningCard, PayslipCard, TeamReviewsCard } from './TalentCards'
import { HOME_CARDS, QUICK_LINK_IDS, type HomeCardId } from './cards'

function InboxCard({ count }: { count: number }) {
  const { t } = useTranslation('home')
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('inbox.title')}</CardTitle>
        <Badge variant={count > 0 ? 'accent' : 'success'}>{count}</Badge>
      </CardHeader>
      <CardContent>
        <CardDescription>
          {count > 0 ? t('inbox.pending', { count }) : t('inbox.none')}
        </CardDescription>
        <Button asChild variant="outline" className="self-start">
          <Link to="/inbox">
            {t('inbox.open')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}

function QuickLinksCard() {
  const { t } = useTranslation(['home', 'shell', 'common'])
  const access = useAccess()
  const items = MENU.filter(
    (m) =>
      (QUICK_LINK_IDS as readonly string[]).includes(m.id) &&
      (m.phase > CURRENT_PHASE || access(m)),
  )
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('quickLinks.title')}</CardTitle>
      </CardHeader>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const Icon = item.icon
          const row = 'flex min-h-10 items-center gap-3 rounded-md px-2 text-sm font-medium'
          return (
            <li key={item.id}>
              {isEnabled(item) ? (
                <Link to={item.route} className={cn(row, 'hover:bg-sunken')}>
                  <Icon className="size-4 text-brand" aria-hidden="true" />
                  {t(item.labelKey, { ns: 'shell' })}
                </Link>
              ) : (
                <span aria-disabled="true" className={cn(row, 'cursor-not-allowed text-muted')}>
                  <Icon className="size-4" aria-hidden="true" />
                  <span className="flex-1">{t(item.labelKey, { ns: 'shell' })}</span>
                  <Badge variant="accent">{t('comingSoon', { ns: 'common' })}</Badge>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function TeamCard() {
  const { t } = useTranslation('home')
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('team.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <CardDescription>{t('team.body')}</CardDescription>
        <Button asChild variant="outline" className="self-start">
          <Link to="/team">
            {t('team.open')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}

function HrCard() {
  const { t } = useTranslation(['home', 'shell'])
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('hr.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <CardDescription>{t('hr.body')}</CardDescription>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/hr/employees/new">{t('nav.hire', { ns: 'shell' })}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/hr/processes">{t('nav.processes', { ns: 'shell' })}</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function SystemCard() {
  const { t } = useTranslation('home')
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('system.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2 text-sm">
          {(['api', 'database'] as const).map((k) => (
            <li key={k} className="flex items-center justify-between">
              <span>{t(`system.${k}`)}</span>
              <Badge variant="success">
                <CheckCircle2 aria-hidden="true" />
                {t('system.ok')}
              </Badge>
            </li>
          ))}
        </ul>
        <CardDescription className="text-xs">{t('system.note')}</CardDescription>
      </CardContent>
    </Card>
  )
}

function AnnouncementsCard() {
  const { t } = useTranslation('home')
  return (
    <Card className="md:col-span-2 xl:col-span-1">
      <CardHeader>
        <CardTitle>{t('announcements.title')}</CardTitle>
        <Megaphone className="size-5 text-accent" aria-hidden="true" />
      </CardHeader>
      <ul className="flex flex-col gap-4">
        {(['a1', 'a2'] as const).map((k) => (
          <li key={k} className="border-l-2 border-accent pl-3">
            <h3 className="text-sm font-semibold">{t(`announcements.${k}.title`)}</h3>
            <p className="text-sm text-muted">{t(`announcements.${k}.body`)}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function HomePage() {
  const { t } = useTranslation(['home', 'common'])
  const { data } = useMeContext()
  const { active, roles } = useRoleView()
  const access = useAccess()
  const count = useInboxCount()
  if (!data) return null

  const roleLabel = t(`roleView.roles.${active}`, { ns: 'common' })
  const cards = HOME_CARDS[active].filter((c) => access(c))
  const render: Record<HomeCardId, ReactNode> = {
    checkin: <CheckInCard />,
    balance: <BalanceCard />,
    teamOut: <TeamOutCard />,
    learning: <LearningCard />,
    payslip: <PayslipCard />,
    teamReviews: <TeamReviewsCard />,
    inbox: <InboxCard count={count.data?.pendingTasks ?? data.pendingTasksCount} />,
    quickLinks: <QuickLinksCard />,
    team: <TeamCard />,
    hr: <HrCard />,
    system: <SystemCard />,
    announcements: <AnnouncementsCard />,
  }

  return (
    <>
      <PageHeader
        title={t('greeting', { name: data.employee.displayName.split(' ')[0] })}
        description={t('subtitle')}
        actions={
          roles.length > 1 && <Badge variant="brand">{t('viewing', { role: roleLabel })}</Badge>
        }
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card className="md:col-span-2 xl:col-span-3" aria-label={data.employee.displayName}>
          <ProfileHeader employee={data.employee} />
        </Card>
        {cards.map((c) => (
          <div key={c.id} className="contents">
            {render[c.id]}
          </div>
        ))}
      </div>
    </>
  )
}
