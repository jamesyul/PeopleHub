import { useCallback } from 'react'
import type { PermissionGrant, PermissionScope } from '@/api/types'
import { useMeContext } from '@/lib/auth/useMe'

const SCOPE_RANK: Record<PermissionScope, number> = { Self: 1, Team: 2, Org: 3, All: 4 }

/** Pure check: true if a grant for `key` exists with a scope at least `minScope` (default: any). */
export function hasPermission(
  grants: readonly PermissionGrant[],
  key: string,
  minScope?: PermissionScope,
): boolean {
  const min = minScope ? SCOPE_RANK[minScope] : 0
  return grants.some((g) => g.key === key && SCOPE_RANK[g.scope] >= min)
}

export function scopeOf(grants: readonly PermissionGrant[], key: string): PermissionScope | null {
  let best: PermissionScope | null = null
  for (const g of grants) {
    if (g.key === key && (best === null || SCOPE_RANK[g.scope] > SCOPE_RANK[best])) best = g.scope
  }
  return best
}

/**
 * can('time.approve') hook, driven by /me/context. UI hiding is cosmetic: the API decides (plan 3.3).
 * A call without a key (public item) is always allowed.
 */
export function useCan() {
  const { data } = useMeContext()
  const grants = data?.permissions
  return useCallback(
    (key?: string | null, minScope?: PermissionScope) =>
      !key || (grants ? hasPermission(grants, key, minScope) : false),
    [grants],
  )
}

/** What a menu item or route needs: a permission key, or one of the listed roles (either is enough). */
export interface Gate {
  permission?: string
  roles?: readonly string[]
  /** alternative to permission: holding any of these keys is enough */
  anyOf?: readonly string[]
}

export function isAllowed(
  gate: Gate | undefined,
  roles: readonly string[],
  grants: readonly PermissionGrant[],
): boolean {
  if (!gate || (!gate.permission && !gate.roles && !gate.anyOf)) return true
  if (gate.roles?.some((r) => roles.includes(r))) return true
  if (gate.anyOf?.some((k) => hasPermission(grants, k))) return true
  return gate.permission ? hasPermission(grants, gate.permission) : false
}

export function useAccess() {
  const { data } = useMeContext()
  return useCallback(
    (gate?: Gate) => isAllowed(gate, data?.roles ?? [], data?.permissions ?? []),
    [data],
  )
}
