import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { RoleSwitcher } from '@/components/shell/RoleSwitcher'
import { sectionsForView } from '@/config/menu'
import { HOME_CARDS } from '@/features/home/cards'
import {
  resolveActiveRole,
  RoleViewProvider,
  roleViewStorageKey,
  useRoleView,
} from '@/lib/roleView'

beforeEach(() => localStorage.clear())

describe('resolveActiveRole', () => {
  it('uses the stored view only if the user still holds it', () => {
    expect(resolveActiveRole(['Employee', 'Manager'], 'Manager')).toBe('Manager')
    expect(resolveActiveRole(['Employee', 'Manager'], 'AdminHris')).toBe('Employee')
    expect(resolveActiveRole(['Employee', 'Hr'], null)).toBe('Employee')
    expect(resolveActiveRole([], null)).toBe('Employee')
  })
})

describe('role view drives home and menu, not authorization', () => {
  it('each view has its own home cards and default menu section', () => {
    expect(HOME_CARDS.Manager.map((c) => c.id)).toContain('team')
    expect(HOME_CARDS.Employee.map((c) => c.id)).not.toContain('team')
    expect(HOME_CARDS.AdminHris.map((c) => c.id)).toContain('system')
    expect(HOME_CARDS.Hr.map((c) => c.id)).toContain('hr')
    expect(sectionsForView('AdminHris')[0]).toBe('admin')
    expect(sectionsForView('Hr')[0]).toBe('hr')
  })
})

function Probe() {
  const { active } = useRoleView()
  return <p data-testid="active">{active}</p>
}

describe('RoleSwitcher', () => {
  it('renders nothing for a single-role user', () => {
    const { container } = render(
      <RoleViewProvider employeeId="e1" roles={['Employee']}>
        <RoleSwitcher />
      </RoleViewProvider>,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('lists only held roles, switches the view and remembers it per user', async () => {
    const user = userEvent.setup()
    render(
      <RoleViewProvider employeeId="e2" roles={['Employee', 'Manager', 'AdminHris']}>
        <RoleSwitcher />
        <Probe />
      </RoleViewProvider>,
    )
    expect(screen.getByTestId('active')).toHaveTextContent('Employee')
    await user.click(screen.getByRole('button'))
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(3) // no Hr
    await user.click(screen.getByRole('menuitemradio', { name: /roleView\.roles\.AdminHris/ }))
    expect(screen.getByTestId('active')).toHaveTextContent('AdminHris')
    expect(localStorage.getItem(roleViewStorageKey('e2'))).toBe('AdminHris')
  })
})
