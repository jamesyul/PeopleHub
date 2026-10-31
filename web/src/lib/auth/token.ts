/**
 * Access token kept in memory and mirrored in sessionStorage (plan 1.4: acceptable for fake data).
 * A tiny external store so React (useSyncExternalStore) and non-React code (api client) share it.
 */
const STORAGE_KEY = 'peoplehub.auth'

interface StoredToken {
  accessToken: string
  expiresAt: string
}

let current: StoredToken | null = load()
const listeners = new Set<() => void>()

function isLive(t: StoredToken | null): t is StoredToken {
  return t !== null && new Date(t.expiresAt).getTime() > Date.now()
}

function load(): StoredToken | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredToken
    return isLive(parsed) ? parsed : null
  } catch {
    return null
  }
}

function emit() {
  listeners.forEach((l) => l())
}

export function getToken(): string | null {
  if (current && !isLive(current)) clearToken()
  return current?.accessToken ?? null
}

export function setToken(t: StoredToken) {
  current = t
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(t))
  } catch {
    /* in-memory only */
  }
  emit()
}

export function clearToken() {
  current = null
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
  emit()
}

export function subscribeToken(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
