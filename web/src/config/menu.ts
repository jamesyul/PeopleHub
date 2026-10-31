import {
  BarChart3,
  Banknote,
  BookOpen,
  BookOpenCheck,
  BriefcaseBusiness,
  ClipboardList,
  Briefcase,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  Clock,
  FileClock,
  GraduationCap,
  HeartPulse,
  Inbox,
  KeyRound,
  LockOpen,
  Landmark,
  Network,
  Palmtree,
  ScrollText,
  Search,
  Settings2,
  ShieldCheck,
  Target,
  UserPlus,
  UserRound,
  Users,
  Wallet,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import type { RoleName } from '@/api/types'

/** Phases above this value are shown disabled with a "coming soon" badge. */
export const CURRENT_PHASE = 4

export type MenuSection = 'work' | 'people' | 'hr' | 'admin' | 'soon'

export interface MenuItem {
  id: string
  /** key in the `shell` namespace */
  labelKey: string
  route: string
  /** permission key from /me/context; undefined = every signed-in user */
  permission?: string
  /** alternative to permission: holding any of these roles is enough */
  roles?: readonly RoleName[]
  /** alternative to permission: holding any of these keys is enough */
  anyOf?: readonly string[]
  phase: 1 | 2 | 3 | 4
  icon: LucideIcon
  section: MenuSection
}

/** Static menu config (plan 3.3 item 3). The API stays the final authority. */
export const MENU: readonly MenuItem[] = [
  {
    id: 'inbox',
    labelKey: 'nav.inbox',
    route: '/inbox',
    permission: 'inbox.use',
    phase: 1,
    icon: Inbox,
    section: 'work',
  },
  {
    id: 'me',
    labelKey: 'nav.me',
    route: '/me',
    permission: 'profile.self',
    phase: 1,
    icon: UserRound,
    section: 'work',
  },
  {
    id: 'delegations',
    labelKey: 'nav.delegations',
    route: '/me/delegations',
    permission: 'inbox.use',
    phase: 1,
    icon: ScrollText,
    section: 'work',
  },
  {
    id: 'people',
    labelKey: 'nav.people',
    route: '/people',
    permission: 'directory.view',
    phase: 1,
    icon: Users,
    section: 'people',
  },
  {
    id: 'org',
    labelKey: 'nav.org',
    route: '/org',
    permission: 'org.view',
    phase: 1,
    icon: Network,
    section: 'people',
  },
  {
    id: 'team',
    labelKey: 'nav.team',
    route: '/team',
    roles: ['Manager'],
    phase: 1,
    icon: Briefcase,
    section: 'people',
  },
  {
    id: 'hire',
    labelKey: 'nav.hire',
    route: '/hr/employees/new',
    permission: 'hcm.hire',
    phase: 1,
    icon: UserPlus,
    section: 'hr',
  },
  {
    id: 'processes',
    labelKey: 'nav.processes',
    route: '/hr/processes',
    permission: 'process.monitor',
    phase: 1,
    icon: Workflow,
    section: 'hr',
  },
  {
    id: 'roles',
    labelKey: 'nav.roles',
    route: '/admin/roles',
    permission: 'security.manage',
    phase: 1,
    icon: KeyRound,
    section: 'admin',
  },
  {
    id: 'absenceTypes',
    labelKey: 'nav.absenceTypes',
    route: '/admin/absence-types',
    permission: 'config.view',
    phase: 1,
    icon: Settings2,
    section: 'admin',
  },
  {
    id: 'calendars',
    labelKey: 'nav.calendars',
    route: '/admin/calendars',
    permission: 'config.view',
    phase: 1,
    icon: CalendarDays,
    section: 'admin',
  },
  {
    id: 'adminProcesses',
    labelKey: 'nav.adminProcesses',
    route: '/admin/processes',
    permission: 'config.view',
    phase: 1,
    icon: Workflow,
    section: 'admin',
  },
  {
    id: 'audit',
    labelKey: 'nav.audit',
    route: '/admin/audit',
    permission: 'audit.view',
    phase: 1,
    icon: FileClock,
    section: 'admin',
  },
  {
    id: 'users',
    labelKey: 'nav.users',
    route: '/admin/users',
    permission: 'users.manage',
    phase: 1,
    icon: ShieldCheck,
    section: 'admin',
  },
  {
    id: 'time',
    labelKey: 'nav.time',
    route: '/time',
    permission: 'time.self',
    phase: 2,
    icon: Clock,
    section: 'work',
  },
  {
    id: 'timeOff',
    labelKey: 'nav.timeOff',
    route: '/absence',
    permission: 'absence.self',
    phase: 2,
    icon: Palmtree,
    section: 'work',
  },
  {
    id: 'teamTime',
    labelKey: 'nav.teamTime',
    route: '/time/team',
    permission: 'time.view_team',
    phase: 2,
    icon: ClipboardCheck,
    section: 'people',
  },
  {
    id: 'teamAbsence',
    labelKey: 'nav.teamAbsence',
    route: '/absence/team',
    permission: 'absence.view_team',
    phase: 2,
    icon: CalendarRange,
    section: 'people',
  },
  {
    id: 'hrAbsence',
    labelKey: 'nav.hrAbsence',
    route: '/hr/absence',
    permission: 'absence.manage',
    phase: 2,
    icon: HeartPulse,
    section: 'hr',
  },
  {
    id: 'hrPeriods',
    labelKey: 'nav.hrPeriods',
    route: '/hr/time/periods',
    permission: 'time.reopen',
    phase: 2,
    icon: LockOpen,
    section: 'hr',
  },
  // Later phases: shown disabled ("coming soon") whatever the permissions; the API does not return their keys yet
  {
    id: 'pay',
    labelKey: 'nav.pay',
    route: '/pay',
    permission: 'pay.self',
    phase: 3,
    icon: Wallet,
    section: 'work',
  },
  {
    id: 'compensation',
    labelKey: 'nav.compensation',
    route: '/compensation',
    permission: 'comp.self',
    phase: 3,
    icon: Landmark,
    section: 'work',
  },
  {
    id: 'learning',
    labelKey: 'nav.learning',
    route: '/learning',
    permission: 'learning.self',
    phase: 4,
    icon: GraduationCap,
    section: 'work',
  },
  {
    id: 'performance',
    labelKey: 'nav.performance',
    route: '/performance',
    permission: 'performance.self',
    phase: 4,
    icon: Target,
    section: 'work',
  },
  {
    id: 'jobs',
    labelKey: 'nav.jobs',
    route: '/jobs',
    permission: 'jobs.view',
    phase: 4,
    icon: BriefcaseBusiness,
    section: 'work',
  },
  {
    id: 'teamLearning',
    labelKey: 'nav.teamLearning',
    route: '/team/learning',
    permission: 'learning.view_team',
    phase: 4,
    icon: BookOpenCheck,
    section: 'people',
  },
  {
    id: 'teamPerformance',
    labelKey: 'nav.teamPerformance',
    route: '/team/performance',
    permission: 'performance.team',
    phase: 4,
    icon: ClipboardList,
    section: 'people',
  },
  {
    id: 'recruiting',
    labelKey: 'nav.recruiting',
    route: '/recruiting',
    permission: 'recruiting.use',
    phase: 4,
    icon: Search,
    section: 'people',
  },
  {
    id: 'insights',
    labelKey: 'nav.insights',
    route: '/insights',
    anyOf: ['insights.people', 'insights.system'],
    phase: 4,
    icon: BarChart3,
    section: 'people',
  },
  {
    id: 'hrCompensation',
    labelKey: 'nav.hrCompensation',
    route: '/hr/compensation',
    permission: 'comp.view',
    phase: 3,
    icon: Banknote,
    section: 'hr',
  },
  {
    id: 'hrLearning',
    labelKey: 'nav.hrLearning',
    route: '/hr/learning',
    permission: 'learning.manage',
    phase: 4,
    icon: BookOpen,
    section: 'hr',
  },
  {
    id: 'hrPerformance',
    labelKey: 'nav.hrPerformance',
    route: '/hr/performance',
    permission: 'performance.manage',
    phase: 4,
    icon: Target,
    section: 'hr',
  },
]

export const isEnabled = (item: MenuItem) => item.phase <= CURRENT_PHASE

export const MENU_SECTION_ORDER: readonly MenuSection[] = ['work', 'people', 'hr', 'admin', 'soon']

/** Default section first for the active role view. */
export function sectionsForView(view: RoleName): MenuSection[] {
  const first: MenuSection | undefined = {
    Employee: 'work',
    Manager: 'people',
    Hr: 'hr',
    AdminHris: 'admin',
  }[view] as MenuSection | undefined
  return first ? [first, ...MENU_SECTION_ORDER.filter((s) => s !== first)] : [...MENU_SECTION_ORDER]
}
