import { readFileSync } from 'node:fs'
import path from 'node:path'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ActionBar } from '@/features/inbox/ActionBar'
import { MENU } from '@/config/menu'

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  })

beforeEach(() => {
  fetchMock.mockReset()
  sessionStorage.clear()
})

describe('error-code mapping', () => {
  const en = JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, '../locales/en/errors.json'), 'utf8'),
  ) as Record<string, unknown>
  const has = (key: string) =>
    key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en)

  it('translates every code the API documents', async () => {
    const { ApiError, errorKey } = await import('@/api/client')
    const codes = [
      'auth.invalid_credentials',
      'auth.locked',
      'bp.self_approval',
      'bp.comment_required',
      'bp.task_not_pending',
      'hcm.position_not_open',
      'hcm.process_already_open',
      'effective_dating.later_row_exists',
      'admin.self_grant',
      'concurrency.conflict',
    ]
    for (const code of codes) {
      expect(has(errorKey(new ApiError(400, code))), code).toBeTypeOf('string')
    }
  })

  it('falls back to generic messages for HTTP statuses and unknown errors', async () => {
    const { ApiError, errorKey } = await import('@/api/client')
    expect(errorKey(new ApiError(403, 'http.403'))).toBe('api.auth.forbidden')
    expect(errorKey(new ApiError(404, 'http.404'))).toBe('api.http.not_found')
    expect(errorKey(new ApiError(500, 'http.500'))).toBe('api.unknown')
    expect(errorKey(new Error('boom'))).toBe('api.unknown')
    expect(has('api.unknown')).toBeTypeOf('string')
  })
})

describe('typed API client', () => {
  it('sends the bearer token and the comment when denying a task', async () => {
    const { call, client } = await import('@/api/client')
    const { setToken } = await import('@/lib/auth/token')
    setToken({ accessToken: 'tok123', expiresAt: new Date(Date.now() + 60_000).toISOString() })
    fetchMock.mockResolvedValue(json(204))

    await call(
      client.POST('/api/v1/tasks/{id}/deny', {
        params: { path: { id: 6 } },
        body: { comment: 'No budget' },
      }),
    )

    const req = fetchMock.mock.calls[0]?.[0] as Request
    expect(req.method).toBe('POST')
    expect(new URL(req.url).pathname).toBe('/api/v1/tasks/6/deny')
    expect(req.headers.get('Authorization')).toBe('Bearer tok123')
    expect(await req.json()).toEqual({ comment: 'No budget' })
  })

  it('turns ProblemDetails into ApiError(status, code) and drops the token on 401', async () => {
    const { ApiError, call, client } = await import('@/api/client')
    const { getToken, setToken } = await import('@/lib/auth/token')
    fetchMock.mockResolvedValueOnce(json(409, { code: 'bp.task_not_pending' }))
    await expect(call(client.GET('/api/v1/tasks'))).rejects.toMatchObject({
      status: 409,
      code: 'bp.task_not_pending',
    })

    setToken({ accessToken: 'x', expiresAt: new Date(Date.now() + 60_000).toISOString() })
    fetchMock.mockResolvedValueOnce(json(401, { code: 'auth.unauthorized' }))
    await expect(call(client.GET('/api/v1/tasks'))).rejects.toBeInstanceOf(ApiError)
    expect(getToken()).toBeNull()
  })
})

describe('inbox action bar', () => {
  it('blocks deny and send back without a comment, allows approve', async () => {
    const user = userEvent.setup()
    const onAct = vi.fn()
    render(<ActionBar actions={['Approve', 'SendBack', 'Deny']} busy={false} onAct={onAct} />)

    await user.click(screen.getByRole('button', { name: 'action.Deny' }))
    expect(onAct).not.toHaveBeenCalled()
    expect(screen.getByText('comment.required')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'action.Approve' }))
    expect(onAct).toHaveBeenCalledWith('Approve', '')

    await user.type(screen.getByRole('textbox'), '  Over budget ')
    await user.click(screen.getByRole('button', { name: 'action.Deny' }))
    expect(onAct).toHaveBeenLastCalledWith('Deny', 'Over budget')
  })
})

describe('permission keys', () => {
  it('menu items only use the real API permission keys (or client-only later-phase keys)', () => {
    const real = new Set([
      'profile.self',
      'directory.view',
      'org.view',
      'employee.view',
      'employee.view_private',
      'hcm.hire',
      'hcm.change_job',
      'hcm.terminate',
      'hcm.approve',
      'inbox.use',
      'process.monitor',
      'security.manage',
      'config.view',
      'config.manage',
      'audit.view',
      'users.manage',
    ])
    for (const item of MENU.filter((m) => m.phase === 1 && m.permission)) {
      expect(real.has(item.permission!), `${item.id}: ${item.permission}`).toBe(true)
    }
    expect(MENU.find((m) => m.id === 'team')?.roles).toEqual(['Manager'])
  })
})
