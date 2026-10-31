import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useEmployees, useOrgs } from '@/api/queries'
import type { Org } from '@/api/types'
import { PageHeader } from '@/components/PageHeader'
import { Pagination } from '@/components/Pagination'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Card, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface Node {
  org: Org
  children: Node[]
}

function buildTree(orgs: Org[]): Node[] {
  const nodes = new Map(orgs.map((o) => [o.id, { org: o, children: [] as Node[] }]))
  const roots: Node[] = []
  for (const n of nodes.values()) {
    const parent = n.org.parentOrgId === null ? undefined : nodes.get(n.org.parentOrgId)
    if (parent) parent.children.push(n)
    else roots.push(n)
  }
  return roots
}

function TreeNode({
  node,
  level,
  selected,
  onSelect,
  collapsed,
  toggle,
}: {
  node: Node
  level: number
  selected: number | null
  onSelect: (id: number) => void
  collapsed: Set<number>
  toggle: (id: number) => void
}) {
  const { t } = useTranslation('people')
  const open = !collapsed.has(node.org.id)
  const hasKids = node.children.length > 0
  return (
    <li
      role="treeitem"
      aria-expanded={hasKids ? open : undefined}
      aria-selected={selected === node.org.id}
    >
      <div className="flex items-center gap-1" style={{ paddingLeft: `${level * 1.25}rem` }}>
        {hasKids ? (
          <button
            type="button"
            onClick={() => toggle(node.org.id)}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-sunken"
            aria-label={t(open ? 'org.collapse' : 'org.expand', { name: node.org.name })}
          >
            {open ? (
              <ChevronDown className="size-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="size-4" aria-hidden="true" />
            )}
          </button>
        ) : (
          <span className="size-8 shrink-0" />
        )}
        <button
          type="button"
          onClick={() => onSelect(node.org.id)}
          className={cn(
            'flex min-h-9 flex-1 items-center justify-between gap-2 rounded-md px-2 text-left text-sm hover:bg-sunken',
            selected === node.org.id && 'bg-brand-soft font-semibold text-brand-soft-fg',
          )}
        >
          <span className="truncate">{node.org.name}</span>
          <Badge>{node.org.memberCount}</Badge>
        </button>
      </div>
      {hasKids && open && (
        <ul role="group">
          {node.children.map((c) => (
            <TreeNode
              key={c.org.id}
              node={c}
              level={level + 1}
              selected={selected}
              onSelect={onSelect}
              collapsed={collapsed}
              toggle={toggle}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

function OrgDetail({
  org,
  orgs,
  onSelect,
}: {
  org: Org
  orgs: Org[]
  onSelect: (id: number) => void
}) {
  const { t } = useTranslation('people')
  const [page, setPage] = useState(1)
  const members = useEmployees({ orgId: org.id, page, pageSize: 10 })
  const subs = orgs.filter((o) => o.parentOrgId === org.id)
  return (
    <Card>
      <div>
        <CardTitle>{org.name}</CardTitle>
        <p className="text-sm text-muted">
          {org.code} - {t('org.members', { count: org.memberCount })}
        </p>
      </div>
      {org.leadId !== null && org.leadName && (
        <div>
          <p className="mb-1 text-xs font-semibold text-muted uppercase">{t('org.lead')}</p>
          <PersonChip id={org.leadId} name={org.leadName} />
        </div>
      )}
      {subs.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold text-muted uppercase">{t('org.subOrgs')}</p>
          <ul className="flex flex-wrap gap-2">
            {subs.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  className="rounded-full border border-line px-3 py-1 text-sm hover:bg-sunken"
                >
                  {s.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <h3 className="mb-2 text-xs font-semibold text-muted uppercase">{t('org.membersTitle')}</h3>
        <QueryBoundary
          query={members}
          rows={3}
          isEmpty={(d) => d.items.length === 0}
          emptyTitle={t('org.noMembers')}
        >
          {(d) => (
            <>
              <ul className="grid gap-2 sm:grid-cols-2">
                {d.items.map((e) => (
                  <li key={e.id}>
                    <PersonChip id={e.id} name={e.displayName} subtitle={e.jobTitle} />
                  </li>
                ))}
              </ul>
              <Pagination page={page} pageSize={10} total={d.total} onPage={setPage} />
            </>
          )}
        </QueryBoundary>
      </div>
    </Card>
  )
}

export function OrgPage() {
  const { t } = useTranslation('people')
  const query = useOrgs()
  const [selected, setSelected] = useState<number | null>(null)
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set())
  const tree = useMemo(() => buildTree(query.data ?? []), [query.data])
  const current = query.data?.find((o) => o.id === (selected ?? tree[0]?.org.id))

  const toggle = (id: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <>
      <PageHeader title={t('org.title')} description={t('org.description')} />
      <QueryBoundary query={query} isEmpty={(d) => d.length === 0} emptyTitle={t('org.empty')}>
        {(orgs) => (
          <div className="grid gap-6 lg:grid-cols-[minmax(16rem,1fr)_2fr]">
            <Card className="gap-2 self-start">
              <CardTitle className="flex items-center gap-2">
                <Users className="size-4" aria-hidden="true" />
                {t('org.tree')}
              </CardTitle>
              <ul role="tree" aria-label={t('org.tree')}>
                {tree.map((n) => (
                  <TreeNode
                    key={n.org.id}
                    node={n}
                    level={0}
                    selected={current?.id ?? null}
                    onSelect={setSelected}
                    collapsed={collapsed}
                    toggle={toggle}
                  />
                ))}
              </ul>
            </Card>
            {current && (
              <OrgDetail key={current.id} org={current} orgs={orgs} onSelect={setSelected} />
            )}
          </div>
        )}
      </QueryBoundary>
    </>
  )
}
