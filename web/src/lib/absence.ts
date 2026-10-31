import type { AbsencePreview, BatchItem } from '@/api/types'
import { addDays } from './time'

/** How a preview should be presented: fine, negative balance allowed (warn), or over the limit (blocked). */
export type PreviewLevel = 'ok' | 'warn' | 'blocked' | 'none'

export function previewLevel(p: AbsencePreview | undefined): PreviewLevel {
  if (!p) return 'none'
  if (p.days <= 0) return 'none' // nothing to book (weekend/holidays only): the API refuses it
  if (!p.exceeds) return 'ok'
  return p.allowNegative ? 'warn' : 'blocked'
}

export interface BatchSummary {
  ok: number
  failed: BatchItem[]
}

/** Splits the per-task results of POST /tasks/batch so the UI can report each failure. */
export function summarizeBatch(results: readonly BatchItem[]): BatchSummary {
  return { ok: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok) }
}

/** Every date from `from` to `to`, inclusive (yyyy-MM-dd). */
export function eachDay(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d)
  return out
}

/** Whether a date is Saturday or Sunday. */
export const isWeekend = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  const dow = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay()
  return dow === 0 || dow === 6
}

/** Validation of the request form before calling the API (the API stays the authority). */
export function validateRange(
  start: string,
  end: string,
): 'required' | 'order' | 'crossYear' | null {
  if (!start || !end) return 'required'
  if (end < start) return 'order'
  if (start.slice(0, 4) !== end.slice(0, 4)) return 'crossYear'
  return null
}

/** File rules mirrored from the API for fast feedback (it sniffs the real content again). */
export const ATTACHMENT_TYPES = ['application/pdf', 'image/png', 'image/jpeg']
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024
export function validateFile(file: { type: string; size: number }): 'type' | 'size' | null {
  if (!ATTACHMENT_TYPES.includes(file.type)) return 'type'
  if (file.size > ATTACHMENT_MAX_BYTES) return 'size'
  return null
}
