import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { call, client } from '@/api/client'
import { clearToken, getToken, setToken, subscribeToken } from './token'

interface AuthContextValue {
  isAuthenticated: boolean
  /** Throws ApiError (401 auth.invalid_credentials, 423 auth.locked) on failure. */
  signIn: (username: string, password: string) => Promise<void>
  signOut: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const token = useSyncExternalStore(subscribeToken, getToken)

  const signIn = useCallback(
    async (username: string, password: string) => {
      const res = await call(client.POST('/api/v1/auth/login', { body: { username, password } }))
      queryClient.clear() // never show another user's cached data
      setToken(res)
    },
    [queryClient],
  )

  const signOut = useCallback(() => {
    clearToken()
    queryClient.clear()
  }, [queryClient])

  const value = useMemo(
    () => ({ isAuthenticated: token !== null, signIn, signOut }),
    [token, signIn, signOut],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
