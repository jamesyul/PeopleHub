import type { RoleName } from '@/api/types'

export type HomeCardId =
  | 'checkin'
  | 'inbox'
  | 'balance'
  | 'teamOut'
  | 'quickLinks'
  | 'team'
  | 'hr'
  | 'system'
  | 'announcements'
  | 'learning'
  | 'payslip'
  | 'teamReviews'

/** Home cards per active role view (PLAN section 5, F1 and F2 home rows). `permission` gates the card with can(). */
export const HOME_CARDS: Record<
  RoleName,
  { id: HomeCardId; permission?: string; roles?: readonly string[] }[]
> = {
  Employee: [
    { id: 'checkin', permission: 'time.self' },
    { id: 'inbox', permission: 'inbox.use' },
    { id: 'balance', permission: 'absence.self' },
    { id: 'learning', permission: 'learning.self' },
    { id: 'payslip', permission: 'pay.self' },
    { id: 'quickLinks' },
    { id: 'announcements' },
  ],
  Manager: [
    { id: 'checkin', permission: 'time.self' },
    { id: 'inbox', permission: 'inbox.use' },
    { id: 'teamOut', permission: 'absence.view_team' },
    { id: 'team', roles: ['Manager'] },
    { id: 'teamReviews', permission: 'performance.team' },
    { id: 'balance', permission: 'absence.self' },
    { id: 'quickLinks' },
    { id: 'announcements' },
  ],
  Hr: [
    { id: 'checkin', permission: 'time.self' },
    { id: 'inbox', permission: 'inbox.use' },
    { id: 'hr', permission: 'hcm.hire' },
    { id: 'balance', permission: 'absence.self' },
    { id: 'quickLinks' },
    { id: 'announcements' },
  ],
  AdminHris: [
    { id: 'system', permission: 'security.manage' },
    { id: 'inbox', permission: 'inbox.use' },
    { id: 'checkin', permission: 'time.self' },
    { id: 'balance', permission: 'absence.self' },
    { id: 'quickLinks' },
    { id: 'announcements' },
  ],
}

/** Menu item ids shown in the Quick links card. */
export const QUICK_LINK_IDS = [
  'time',
  'timeOff',
  'pay',
  'learning',
  'performance',
  'jobs',
  'me',
  'people',
  'org',
] as const
