import { useState, type FormEvent } from 'react'
import { Pencil, Plus, UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useCourseCatalog, useLearningMutations, useOrgs } from '@/api/queries'
import type { Course, EmployeeCard } from '@/api/types'
import { DataTable } from '@/components/DataTable'
import { EmployeePicker } from '@/components/EmployeePicker'
import { FormError, FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { PersonChip } from '@/components/PersonChip'
import { QueryBoundary } from '@/components/QueryBoundary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { Textarea } from '@/components/ui/textarea'
import { formatMinutes } from '@/lib/time'
import { useLocalized } from '@/lib/localized'
import { useApiError } from '@/lib/useApiError'

type CourseErrors = Partial<Record<'code' | 'titleEn' | 'titleEs' | 'duration' | 'url', string>>

function CourseDialog({ course, onClose }: { course: Course | null; onClose: () => void }) {
  const { t } = useTranslation('learning')
  const { message } = useApiError()
  const { saveCourse } = useLearningMutations()
  const [f, setF] = useState({
    code: course?.code ?? '',
    titleEn: course?.titleEn ?? '',
    titleEs: course?.titleEs ?? '',
    descriptionEn: course?.descriptionEn ?? '',
    descriptionEs: course?.descriptionEs ?? '',
    duration: String(course?.durationMinutes ?? 60),
    mandatory: course?.isMandatoryDefault ?? false,
    url: course?.contentUrl ?? '',
    active: course?.isActive ?? true,
  })
  const [errors, setErrors] = useState<CourseErrors>({})
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: CourseErrors = {}
    const minutes = Number(f.duration)
    if (!f.code.trim()) errs.code = t('form.required')
    if (!f.titleEn.trim()) errs.titleEn = t('form.required')
    if (!f.titleEs.trim()) errs.titleEs = t('form.required')
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 2400)
      errs.duration = t('hr.durationInvalid')
    if (f.url.trim() && !/^https?:\/\//i.test(f.url.trim())) errs.url = t('hr.urlInvalid')
    setErrors(errs)
    if (Object.keys(errs).length) return
    saveCourse.mutate(
      {
        id: course?.id,
        body: {
          code: f.code.trim(),
          titleEn: f.titleEn.trim(),
          titleEs: f.titleEs.trim(),
          descriptionEn: f.descriptionEn.trim() || null,
          descriptionEs: f.descriptionEs.trim() || null,
          durationMinutes: minutes,
          isMandatoryDefault: f.mandatory,
          contentUrl: f.url.trim() || null,
          isActive: f.active,
        },
      },
      {
        onSuccess: () => {
          toast.success(t('hr.saved'))
          onClose()
        },
      },
    )
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{course ? t('hr.editCourse') : t('hr.newCourse')}</DialogTitle>
            <DialogDescription>{t('hr.courseHint')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('hr.code')} error={errors.code}>
            <Input value={f.code} maxLength={30} onChange={(e) => set('code', e.target.value)} />
          </FormField>
          <FormField label={t('hr.titleEn')} error={errors.titleEn}>
            <Input
              value={f.titleEn}
              maxLength={150}
              onChange={(e) => set('titleEn', e.target.value)}
            />
          </FormField>
          <FormField label={t('hr.titleEs')} error={errors.titleEs}>
            <Input
              value={f.titleEs}
              maxLength={150}
              onChange={(e) => set('titleEs', e.target.value)}
            />
          </FormField>
          <FormField label={t('hr.descEn')}>
            <Textarea
              value={f.descriptionEn}
              onChange={(e) => set('descriptionEn', e.target.value)}
            />
          </FormField>
          <FormField label={t('hr.descEs')}>
            <Textarea
              value={f.descriptionEs}
              onChange={(e) => set('descriptionEs', e.target.value)}
            />
          </FormField>
          <FormField label={t('hr.duration')} error={errors.duration}>
            <Input
              inputMode="numeric"
              value={f.duration}
              onChange={(e) => set('duration', e.target.value)}
            />
          </FormField>
          <FormField label={t('hr.url')} error={errors.url} hint={t('hr.urlHint')}>
            <Input type="url" value={f.url} onChange={(e) => set('url', e.target.value)} />
          </FormField>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <Checkbox checked={f.mandatory} onChange={(e) => set('mandatory', e.target.checked)} />
            {t('hr.mandatory')}
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <Checkbox checked={f.active} onChange={(e) => set('active', e.target.checked)} />
            {t('hr.active')}
          </label>
          {saveCourse.isError && <FormError>{message(saveCourse.error)}</FormError>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" disabled={saveCourse.isPending}>
              {t('hr.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function AssignDialog({ course, onClose }: { course: Course; onClose: () => void }) {
  const { t } = useTranslation('learning')
  const loc = useLocalized()
  const { message } = useApiError()
  const { assign } = useLearningMutations()
  const orgs = useOrgs()
  const [mode, setMode] = useState<'people' | 'org'>('people')
  const [people, setPeople] = useState<EmployeeCard[]>([])
  const [picker, setPicker] = useState<EmployeeCard | null>(null)
  const [orgId, setOrgId] = useState('')
  const [due, setDue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const result = assign.data

  function add(e: EmployeeCard | null) {
    if (e && !people.some((p) => p.id === e.id)) setPeople([...people, e])
    setPicker(null)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (mode === 'people' && people.length === 0) return setError(t('hr.noPeople'))
    if (mode === 'org' && !orgId) return setError(t('hr.noOrg'))
    setError(null)
    assign.mutate({
      courseId: course.id,
      employeeIds: mode === 'people' ? people.map((p) => p.id) : null,
      orgId: mode === 'org' ? Number(orgId) : null,
      dueDate: due || null,
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              {t('hr.assignTitle', { title: loc(course.titleEn, course.titleEs) })}
            </DialogTitle>
            <DialogDescription>{t('hr.assignHint')}</DialogDescription>
          </DialogHeader>
          {result ? (
            <p
              role="status"
              className="rounded-md bg-success-soft p-3 text-sm text-success-soft-fg"
            >
              {t('hr.assignResult', { created: result.created, skipped: result.skipped })}
            </p>
          ) : (
            <>
              <fieldset className="flex flex-wrap gap-4">
                <legend className="mb-1 text-sm font-medium">{t('hr.target')}</legend>
                {(['people', 'org'] as const).map((m) => (
                  <label key={m} className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="target"
                      className="size-4 accent-brand"
                      checked={mode === m}
                      onChange={() => setMode(m)}
                    />
                    {t(`hr.target_${m}`)}
                  </label>
                ))}
              </fieldset>
              {mode === 'people' ? (
                <div className="flex flex-col gap-2">
                  <FormField label={t('hr.addPerson')} error={error}>
                    <EmployeePicker value={picker} onChange={add} />
                  </FormField>
                  {people.length > 0 && (
                    <ul className="flex flex-col gap-1" aria-label={t('hr.chosenPeople')}>
                      {people.map((p) => (
                        <li
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-md bg-sunken px-3 py-1.5"
                        >
                          <PersonChip name={p.displayName} subtitle={p.jobTitle} size="sm" />
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="min-h-11 sm:min-h-8"
                            onClick={() => setPeople(people.filter((x) => x.id !== p.id))}
                          >
                            {t('hr.remove')}
                            <span className="sr-only"> {p.displayName}</span>
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <FormField label={t('hr.org')} error={error}>
                  <Select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
                    <option value="">{t('hr.choose')}</option>
                    {orgs.data?.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              )}
              <FormField label={t('hr.dueDate')} hint={t('hr.dueHint')}>
                <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              </FormField>
              {assign.isError && <FormError>{message(assign.error)}</FormError>}
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {result ? t('hr.close') : t('form.cancel')}
            </Button>
            {!result && (
              <Button type="submit" disabled={assign.isPending}>
                {t('hr.assign')}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function HrLearningPage() {
  const { t } = useTranslation('learning')
  const loc = useLocalized()
  const query = useCourseCatalog()
  const [editing, setEditing] = useState<Course | 'new' | null>(null)
  const [assigning, setAssigning] = useState<Course | null>(null)
  return (
    <>
      <PageHeader
        title={t('hr.title')}
        description={t('hr.description')}
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" />
            {t('hr.newCourse')}
          </Button>
        }
      />
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.length === 0}
        emptyTitle={t('hr.empty')}
        emptyText={t('hr.emptyText')}
      >
        {(rows) => (
          <DataTable
            caption={t('hr.title')}
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: t('hr.code'), cell: (r) => r.code },
              {
                header: t('col.course'),
                cell: (r) => <span className="font-semibold">{loc(r.titleEn, r.titleEs)}</span>,
              },
              { header: t('hr.duration'), cell: (r) => formatMinutes(r.durationMinutes) },
              {
                header: t('col.type'),
                cell: (r) =>
                  r.isMandatoryDefault ? (
                    <Badge variant="brand">{t('course.mandatory')}</Badge>
                  ) : (
                    t('course.optional')
                  ),
              },
              {
                header: t('hr.state'),
                cell: (r) => (
                  <Badge variant={r.isActive ? 'success' : 'neutral'}>
                    {r.isActive ? t('hr.active') : t('hr.inactive')}
                  </Badge>
                ),
              },
              {
                header: t('form.actions'),
                cell: (r) => (
                  <span className="flex flex-wrap justify-end gap-2 sm:justify-start">
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11 sm:min-h-8"
                      onClick={() => setEditing(r)}
                    >
                      <Pencil aria-hidden="true" />
                      {t('hr.edit')}
                      <span className="sr-only"> {loc(r.titleEn, r.titleEs)}</span>
                    </Button>
                    <Button
                      size="sm"
                      className="min-h-11 sm:min-h-8"
                      disabled={!r.isActive}
                      onClick={() => setAssigning(r)}
                    >
                      <UserPlus aria-hidden="true" />
                      {t('hr.assign')}
                      <span className="sr-only"> {loc(r.titleEn, r.titleEs)}</span>
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </QueryBoundary>
      {editing && (
        <CourseDialog
          course={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {assigning && <AssignDialog course={assigning} onClose={() => setAssigning(null)} />}
    </>
  )
}
