import { delay, http, HttpResponse } from 'msw'
import type { LocaleSetting, MeContext, ThemeSetting } from '@/api/types'
import { MOCK_PASSWORD, MOCK_USERS, findUser, mockTestUsers, permissionsFor } from './data'

/**
 * Offline mock of the auth/context part of the API (VITE_USE_MOCKS=true).
 * Everything else is unhandled and falls through to the Vite proxy / real API.
 */
const MAX_FAILURES = 5
const failures = new Map<string, number>()
const prefs = new Map<string, { locale: LocaleSetting; theme: ThemeSetting }>()

const problem = (status: number, code: string, title: string) =>
  HttpResponse.json(
    { status, code, title },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )

/** Token format is private to the mock: mock.<username>.<random>. The real API issues a JWT. */
function userFromAuth(request: Request) {
  const m = /^Bearer mock\.([^.]+)\./.exec(request.headers.get('Authorization') ?? '')
  return m?.[1] ? findUser(m[1]) : undefined
}

const idOf = (username: string) => 101 + MOCK_USERS.findIndex((u) => u.username === username)

export const handlers = [
  http.post('/api/v1/auth/login', async ({ request }) => {
    await delay(250)
    const { username, password } = (await request.json()) as { username: string; password: string }
    const user = findUser(username)
    const count = failures.get(username) ?? 0
    if (user?.blocked) return problem(401, 'auth.invalid_credentials', 'Invalid credentials') // terminated: same answer as the API
    if (count >= MAX_FAILURES) return problem(423, 'auth.locked', 'Account locked')
    if (!user || password !== MOCK_PASSWORD) {
      if (user) failures.set(username, count + 1)
      return problem(401, 'auth.invalid_credentials', 'Invalid credentials')
    }
    failures.delete(username)
    return HttpResponse.json({
      accessToken: `mock.${user.username}.${crypto.randomUUID()}`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    })
  }),

  http.get('/api/v1/me/context', async ({ request }) => {
    await delay(150)
    const user = userFromAuth(request)
    if (!user) return problem(401, 'auth.unauthorized', 'Unauthorized')
    const p = prefs.get(user.username) ?? { locale: 'en', theme: 'system' }
    const body: MeContext = {
      employee: {
        id: idOf(user.username),
        displayName: user.displayName,
        jobTitle: user.jobTitle,
        orgName: user.orgName,
        photoUrl: null,
      },
      roles: user.roles,
      permissions: permissionsFor(user),
      pendingTasksCount: user.pendingTasks,
      locale: p.locale,
      theme: p.theme,
    }
    return HttpResponse.json(body)
  }),

  http.get('/api/v1/tasks/count', ({ request }) => {
    const user = userFromAuth(request)
    if (!user) return problem(401, 'auth.unauthorized', 'Unauthorized')
    return HttpResponse.json({ pendingTasks: user.pendingTasks, unreadNotifications: 0 })
  }),

  http.put('/api/v1/me/preferences', async ({ request }) => {
    const user = userFromAuth(request)
    if (!user) return problem(401, 'auth.unauthorized', 'Unauthorized')
    const patch = (await request.json()) as Partial<{ locale: LocaleSetting; theme: ThemeSetting }>
    const current = prefs.get(user.username) ?? { locale: 'en' as const, theme: 'system' as const }
    prefs.set(user.username, { ...current, ...patch })
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('/api/v1/dev/test-users', () => HttpResponse.json(mockTestUsers())),
]
