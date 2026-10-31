import { cn } from '@/lib/utils'

/** Categorical slots in fixed order (never cycled; a 7th item folds into "Other" in the caller). */
export const SERIES = [
  { bar: 'bg-brand', stroke: 'stroke-brand' },
  { bar: 'bg-accent', stroke: 'stroke-accent' },
  { bar: 'bg-info', stroke: 'stroke-info' },
  { bar: 'bg-success', stroke: 'stroke-success' },
  { bar: 'bg-warning', stroke: 'stroke-warning' },
  { bar: 'bg-danger', stroke: 'stroke-danger' },
] as const

export interface BarItem {
  key: string
  label: string
  value: number
  /** pre-formatted value shown at the end of the bar */
  display: string
}

/** Horizontal bars, one hue, value written at the end of each bar. Bars start at the baseline. */
export function BarList({
  items,
  max,
  tone = 'bg-brand',
}: {
  items: BarItem[]
  max?: number
  tone?: string
}) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value))
  return (
    <ul className="flex flex-col gap-2" role="list">
      {items.map((i) => (
        <li
          key={i.key}
          className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm"
        >
          <span className="truncate" title={i.label}>
            {i.label}
          </span>
          <span aria-hidden="true" className="h-3 overflow-hidden rounded-r-sm bg-sunken">
            <span
              className={cn('block h-full rounded-r-sm', tone)}
              style={{ width: `${Math.min(100, (i.value / top) * 100)}%` }}
            />
          </span>
          <span className="min-w-8 text-right font-semibold tabular-nums">{i.display}</span>
        </li>
      ))}
    </ul>
  )
}

/** Vertical columns for a short time series (months). Values are printed above each column. */
export function Columns({ items, tone = 'bg-brand' }: { items: BarItem[]; tone?: string }) {
  const top = Math.max(1, ...items.map((i) => i.value))
  return (
    <ul className="flex h-44 items-end gap-1.5 overflow-x-auto" role="list">
      {items.map((i) => (
        <li
          key={i.key}
          className="flex h-full min-w-11 flex-1 flex-col justify-end gap-1 text-center"
        >
          <span className="text-xs font-semibold tabular-nums">{i.display}</span>
          <span
            aria-hidden="true"
            className={cn('block rounded-t-sm', tone)}
            style={{ height: `${Math.max(2, (i.value / top) * 100)}%` }}
          />
          <span className="truncate text-xs text-muted" title={i.label}>
            {i.label}
          </span>
        </li>
      ))}
    </ul>
  )
}

export interface Slice {
  key: string
  label: string
  value: number
  display: string
}

/** Donut with a legend that repeats label, value and share, so the slices never rely on colour alone. */
export function Donut({
  slices,
  centre,
  centreLabel,
}: {
  slices: Slice[]
  centre: string
  centreLabel: string
}) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1
  const R = 15.9155 // circumference 100
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative size-44 shrink-0">
        <svg
          viewBox="0 0 42 42"
          className="size-full -rotate-90"
          role="img"
          aria-label={centreLabel}
        >
          <circle cx="21" cy="21" r={R} fill="none" className="stroke-sunken" strokeWidth="6" />
          {slices.map((s, i) => {
            const len = (s.value / total) * 100
            const before = slices.slice(0, i).reduce((sum, x) => sum + (x.value / total) * 100, 0)
            return (
              <circle
                key={s.key}
                cx="21"
                cy="21"
                r={R}
                fill="none"
                strokeWidth="6"
                className={SERIES[i % SERIES.length]!.stroke}
                strokeDasharray={`${Math.max(0, len - 0.6)} ${100 - Math.max(0, len - 0.6)}`}
                strokeDashoffset={-before}
              />
            )
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-bold tabular-nums">{centre}</span>
          <span className="text-xs text-muted">{centreLabel}</span>
        </div>
      </div>
      <ul className="flex w-full flex-col gap-1.5 text-sm" role="list">
        {slices.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={cn('size-3 shrink-0 rounded-sm', SERIES[i % SERIES.length]!.bar)}
            />
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            <span className="font-semibold tabular-nums">{s.display}</span>
            <span className="w-12 text-right text-muted tabular-nums">
              {Math.round((s.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export interface Segment {
  key: string
  label: string
  value: number
  /** bar colour class */
  tone: string
}

/** One 100 % stacked bar (2 px gaps between segments) plus a legend with the counts. */
export function StackedBar({ segments, label }: { segments: Segment[]; label: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0)
  return (
    <div className="flex flex-col gap-3">
      <div
        role="img"
        aria-label={label}
        className="flex h-6 gap-0.5 overflow-hidden rounded-md bg-sunken"
      >
        {segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <span
              key={s.key}
              className={cn('block h-full', s.tone)}
              style={{ width: `${(s.value / (total || 1)) * 100}%` }}
            />
          ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" role="list">
        {segments.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('size-3 rounded-sm', s.tone)} />
            {s.label}: <span className="font-semibold tabular-nums">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
