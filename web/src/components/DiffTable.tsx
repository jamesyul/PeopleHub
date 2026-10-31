import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export interface DiffRow {
  label: string
  current: ReactNode
  proposed: ReactNode
}

/** Before / after table used for job changes (form preview and approval drawer). */
export function DiffTable({ rows }: { rows: DiffRow[] }) {
  const { t } = useTranslation('common')
  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{t('diff.caption')}</caption>
        <thead className="bg-sunken text-xs text-muted uppercase">
          <tr>
            <th scope="col" className="px-3 py-2">
              {t('diff.field')}
            </th>
            <th scope="col" className="px-3 py-2">
              {t('diff.current')}
            </th>
            <th scope="col" className="px-3 py-2">
              {t('diff.proposed')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="px-3 py-2 text-muted">
                {t('diff.none')}
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-line">
              <th scope="row" className="px-3 py-2 font-semibold">
                {r.label}
              </th>
              <td className="px-3 py-2 text-muted">{r.current ?? '-'}</td>
              <td className="px-3 py-2 font-semibold text-brand-soft-fg">{r.proposed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
