import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export interface ChartTable {
  headers: string[]
  rows: (string | number)[][]
}

/**
 * A chart with its title and, always, the same numbers as a data table (one click away, readable by
 * screen readers). The chart itself carries visible value labels, so colour is never the only channel.
 */
export function ChartCard({
  title,
  description,
  table,
  empty,
  children,
}: {
  title: string
  description?: string
  table: ChartTable
  /** text shown instead of the chart when there is nothing to plot */
  empty?: string
  children: ReactNode
}) {
  const { t } = useTranslation('common')
  const has = table.rows.length > 0
  return (
    <Card className="min-w-0">
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription className="mt-1">{description}</CardDescription>}
        </div>
      </CardHeader>
      {has ? children : <p className="text-sm text-muted">{empty ?? t('chart.noData')}</p>}
      {has && (
        <details className="group text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-brand underline-offset-4 hover:underline sm:min-h-8">
            {t('chart.showTable')}
          </summary>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  {table.headers.map((h) => (
                    <th key={h} scope="col" className="px-2 py-1.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    {row.map((cell, j) =>
                      j === 0 ? (
                        <th key={j} scope="row" className="px-2 py-1.5 font-medium">
                          {cell}
                        </th>
                      ) : (
                        <td key={j} className="px-2 py-1.5 tabular-nums">
                          {cell}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </Card>
  )
}
