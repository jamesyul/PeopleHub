import {
  Ban,
  CheckCircle2,
  CircleDashed,
  Clock,
  RotateCcw,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'

type Variant = 'neutral' | 'brand' | 'accent' | 'success' | 'warning' | 'danger' | 'info'

const MAP: Record<string, { variant: Variant; icon: LucideIcon }> = {
  InProgress: { variant: 'info', icon: Clock },
  Pending: { variant: 'info', icon: Clock },
  Completed: { variant: 'success', icon: CheckCircle2 },
  Approved: { variant: 'success', icon: CheckCircle2 },
  Done: { variant: 'success', icon: CheckCircle2 },
  Active: { variant: 'success', icon: CheckCircle2 },
  Denied: { variant: 'danger', icon: XCircle },
  Rejected: { variant: 'danger', icon: XCircle },
  Terminated: { variant: 'danger', icon: XCircle },
  Cancelled: { variant: 'neutral', icon: Ban },
  Skipped: { variant: 'neutral', icon: Ban },
  SentBack: { variant: 'warning', icon: RotateCcw },
  OnLeave: { variant: 'warning', icon: Clock },
  PendingHire: { variant: 'accent', icon: CircleDashed },
  Draft: { variant: 'neutral', icon: CircleDashed },
  Submitted: { variant: 'info', icon: Clock },
  PendingApproval: { variant: 'info', icon: Clock },
  Open: { variant: 'success', icon: CheckCircle2 },
  OnHold: { variant: 'warning', icon: Clock },
  Filled: { variant: 'success', icon: CheckCircle2 },
  Closed: { variant: 'neutral', icon: Ban },
  Assigned: { variant: 'info', icon: Clock },
  Returned: { variant: 'neutral', icon: RotateCcw },
}

/** Status is always icon + text, never colour alone (WCAG 1.4.1). */
export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation('common')
  const { variant, icon: Icon } = MAP[status] ?? { variant: 'neutral' as const, icon: CircleDashed }
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {t(`status.${status}`, { defaultValue: status })}
    </Badge>
  )
}
