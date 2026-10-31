import createClient from 'openapi-fetch'
import { clearToken, getToken } from '@/lib/auth/token'
import type { paths } from './schema'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  /** Field messages of a validation ProblemDetails (errors: { field: [messages] }). */
  readonly fields: string[]
  constructor(status: number, code: string, fields: string[] = []) {
    super(code)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

/** Typed client generated from the API's OpenAPI document. */
export const client = createClient<paths>({
  baseUrl: globalThis.location?.origin ?? '',
  fetch: (request) => globalThis.fetch(request), // late-bound so tests can stub fetch
})

client.use({
  onRequest({ request }) {
    const token = getToken()
    if (token) request.headers.set('Authorization', `Bearer ${token}`)
    return request
  },
})

interface Result<T> {
  data?: T
  error?: unknown
  response: Response
}

/** Turns an openapi-fetch result into data, or throws ApiError(status, ProblemDetails.code). */
export async function call<T>(promise: Promise<Result<T>>): Promise<T> {
  let res: Result<T>
  try {
    res = await promise
  } catch {
    throw new ApiError(0, 'network.unreachable')
  }
  if (res.response.ok) return res.data as T // 204 -> undefined
  const code = (res.error as { code?: string } | undefined)?.code
  if (res.response.status === 401 && getToken()) clearToken() // expired or revoked: back to login
  const errors = (res.error as { errors?: Record<string, unknown> } | undefined)?.errors
  const fields = errors
    ? Object.values(errors).flatMap((v) => (Array.isArray(v) ? v.map(String) : []))
    : []
  throw new ApiError(res.response.status, code ?? `http.${res.response.status}`, fields)
}

const HTTP_KEYS: Record<number, string> = {
  400: 'validation.failed',
  401: 'auth.unauthorized',
  403: 'auth.forbidden',
  404: 'http.not_found',
  429: 'http.too_many',
}

/** Maps an error to an i18n key in the `errors` namespace (`api.<code>`), with generic fallbacks. */
export function errorKey(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code.startsWith('http.')) return `api.${HTTP_KEYS[err.status] ?? 'unknown'}`
    return `api.${err.code}`
  }
  return 'api.unknown'
}
