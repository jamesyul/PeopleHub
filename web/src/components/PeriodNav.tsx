import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

/** Previous / current / next controls around a period label (week or month). 44 px targets on touch. */
export function PeriodNav({
  label,
  ariaLabel,
  onPrev,
  onNext,
  onToday,
  todayLabel,
}: {
  label: string
  ariaLabel: string
  onPrev: () => void
  onNext: () => void
  onToday?: () => void
  todayLabel?: string
}) {
  const { t } = useTranslation('common')
  return (
    <nav aria-label={ariaLabel} className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="icon" onClick={onPrev} className="size-11 sm:size-10">
        <ChevronLeft aria-hidden="true" />
        <span className="sr-only">{t('period.previous')}</span>
      </Button>
      <span
        className="min-w-0 flex-1 text-center font-semibold sm:flex-none sm:px-2"
        aria-live="polite"
      >
        {label}
      </span>
      <Button variant="outline" size="icon" onClick={onNext} className="size-11 sm:size-10">
        <ChevronRight aria-hidden="true" />
        <span className="sr-only">{t('period.next')}</span>
      </Button>
      {onToday && (
        <Button variant="ghost" onClick={onToday} className="h-11 sm:h-10">
          {todayLabel}
        </Button>
      )}
    </nav>
  )
}
