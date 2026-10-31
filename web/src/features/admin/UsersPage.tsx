import { useState } from 'react'
import { KeyRound, LockOpen, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useUserAccountMutations, useUserAccounts } from '@/api/queries'
import type { UserAccount } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/sonner'
import { useApiError } from '@/lib/useApiError'
import { useDebounce } from '@/lib/useDebounce'

export function UsersPage() {
  const { t } = useTranslation('admin')
  const { notify } = useApiError()
  const [text, setText] = useState('')
  const q = useDebounce(text.trim(), 300)
  const query = useUserAccounts(q)
  const { resetPassword, unlock } = useUserAccountMutations()
  const [resetting, setResetting] = useState<UserAccount | null>(null)

  return (
    <>
      <PageHeader title={t('users.title')} description={t('users.description')} />
      <form role="search" onSubmit={(e) => e.preventDefault()} className="mb-6 max-w-md">
        <FormField label={t('users.search')}>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-3 left-3 size-4 text-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              className="pl-9"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
        </FormField>
      </form>
      <QueryBoundary
        query={query}
        rows={5}
        isEmpty={(r) => r.length === 0}
        emptyTitle={t('users.empty')}
      >
        {(rows) => (
          <DataTable
            caption={t('users.title')}
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                header: t('users.person'),
                cell: (r) => <PersonChip id={r.employeeId} name={r.displayName} size="sm" />,
              },
              { header: t('users.username'), cell: (r) => <code>{r.username}</code> },
              {
                header: t('users.state'),
                cell: (r) => (
                  <span className="flex flex-wrap gap-1">
                    <Badge variant={r.isActive ? 'success' : 'neutral'}>
                      {r.isActive ? t('types.active') : t('types.inactive')}
                    </Badge>
                    {r.isLocked && <Badge variant="danger">{t('users.locked')}</Badge>}
                    {r.failedCount > 0 && (
                      <Badge variant="warning">{t('users.failed', { count: r.failedCount })}</Badge>
                    )}
                  </span>
                ),
              },
              {
                header: t('roles.actions'),
                cell: (r) => (
                  <span className="flex flex-wrap gap-1">
                    <Button size="sm" variant="outline" onClick={() => setResetting(r)}>
                      <KeyRound aria-hidden="true" />
                      {t('users.reset')}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!r.isLocked || unlock.isPending}
                      onClick={() =>
                        unlock.mutate(r.id, {
                          onSuccess: () =>
                            toast.success(t('users.unlocked', { name: r.displayName })),
                          onError: notify,
                        })
                      }
                    >
                      <LockOpen aria-hidden="true" />
                      {t('users.unlock')}
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </QueryBoundary>
      <Dialog open={resetting !== null} onOpenChange={(o) => !o && setResetting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('users.resetTitle')}</DialogTitle>
            <DialogDescription>
              {t('users.resetText', { name: resetting?.displayName ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetting(null)}>
              {t('form.cancel')}
            </Button>
            <Button
              disabled={resetPassword.isPending}
              onClick={() =>
                resetting &&
                resetPassword.mutate(resetting.id, {
                  onSuccess: () => {
                    toast.success(t('users.resetDone'))
                    setResetting(null)
                  },
                  onError: notify,
                })
              }
            >
              {t('users.reset')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
