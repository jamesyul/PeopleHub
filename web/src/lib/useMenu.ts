import { useMemo } from 'react'
import {
  CURRENT_PHASE,
  MENU,
  sectionsForView,
  type MenuItem,
  type MenuSection,
} from '@/config/menu'
import { useAccess } from '@/lib/permissions'
import { useRoleView } from '@/lib/roleView'

export interface MenuGroup {
  section: MenuSection
  items: MenuItem[]
}

/** Menu items the user may see (by permission), grouped; the active role view decides the order. */
export function useMenu(): MenuGroup[] {
  const access = useAccess()
  const { active } = useRoleView()
  return useMemo(() => {
    const visible = MENU.filter((item) => item.phase > CURRENT_PHASE || access(item))
    return sectionsForView(active)
      .map((section) => ({ section, items: visible.filter((i) => i.section === section) }))
      .filter((g) => g.items.length > 0)
  }, [access, active])
}
