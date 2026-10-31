import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { RoleViewProvider } from '@/lib/roleView'
import { useMenu } from '@/lib/useMenu'
import { describe, expect, it, vi } from 'vitest'
import type { MeContext } from '@/api/types'
import { MENU, isEnabled } from '@/config/menu'
import { findUser, permissionsFor } from '@/mocks/data'
import { hasPermission, isAllowed, scopeOf, useCan } from '@/lib/permissions'

const grantsOf = (username: string) => permissionsFor(findUser(username)!)
const menuIds = (username: string) =>
  MENU.filter((m) => isAllowed(m, findUser(username)!.roles, grantsOf(username))).map((m) => m.id)

let mockData: Pick<MeContext, 'permissions'> | undefined
vi.mock('@/lib/auth/useMe', () => ({ useMeContext: () => ({ data: mockData }) }))

describe('hasPermission / scopeOf', () => {
  const grants = [
    { key: 'time.approve', scope: 'Team' as const },
    { key: 'employee.view', scope: 'Org' as const },
  ]
  it('matches the key with any scope by default', () => {
    expect(hasPermission(grants, 'time.approve')).toBe(true)
    expect(hasPermission(grants, 'security.manage')).toBe(false)
  })
  it('respects the minimum scope', () => {
    expect(hasPermission(grants, 'time.approve', 'Team')).toBe(true)
    expect(hasPermission(grants, 'time.approve', 'Org')).toBe(false)
    expect(scopeOf(grants, 'employee.view')).toBe('Org')
    expect(scopeOf(grants, 'nope')).toBeNull()
  })
})

describe('useCan', () => {
  it('reads permissions from /me/context and allows keyless items', () => {
    mockData = { permissions: [{ key: 'inbox.use', scope: 'Self' }] }
    const { result } = renderHook(() => useCan())
    expect(result.current('inbox.use')).toBe(true)
    expect(result.current('security.manage')).toBe(false)
    expect(result.current(undefined)).toBe(true)
  })
  it('denies everything while the context is not loaded', () => {
    mockData = undefined
    const { result } = renderHook(() => useCan())
    expect(result.current('inbox.use')).toBe(false)
  })
})

describe('mock permission matrix (PLAN 3.2, F1 and F2 rows)', () => {
  it('widest scope wins across roles', () => {
    expect(scopeOf(grantsOf('hrmgr.carla'), 'employee.view')).toBe('All')
    expect(scopeOf(grantsOf('hr.sofia'), 'employee.view')).toBe('Org')
    expect(scopeOf(grantsOf('mgr.marta'), 'employee.view')).toBe('Team')
    expect(scopeOf(grantsOf('emp.ana'), 'employee.view')).toBe('Self')
  })
  it('Admin HRIS has no private data or hire rights without Hr', () => {
    const g = grantsOf('admin.hris')
    expect(scopeOf(g, 'employee.view')).toBe('Self') // own record only (Employee role)
    expect(scopeOf(g, 'employee.view_private')).toBe('Self')
    expect(hasPermission(g, 'hcm.hire')).toBe(false)
    expect(hasPermission(g, 'security.manage', 'All')).toBe(true)
  })
  it('menus follow the matrix per test user', () => {
    expect(menuIds('emp.ana')).toEqual(expect.arrayContaining(['inbox', 'me', 'people', 'org']))
    expect(menuIds('emp.ana')).not.toContain('team')
    expect(menuIds('emp.ana')).not.toContain('roles')
    expect(menuIds('mgr.marta')).toContain('team')
    expect(menuIds('hr.sofia')).toEqual(expect.arrayContaining(['hire', 'processes', 'audit']))
    expect(menuIds('hr.sofia')).not.toContain('roles')
    expect(menuIds('admin.hris')).toEqual(expect.arrayContaining(['roles', 'users', 'audit']))
    expect(menuIds('admin.hris')).not.toContain('hire')
    expect(menuIds('term.user')).toEqual(
      MENU.filter((m) => !m.permission && !m.roles && !m.anyOf).map((m) => m.id),
    )
  })
  it('F2 menu items follow the API permission keys', () => {
    expect(menuIds('emp.ana')).toEqual(expect.arrayContaining(['time', 'timeOff']))
    expect(menuIds('emp.ana')).not.toEqual(
      expect.arrayContaining(['teamTime', 'teamAbsence', 'hrAbsence', 'hrPeriods']),
    )
    expect(menuIds('mgr.marta')).toEqual(expect.arrayContaining(['teamTime', 'teamAbsence']))
    expect(menuIds('mgr.marta')).not.toContain('hrAbsence')
    expect(menuIds('hr.sofia')).toEqual(
      expect.arrayContaining(['teamTime', 'teamAbsence', 'hrAbsence', 'hrPeriods']),
    )
    expect(menuIds('admin.hris')).not.toContain('hrAbsence')
    expect(isEnabled(MENU.find((m) => m.id === 'time')!)).toBe(true)
  })
  it('F3 and F4 menu items follow the API permission keys', () => {
    expect(menuIds('emp.ana')).toEqual(
      expect.arrayContaining(['pay', 'compensation', 'learning', 'performance', 'jobs']),
    )
    expect(menuIds('emp.ana')).not.toEqual(
      expect.arrayContaining(['recruiting', 'insights', 'teamLearning', 'hrLearning']),
    )
    expect(menuIds('mgr.marta')).toEqual(
      expect.arrayContaining(['teamLearning', 'teamPerformance', 'recruiting', 'insights']),
    )
    expect(menuIds('mgr.marta')).not.toContain('hrCompensation')
    expect(menuIds('hr.sofia')).toEqual(
      expect.arrayContaining(['hrCompensation', 'hrLearning', 'hrPerformance', 'insights']),
    )
    // Admin HRIS sees insights through insights.system only (anyOf), and no personal pay data
    expect(menuIds('admin.hris')).toContain('insights')
    expect(menuIds('admin.hris')).not.toContain('hrCompensation')
  })
  it('CURRENT_PHASE is 4: every module is enabled', () => {
    expect(MENU.every((m) => isEnabled(m))).toBe(true)
    expect(isEnabled({ ...MENU[0]!, phase: 5 as never })).toBe(false) // the mechanism still works
  })
})

describe('menu without grants', () => {
  it('shows only keyless items when the API grants nothing', () => {
    mockData = { permissions: [] }
    const wrapper = ({ children }: { children: ReactNode }) => (
      <RoleViewProvider employeeId="1" roles={['Employee']}>
        {children}
      </RoleViewProvider>
    )
    const { result } = renderHook(() => useMenu(), { wrapper })
    const ids = result.current.flatMap((g) => g.items.map((i) => i.id))
    for (const id of ['roles', 'time', 'pay', 'learning', 'insights']) expect(ids).not.toContain(id)
  })
})

describe('anyOf gate', () => {
  it('lets a user in who holds any one of the listed keys', () => {
    const gate = { anyOf: ['insights.people', 'insights.system'] }
    expect(isAllowed(gate, [], [{ key: 'insights.system', scope: 'All' }])).toBe(true)
    expect(isAllowed(gate, [], [{ key: 'insights.people', scope: 'Team' }])).toBe(true)
    expect(isAllowed(gate, [], [{ key: 'time.self', scope: 'Self' }])).toBe(false)
  })
})
