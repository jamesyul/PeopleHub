import { LogOut, ScrollText, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Avatar, AvatarFallback, AvatarImage, initials } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/lib/auth/AuthContext'
import { useMeContext } from '@/lib/auth/useMe'

export function ProfileMenu() {
  const { t } = useTranslation('shell')
  const navigate = useNavigate()
  const { signOut } = useAuth()
  const { data } = useMeContext()
  const employee = data?.employee
  if (!employee) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${t('topbar.account')}: ${employee.displayName}`}
        className="inline-flex size-10 items-center justify-center rounded-full"
      >
        <Avatar>
          {employee.photoUrl && <AvatarImage src={employee.photoUrl} alt="" />}
          <AvatarFallback>{initials(employee.displayName)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col">
          <span className="text-sm font-semibold text-fg">{employee.displayName}</span>
          <span className="font-normal">{employee.jobTitle}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void navigate('/me')}>
          <UserRound aria-hidden="true" />
          {t('profile.myProfile')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate('/me/delegations')}>
          <ScrollText aria-hidden="true" />
          {t('profile.delegations')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}>
          <LogOut aria-hidden="true" />
          {t('profile.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
