import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { BrandLogo, BrandMark } from '@/components/BrandLogo'
import { AppMenuButton } from './AppMenu'
import { GlobalSearch } from './GlobalSearch'
import { InboxBell } from './InboxBell'
import { LanguageSelect } from './LanguageSelect'
import { ProfileMenu } from './ProfileMenu'
import { RoleSwitcher } from './RoleSwitcher'
import { ThemeToggle } from './ThemeToggle'

export function TopBar() {
  const { t } = useTranslation('shell')
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <Link
          to="/"
          aria-label={t('topbar.home')}
          className="mr-1 inline-flex shrink-0 items-center rounded-md"
        >
          <BrandLogo className="max-sm:hidden" />
          <BrandMark className="sm:hidden" />
        </Link>
        <div className="hidden sm:block">
          <AppMenuButton />
        </div>
        <div className="flex flex-1 justify-center sm:justify-start">
          <GlobalSearch />
        </div>
        <div className="flex items-center gap-1">
          <div className="hidden items-center gap-1 sm:flex">
            <RoleSwitcher />
            <LanguageSelect />
            <ThemeToggle />
          </div>
          <InboxBell />
          <ProfileMenu />
        </div>
      </div>
    </header>
  )
}
