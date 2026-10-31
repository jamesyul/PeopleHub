import { Building2 } from 'lucide-react'
import type { MeContext } from '@/api/types'
import { Avatar, AvatarFallback, AvatarImage, initials } from '@/components/ui/avatar'

export function ProfileHeader({ employee }: { employee: MeContext['employee'] }) {
  return (
    <div className="flex items-center gap-4">
      <Avatar className="size-16 text-xl">
        {employee.photoUrl && <AvatarImage src={employee.photoUrl} alt="" />}
        <AvatarFallback className="text-xl">{initials(employee.displayName)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="truncate text-xl font-bold">{employee.displayName}</p>
        <p className="truncate text-muted">{employee.jobTitle}</p>
        <p className="flex items-center gap-1.5 truncate text-sm text-muted">
          <Building2 className="size-4 shrink-0" aria-hidden="true" />
          {employee.orgName}
        </p>
      </div>
    </div>
  )
}
