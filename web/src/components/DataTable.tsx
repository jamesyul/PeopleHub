import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface Column<T> {
  header: string
  cell: (row: T) => ReactNode
  className?: string
}

/** Table on >= 640 px; stacked cards below (each cell shows its header via data-label). */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  caption,
}: {
  rows: readonly T[]
  columns: Column<T>[]
  rowKey: (row: T) => string | number
  caption: string
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      <table className="w-full border-collapse text-left text-sm max-sm:block">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-sunken text-xs tracking-wide text-muted uppercase max-sm:sr-only">
          <tr>
            {columns.map((c) => (
              <th key={c.header} scope="col" className="px-4 py-3 font-semibold">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className="border-t border-line first:border-t-0 max-sm:block max-sm:space-y-1 max-sm:p-4"
            >
              {columns.map((c) => (
                <td
                  key={c.header}
                  data-label={c.header}
                  className={cn(
                    'px-4 py-3 align-middle max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3 max-sm:p-0 max-sm:before:text-xs max-sm:before:font-semibold max-sm:before:text-muted max-sm:before:content-[attr(data-label)]',
                    c.className,
                  )}
                >
                  <span className="min-w-0 max-sm:text-right">{c.cell(row)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
