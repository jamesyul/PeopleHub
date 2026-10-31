import { useQuery } from '@tanstack/react-query'
import { call, client } from '@/api/client'
import { useAuth } from './AuthContext'

export const ME_CONTEXT_KEY = ['me', 'context'] as const

export function useMeContext() {
  const { isAuthenticated } = useAuth()
  return useQuery({
    queryKey: ME_CONTEXT_KEY,
    queryFn: () => call(client.GET('/api/v1/me/context')),
    enabled: isAuthenticated,
    staleTime: 30_000,
  })
}
