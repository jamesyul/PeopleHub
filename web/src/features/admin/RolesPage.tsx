import { useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAdminRoles, useOrgs, useUserRoleMutations, useUserRoles } from '@/api/queries'
import type { EmployeeCard, RoleDef } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { EmployeePicker } from '@/components/EmployeePicker'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toast } from '@/components/ui/sonner'
import { parseIsoDate } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { useLocalized } from '@/lib/localized'
import { useApiError } from '@/lib/useApiError'

const GRANTABLE = ['Manager', 'Hr', 'AdminHris'] as const

function Matrix({ roles }: { roles: RoleDef[] }) {
  const { t } = useTranslation('admin')
  const loc = useLocalized()
  const modules = new Map<string, Map<string, string>>() // module -> key -> description
  for (const r of roles)
    for (const p of r.permissions) {
      if (!modules.has(p.module)) modules.set(p.module, new Map())
      modules.get(p.module)!.set(p.key, p.description)
    }
  const scopeFor = (r: RoleDef, key: string) => r.permissions.find((p) => p.key === key)?.scope
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-sm">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <caption className="sr-only">{t('roles.matrix')}</caption>
        <thead className="bg-sunken text-xs text-muted uppercase">
          <tr>
            <th scope="col" className="px-4 py-3">
              {t('roles.permission')}
            </th>
            {roles.map((r) => (
              <th key={r.key} scope="col" className="px-4 py-3">
                {loc(r.nameEn, r.nameEs)}
              </th>
            ))}
          </tr>
        </thead>
        {[...modules].map(([module, perms]) => (
          <tbody key={module}>
            <tr className="bg-sunken/50">
              <th
                scope="rowgroup"
                colSpan={roles.length + 1}
                className="px-4 py-2 text-xs font-bold uppercase"
              >
                {module}
              </th>
            </tr>
            {[...perms].map(([key, description]) => (
              <tr key={key} className="border-t border-line">
                <th scope="row" className="px-4 py-2 font-normal">
                  <code className="text-xs">{key}</code>
                  <span className="block text-xs text-muted">{description}</span>
                </th>
                {roles.map((r) => {
                  const s = scopeFor(r, key)
                  return (
                    <td key={r.key} className="px-4 py-2">
                      {s ? (
                        <Badge variant="brand">{t(`scope.${s}`)}</Badge>
                      ) : (
                        <span aria-label={t('roles.none')}>-</span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}

function Assign() {
  const { t } = useTranslation(['admin', 'common'])
  const roleLabel = (key: string) => t(`roleView.roles.${key}`, { ns: 'common', defaultValue: key })
  const { message, notify } = useApiError()
  const orgs = useOrgs()
  const [person, setPerson] = useState<EmployeeCard | null>(null)
  const roles = useUserRoles(person?.id ?? null)
  const { grant, revoke } = useUserRoleMutations()
  const [roleKey, setRoleKey] = useState<string>('Manager')
  const [orgId, setOrgId] = useState('')
  const [sub, setSub] = useState(true)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!person) return
    grant.mutate(
      {
        employeeId: person.id,
        roleKey,
        scopeOrgId: orgId ? Number(orgId) : null,
        includeSubOrgs: sub,
      },
      { onSuccess: () => toast.success(t('roles.granted')) },
    )
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardTitle>{t('roles.person')}</CardTitle>
        <FormField label={t('roles.search')}>
          <EmployeePicker value={person} onChange={setPerson} />
        </FormField>
        {person && (
          <QueryBoundary
            query={roles}
            rows={2}
            isEmpty={(r) => r.length === 0}
            emptyTitle={t('roles.noRoles')}
          >
            {(rows) => (
              <DataTable
                caption={t('roles.current')}
                rows={rows}
                rowKey={(r) => r.id ?? r.roleKey}
                columns={[
                  {
                    header: t('roles.role'),
                    cell: (r) => <Badge variant="brand">{roleLabel(r.roleKey)}</Badge>,
                  },
                  {
                    header: t('roles.source'),
                    cell: (r) => t(`roles.sources.${r.source}`, { defaultValue: r.source }),
                  },
                  {
                    header: t('roles.scope'),
                    cell: (r) =>
                      r.scopeOrgName
                        ? `${r.scopeOrgName}${r.includeSubOrgs ? ` (${t('roles.withSub')})` : ''}`
                        : t('roles.global'),
                  },
                  {
                    header: t('roles.since'),
                    cell: (r) => (r.effectiveFrom ? formatDate(parseIsoDate(r.effectiveFrom)) : ''),
                  },
                  {
                    header: t('roles.actions'),
                    cell: (r) =>
                      r.id !== null && r.source !== 'Derived' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={revoke.isPending}
                          aria-label={t('roles.revokeNamed', { role: roleLabel(r.roleKey) })}
                          onClick={() =>
                            revoke.mutate(r.id!, {
                              onSuccess: () => toast.success(t('roles.revoked')),
                              onError: notify,
                            })
                          }
                        >
                          <Trash2 aria-hidden="true" />
                          {t('roles.revoke')}
                        </Button>
                      ) : null,
                  },
                ]}
              />
            )}
          </QueryBoundary>
        )}
      </Card>

      <Card>
        <CardTitle>{t('roles.grant')}</CardTitle>
        {person ? (
          <form onSubmit={submit} className="grid gap-4">
            <p className="text-sm text-muted">
              <PersonChip name={person.displayName} size="sm" />
            </p>
            <FormField label={t('roles.role')}>
              <Select value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
                {GRANTABLE.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(r)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={t('roles.scopeOrg')} hint={t('roles.scopeHint')}>
              <Select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
                <option value="">{t('roles.global')}</option>
                {orgs.data?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={sub}
                onChange={(e) => setSub(e.target.checked)}
                disabled={!orgId}
              />
              {t('roles.includeSub')}
            </label>
            {grant.isError && <FormError>{message(grant.error)}</FormError>}
            <div>
              <Button type="submit" disabled={grant.isPending}>
                {t('roles.grantButton')}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-sm text-muted">{t('roles.pickFirst')}</p>
        )}
      </Card>
    </div>
  )
}

export function RolesPage() {
  const { t } = useTranslation('admin')
  const roles = useAdminRoles()
  return (
    <>
      <PageHeader title={t('roles.title')} description={t('roles.description')} />
      <Tabs defaultValue="assign">
        <TabsList aria-label={t('roles.title')}>
          <TabsTrigger value="assign">{t('roles.tabAssign')}</TabsTrigger>
          <TabsTrigger value="matrix">{t('roles.tabMatrix')}</TabsTrigger>
        </TabsList>
        <TabsContent value="assign">
          <Assign />
        </TabsContent>
        <TabsContent value="matrix">
          <QueryBoundary query={roles} rows={5}>
            {(r) => <Matrix roles={r} />}
          </QueryBoundary>
        </TabsContent>
      </Tabs>
    </>
  )
}
