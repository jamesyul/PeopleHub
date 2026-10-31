import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { RoleName } from '@/api/types'

/**
 * Active role view: a focus aid that changes home cards and the default menu section.
 * It is NEVER used for authorization (the API authorizes by the union of roles; plan 3.3 item 4).
 */
export const ROLE_ORDER: readonly RoleName[] = ['Employee', 'Manager', 'Hr', 'AdminHris']

export const roleViewStorageKey = (employeeId: string) => `peoplehub.roleView.${employeeId}`

/** The stored view if the user still holds it, otherwise the first held role (Employee first). */
export function resolveActiveRole(held: readonly RoleName[], stored: string | null): RoleName {
  const ordered = ROLE_ORDER.filter((r) => held.includes(r))
  if (stored && ordered.includes(stored as RoleName)) return stored as RoleName
  return ordered[0] ?? 'Employee'
}

interface RoleViewValue {
  /** Roles the user holds, in display order. */
  roles: RoleName[]
  active: RoleName
  setActive: (r: RoleName) => void
}

const RoleViewContext = createContext<RoleViewValue | null>(null)

function readStored(employeeId: string): string | null {
  try {
    return localStorage.getItem(roleViewStorageKey(employeeId))
  } catch {
    return null
  }
}

export function RoleViewProvider({
  employeeId,
  roles,
  children,
}: {
  employeeId: string
  roles: readonly RoleName[]
  children: ReactNode
}) {
  const [stored, setStored] = useState<string | null>(() => readStored(employeeId))
  const ordered = useMemo(() => ROLE_ORDER.filter((r) => roles.includes(r)), [roles])
  const active = resolveActiveRole(roles, stored)

  const setActive = useCallback(
    (r: RoleName) => {
      if (!ordered.includes(r)) return
      setStored(r)
      try {
        localStorage.setItem(roleViewStorageKey(employeeId), r)
      } catch {
        /* ignore */
      }
    },
    [employeeId, ordered],
  )

  const value = useMemo(() => ({ roles: ordered, active, setActive }), [ordered, active, setActive])
  return <RoleViewContext.Provider value={value}>{children}</RoleViewContext.Provider>
}

export function useRoleView() {
  const ctx = useContext(RoleViewContext)
  if (!ctx) throw new Error('useRoleView must be used inside RoleViewProvider')
  return ctx
}
