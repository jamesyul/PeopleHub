import { Link } from 'react-router'
import { Avatar, AvatarFallback, initials } from '@/components/ui/avatar'

/** Avatar with initials + name (+ optional subtitle). Links to the profile when `id` is given. */
export function PersonChip({
  id,
  name,
  subtitle,
  size = 'md',
}: {
  id?: number | null
  name: string
  subtitle?: string | null
  size?: 'sm' | 'md'
}) {
  const body = (
    <>
      <Avatar className={size === 'sm' ? 'size-7' : 'size-9'}>
        <AvatarFallback className="text-xs">{initials(name)}</AvatarFallback>
      </Avatar>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{name}</span>
        {subtitle && <span className="block truncate text-xs text-muted">{subtitle}</span>}
      </span>
    </>
  )
  const cls = 'inline-flex min-w-0 items-center gap-2'
  return id ? (
    <Link to={`/people/${id}`} className={`${cls} rounded-md hover:underline`}>
      {body}
    </Link>
  ) : (
    <span className={cls}>{body}</span>
  )
}
