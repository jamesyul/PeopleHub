import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

interface ShellUi {
  menuOpen: boolean
  setMenuOpen: (open: boolean) => void
  paletteOpen: boolean
  setPaletteOpen: (open: boolean) => void
}

const ShellUiContext = createContext<ShellUi | null>(null)

export function ShellUiProvider({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const value = useMemo(
    () => ({ menuOpen, setMenuOpen, paletteOpen, setPaletteOpen }),
    [menuOpen, paletteOpen],
  )
  return <ShellUiContext.Provider value={value}>{children}</ShellUiContext.Provider>
}

export function useShellUi() {
  const ctx = useContext(ShellUiContext)
  if (!ctx) throw new Error('useShellUi must be used inside ShellUiProvider')
  return ctx
}
