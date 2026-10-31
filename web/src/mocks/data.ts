import { DEV_PASSWORD } from '@/config/dev'
import type { PermissionGrant, PermissionScope, RoleName, TestUser } from '@/api/types'

export const MOCK_PASSWORD = DEV_PASSWORD

interface MockUser {
  username: string
  displayName: string
  roles: RoleName[]
  jobTitle: string
  orgName: string
  pendingTasks: number
  /** HR grants: 'Org' for scoped partners, 'All' for global. */
  hrScope: PermissionScope
  blocked?: boolean
}

const E: RoleName = 'Employee'
const M: RoleName = 'Manager'
const H: RoleName = 'Hr'
const A: RoleName = 'AdminHris'

export const MOCK_USERS: MockUser[] = [
  {
    username: 'emp.ana',
    displayName: 'Ana Ruiz',
    roles: [E],
    jobTitle: 'Software Engineer',
    orgName: 'Backend',
    pendingTasks: 1,
    hrScope: 'Org',
  },
  {
    username: 'emp.luis',
    displayName: 'Luis Ortega',
    roles: [E],
    jobTitle: 'Account Executive',
    orgName: 'Sales and Marketing',
    pendingTasks: 0,
    hrScope: 'Org',
  },
  {
    username: 'mgr.marta',
    displayName: 'Marta Vidal',
    roles: [E, M],
    jobTitle: 'Engineering Team Lead',
    orgName: 'Backend',
    pendingTasks: 4,
    hrScope: 'Org',
  },
  {
    username: 'dir.pablo',
    displayName: 'Pablo Serrano',
    roles: [E, M],
    jobTitle: 'Director of Engineering',
    orgName: 'Engineering',
    pendingTasks: 3,
    hrScope: 'Org',
  },
  {
    username: 'hr.sofia',
    displayName: 'Sofia Navarro',
    roles: [E, H],
    jobTitle: 'HR Partner',
    orgName: 'People and Finance',
    pendingTasks: 5,
    hrScope: 'Org',
  },
  {
    username: 'hr.global',
    displayName: 'Hector Molina',
    roles: [E, H],
    jobTitle: 'HR Lead',
    orgName: 'People and Finance',
    pendingTasks: 7,
    hrScope: 'All',
  },
  {
    username: 'hrmgr.carla',
    displayName: 'Carla Benitez',
    roles: [E, M, H],
    jobTitle: 'HR Team Lead',
    orgName: 'People and Finance',
    pendingTasks: 6,
    hrScope: 'All',
  },
  {
    username: 'admin.hris',
    displayName: 'Ivan Castro',
    roles: [E, A],
    jobTitle: 'HRIS Administrator',
    orgName: 'People and Finance',
    pendingTasks: 2,
    hrScope: 'Org',
  },
  {
    username: 'admin.mgr',
    displayName: 'Nora Gil',
    roles: [E, M, A],
    jobTitle: 'Systems Manager',
    orgName: 'Operations',
    pendingTasks: 2,
    hrScope: 'Org',
  },
  {
    username: 'new.joiner',
    displayName: 'Diego Prieto',
    roles: [E],
    jobTitle: 'Frontend Developer',
    orgName: 'Frontend/QA',
    pendingTasks: 2,
    hrScope: 'Org',
  },
  {
    username: 'term.user',
    displayName: 'Elena Cano (terminated)',
    roles: [],
    jobTitle: 'Former employee',
    orgName: 'Operations',
    pendingTasks: 0,
    hrScope: 'Org',
    blocked: true,
  },
]

export const findUser = (username: string) => MOCK_USERS.find((u) => u.username === username)

export const mockTestUsers = (): TestUser[] =>
  MOCK_USERS.map(({ username, displayName, roles }) => ({ username, displayName, roles }))

/**
 * Permission matrix (PLAN 3.2). Columns: Employee, Manager, Hr, AdminHris.
 * S=Self T=Team O=Org A=All, X = Org for a scoped HR partner and All for a global one, '' = no access.
 * Keys match the API (F2-F4).
 */
type Cell = 'S' | 'T' | 'O' | 'A' | 'X' | ''
const MATRIX: [string, Cell, Cell, Cell, Cell][] = [
  ['profile.self', 'S', 'S', 'S', 'S'],
  ['directory.view', 'A', 'A', 'A', 'A'],
  ['org.view', 'A', 'A', 'A', 'A'],
  ['employee.view', 'S', 'T', 'X', ''],
  ['employee.view_private', 'S', '', 'X', ''],
  ['hcm.hire', '', '', 'X', ''],
  ['hcm.change_job', '', 'T', 'X', ''],
  ['hcm.terminate', '', '', 'X', ''],
  ['hcm.approve', '', '', 'X', ''],
  ['inbox.use', 'S', 'S', 'S', 'S'],
  ['process.monitor', '', '', 'O', 'A'],
  ['security.manage', '', '', '', 'A'],
  ['config.view', '', '', 'O', 'A'],
  ['config.manage', '', '', '', 'A'],
  ['audit.view', '', '', 'O', 'A'],
  ['users.manage', '', '', '', 'A'],
  // F2
  ['time.self', 'S', 'S', 'S', 'S'],
  ['time.view_team', '', 'T', 'X', ''],
  ['time.reopen', '', '', 'A', ''],
  ['absence.self', 'S', 'S', 'S', 'S'],
  ['absence.view_team', '', 'T', 'X', ''],
  ['absence.manage', '', '', 'X', ''],
  // F3
  ['comp.self', 'S', 'S', 'S', 'S'],
  ['comp.view', '', '', 'X', ''],
  ['comp.change', '', '', 'X', ''],
  ['pay.self', 'S', 'S', 'S', 'S'],
  ['pay.view', '', '', 'X', ''],
  // F4
  ['learning.self', 'S', 'S', 'S', 'S'],
  ['learning.view_team', '', 'T', 'X', ''],
  ['learning.manage', '', '', 'X', ''],
  ['performance.self', 'S', 'S', 'S', 'S'],
  ['performance.team', '', 'T', 'X', ''],
  ['performance.manage', '', '', 'A', ''],
  ['jobs.view', 'A', 'A', 'A', 'A'],
  ['recruiting.use', '', 'T', 'X', ''],
  ['recruiting.manage', '', '', 'X', ''],
  ['insights.people', '', 'T', 'X', ''],
  ['insights.system', '', '', '', 'A'],
]

const RANK: Record<PermissionScope, number> = { Self: 1, Team: 2, Org: 3, All: 4 }
const SCOPE: Record<Exclude<Cell, '' | 'X'>, PermissionScope> = {
  S: 'Self',
  T: 'Team',
  O: 'Org',
  A: 'All',
}
const ROLE_COL: Record<RoleName, 1 | 2 | 3 | 4> = { Employee: 1, Manager: 2, Hr: 3, AdminHris: 4 }

/** Union of the user's roles; for the same permission the widest scope wins. */
export function permissionsFor(user: MockUser): PermissionGrant[] {
  return MATRIX.flatMap((row) => {
    let best: PermissionScope | null = null
    for (const role of user.roles) {
      const cell = row[ROLE_COL[role]] as Cell
      if (!cell) continue
      const scope = cell === 'X' ? user.hrScope : SCOPE[cell]
      if (best === null || RANK[scope] > RANK[best]) best = scope
    }
    return best ? [{ key: row[0], scope: best }] : []
  })
}
