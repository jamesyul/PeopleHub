import type { TimeSource } from '@/api/types'
import { formatNumber } from './format'
import i18n from './i18n'

/* ----------------------------------------------------------- minutes / timer */

/** Minutes as h:mm in the active locale's digits (7:05). Negative or fractional input is clamped. */
export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total))
  const h = Math.floor(m / 60)
  return `${formatNumber(h, { useGrouping: false })}:${formatNumber(m % 60, { minimumIntegerDigits: 2 })}`
}

/** Seconds as h:mm:ss for the live timer. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const two = { minimumIntegerDigits: 2 }
  return `${formatNumber(Math.floor(s / 3600), { useGrouping: false })}:${formatNumber(Math.floor((s % 3600) / 60), two)}:${formatNumber(s % 60, two)}`
}

/**
 * Seconds elapsed since `startIso`, measured against the SERVER clock: the server time of the last
 * fetch plus the local time passed since that fetch. A wrong device clock cannot distort it.
 */
export function elapsedSeconds(
  startIso: string,
  serverNowIso: string,
  fetchedAtMs: number,
  nowMs: number,
): number {
  const serverNow = new Date(serverNowIso).getTime()
  const passed = Math.max(0, nowMs - fetchedAtMs)
  return Math.max(0, (serverNow + passed - new Date(startIso).getTime()) / 1000)
}

/** Narrow viewports (< 640 px) are the mobile layout: that is what the API stores as the source. */
export const MOBILE_MAX_WIDTH = 640
export const sourceForWidth = (width: number): TimeSource =>
  width < MOBILE_MAX_WIDTH ? 'Mobile' : 'Web'

/** A shift longer than this is refused at check-out and must be corrected by hand (API: 16 h). */
export const MAX_SHIFT_MINUTES = 16 * 60

/* ------------------------------------------------------------------- dates */

const parseUtc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1))
}

/** Adds days to a yyyy-MM-dd string without touching the local time zone (no DST drift). */
export function addDays(iso: string, days: number): string {
  const d = parseUtc(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Monday of the ISO week that contains the date. */
export function mondayOf(iso: string): string {
  const dow = (parseUtc(iso).getUTCDay() + 6) % 7
  return addDays(iso, -dow)
}

export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i))

export const monthRange = (year: number, month: number) => ({
  from: `${year}-${String(month).padStart(2, '0')}-01`,
  to: addDays(
    month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`,
    -1,
  ),
})

/* --------------------------------------------------------- time zone helpers */

/** The employee's time zone from the API; falls back to the browser's when it is unknown. */
export function safeZone(tz: string | null | undefined): string {
  const fallback = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (!tz) return fallback
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return tz
  } catch {
    return fallback
  }
}

function zonedParts(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(ms))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return {
    y: get('year'),
    mo: get('month'),
    d: get('day'),
    h: get('hour'),
    mi: get('minute'),
    s: get('second'),
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** UTC instant -> value for <input type="datetime-local"> in the given zone (yyyy-MM-ddTHH:mm). */
export function toZonedInput(iso: string, tz: string): string {
  const p = zonedParts(new Date(iso).getTime(), tz)
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`
}

/** Wall-clock time in the given zone -> UTC ISO string (handles DST by re-checking the offset). */
export function fromZonedInput(local: string, tz: string): string {
  const [date = '', time = '00:00'] = local.split('T')
  const [y = 1970, mo = 1, d = 1] = date.split('-').map(Number)
  const [h = 0, mi = 0] = time.split(':').map(Number)
  const wanted = Date.UTC(y, mo - 1, d, h, mi)
  const offsetAt = (ms: number) => {
    const p = zonedParts(ms, tz)
    return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000
  }
  let ms = wanted - offsetAt(wanted)
  ms = wanted - offsetAt(ms)
  return new Date(ms).toISOString()
}

export function formatClockTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat(i18n.language || 'en', {
    timeStyle: 'short',
    timeZone: tz,
  }).format(new Date(iso))
}

export function formatDateTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat(i18n.language || 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: tz,
  }).format(new Date(iso))
}

/** "Oct 26 - Nov 1, 2026" for two yyyy-MM-dd dates, in the active locale. */
export function formatDateRange(fromIso: string, toIso: string): string {
  const a = parseUtc(fromIso)
  const b = parseUtc(toIso)
  return new Intl.DateTimeFormat(i18n.language || 'en', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).formatRange(a, b)
}

/** "October 2026" for a year and a 1-based month, in the active locale. */
export function formatMonth(year: number, month: number): string {
  return new Intl.DateTimeFormat(i18n.language || 'en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)))
}
