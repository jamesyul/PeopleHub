/** yyyy-MM-dd in local time (what <input type="date"> and the API DateOnly use). */
export function toIsoDate(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** Parses a yyyy-MM-dd string as a local date (not UTC) so formatting does not shift the day. */
export function parseIsoDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}
