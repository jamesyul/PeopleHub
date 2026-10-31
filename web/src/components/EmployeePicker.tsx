import { useState } from 'react'
import { Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useEmployees } from '@/api/queries'
import type { EmployeeCard } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDebounce } from '@/lib/useDebounce'
import { PersonChip } from './PersonChip'

/**
 * Search-as-you-type person picker over GET /employees?q=.
 * Shows the chosen person with a "change" button. Results are plain buttons in a labelled list.
 */
export function EmployeePicker({
  id,
  value,
  onChange,
  excludeIds = [],
  'aria-invalid': invalid,
  'aria-describedby': describedBy,
}: {
  id?: string
  value: EmployeeCard | null
  onChange: (e: EmployeeCard | null) => void
  excludeIds?: number[]
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}) {
  const { t } = useTranslation('common')
  const [text, setText] = useState('')
  const q = useDebounce(text.trim(), 300)
  const results = useEmployees({ q, pageSize: 6 }, q.length >= 2)

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-line-strong bg-surface p-2">
        <PersonChip name={value.displayName} subtitle={value.jobTitle} />
        <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
          <X aria-hidden="true" />
          {t('picker.change')}
        </Button>
      </div>
    )
  }
  const items = (results.data?.items ?? []).filter((e) => !excludeIds.includes(e.id))
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-3 left-3 size-4 text-muted"
          aria-hidden="true"
        />
        <Input
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('picker.placeholder')}
          className="pl-9"
          autoComplete="off"
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
      </div>
      {q.length >= 2 && (
        <ul
          className="max-h-60 overflow-y-auto rounded-md border border-line bg-surface"
          aria-label={t('picker.results')}
        >
          {results.isFetching && items.length === 0 && (
            <li className="p-3 text-sm text-muted">{t('loading')}</li>
          )}
          {!results.isFetching && items.length === 0 && (
            <li className="p-3 text-sm text-muted">{t('picker.none')}</li>
          )}
          {items.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(e)
                  setText('')
                }}
                className="flex min-h-11 w-full items-center px-3 py-1.5 text-left hover:bg-brand-soft"
              >
                <PersonChip
                  name={e.displayName}
                  subtitle={[e.jobTitle, e.orgName].filter(Boolean).join(' - ')}
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
