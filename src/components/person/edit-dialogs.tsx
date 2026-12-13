'use client'

import { useId, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Search, UserPlus, Link2, Check } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input, Field, Select } from '@/components/ui/form'
import { Avatar, Silhouette } from '@/components/ui/avatar'
import { PersonFields, CompactPersonFields, type PersonDefaults } from './person-fields'
import { PartnershipFields } from './partnership-fields'
import type { PartnershipDefaults } from '@/lib/relationship'
import { addRelative, updatePerson, deletePerson } from '@/app/actions/people'
import { refreshGraph, useGraph } from '@/components/graph/graph-store'
import { displayName, lifespan } from '@/lib/graph'
import type { Relation } from '@/lib/validation'
import { cn } from '@/lib/utils'

export function EditPersonDialog({
  personId,
  defaults,
  partnerships = [],
  open,
  onOpenChange,
}: {
  personId: string
  defaults: PersonDefaults
  /** This person's partnerships: relationship type, marriage, divorce. */
  partnerships?: PartnershipDefaults[]
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const [pending, start] = useTransition()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string>()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [more, setMore] = useState(false)
  const router = useRouter()
  const formId = useId()
  const name = [defaults.givenName, defaults.surname].filter(Boolean).join(' ') || 'Unknown'
  // A problem in a field behind "Edit more" opens it.
  const showMore = more || !!(errors.photoUrl || errors.nickname || errors.notes)

  const footer = (
    <div className="flex items-center justify-between gap-3">
      {confirmDelete ? (
        <span className="flex items-center gap-2 text-[13px]">
          Delete for everyone?
          <Button
            type="button"
            variant="danger"
            size="sm"
            loading={pending}
            onClick={() =>
              start(async () => {
                const res = await deletePerson(personId)
                if (!res.ok) {
                  setFormError(res.error)
                  return
                }
                await refreshGraph()
                onOpenChange(false)
                router.push('/tree')
              })
            }
          >
            Delete
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
        </span>
      ) : (
        <span className="flex items-center gap-4 text-[13px]">
          <button type="button" onClick={() => setMore(m => !m)} className="font-medium text-brand hover:underline">
            {showMore ? 'Fewer details' : 'Edit more (nickname, photo, bio…)'}
          </button>
          <button type="button" onClick={() => setConfirmDelete(true)} className="text-danger hover:underline">
            Delete
          </button>
        </span>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" form={formId} size="sm" loading={pending}>
          Save
        </Button>
      </div>
    </div>
  )

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Edit profile of ${name}`}
      footer={footer}
      aside={
        <>
          {defaults.photoUrl ? (
            <Avatar
              given={defaults.givenName}
              surname={defaults.surname}
              sex={defaults.sex}
              photo={defaults.photoUrl}
              size="xl"
              className="ring-4 ring-card"
            />
          ) : (
            <Silhouette sex={defaults.sex} className="size-28 rounded-full ring-4 ring-card" />
          )}
          <p className="text-[13px] font-semibold leading-snug text-ink">{name}</p>
        </>
      }
    >
      <form
        id={formId}
        action={fd =>
          start(async () => {
            const res = await updatePerson(personId, fd)
            if (!res.ok) {
              setErrors(res.fieldErrors ?? {})
              setFormError(res.error)
              return
            }
            await refreshGraph()
            router.refresh()
            onOpenChange(false)
          })
        }
        className="space-y-3"
      >
        <CompactPersonFields defaults={defaults} errors={errors} more={showMore} />
        <PartnershipFields partnerships={partnerships} errors={errors} />
        {formError && <p className="rounded-md bg-danger-soft px-3 py-1.5 text-[13px] text-danger">{formError}</p>}
      </form>
    </Dialog>
  )
}

const RELATION_LABEL: Record<Relation, string> = {
  father: 'Father',
  mother: 'Mother',
  spouse: 'Spouse / partner',
  child: 'Son or daughter',
  sibling: 'Brother or sister',
}

export function AddRelativeDialog({
  personId,
  relation: initialRelation,
  open,
  onOpenChange,
  onAdded,
}: {
  personId: string
  relation?: Relation
  open: boolean
  onOpenChange: (o: boolean) => void
  onAdded?: (newId: string) => void
}) {
  const { graph } = useGraph()
  const [relation, setRelation] = useState<Relation>(initialRelation ?? 'child')
  const [mode, setMode] = useState<'new' | 'existing'>('new')
  const [existing, setExisting] = useState<string>()
  const [query, setQuery] = useState('')
  const [familyId, setFamilyId] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string>()
  const [pending, start] = useTransition()
  const router = useRouter()

  const person = graph?.get(personId)
  const families = useMemo(() => (graph ? graph.familiesOf(personId) : []), [graph, personId])
  const matches = useMemo(
    () => (graph && query.trim() ? graph.search(query, 8).filter(p => p.id !== personId) : []),
    [graph, query, personId],
  )

  // Sensible default surname for new children / siblings / fathers.
  const surnameDefault = relation === 'mother' || relation === 'spouse' ? '' : (person?.surname ?? '')

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={`Add a relative${person ? ` for ${displayName(person)}` : ''}`}
    >
      <form
        action={fd =>
          start(async () => {
            if (mode === 'existing' && !existing) {
              setFormError('Choose a person from the list')
              return
            }
            const res = await addRelative(personId, relation, fd, {
              existingId: mode === 'existing' ? existing : undefined,
              familyId: familyId || families[0]?.id,
            })
            if (!res.ok) {
              setErrors(res.fieldErrors ?? {})
              setFormError(res.error)
              return
            }
            await refreshGraph()
            router.refresh()
            onOpenChange(false)
            if (res.data) onAdded?.(res.data.id)
          })
        }
        className="space-y-6"
      >
        <div className="flex flex-wrap gap-2">
          {(Object.keys(RELATION_LABEL) as Relation[]).map(r => (
            <button
              key={r}
              type="button"
              onClick={() => setRelation(r)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-sm transition',
                relation === r
                  ? 'border-brand bg-brand text-white'
                  : 'border-line bg-card text-ink-soft hover:border-line-strong',
              )}
            >
              {RELATION_LABEL[r]}
            </button>
          ))}
        </div>

        {relation === 'child' && families.length > 0 && (
          <Field label="Other parent">
            <Select value={familyId || families[0]?.id} onChange={e => setFamilyId(e.target.value)}>
              {families.map(f => {
                const partner = graph?.get(graph.partnerIn_(f, personId) ?? '')
                return (
                  <option key={f.id} value={f.id}>
                    {partner ? `With ${displayName(partner)}` : 'No other parent recorded'}
                  </option>
                )
              })}
              <option value="new">Other parent unknown</option>
            </Select>
          </Field>
        )}

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink/[0.04] p-1 text-sm">
          {(['new', 'existing'] as const).map(m => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                'flex items-center justify-center gap-2 rounded-lg py-2 font-medium transition',
                mode === m ? 'bg-card text-ink shadow-card' : 'text-muted hover:text-ink',
              )}
            >
              {m === 'new' ? (
                <>
                  <UserPlus className="size-4" /> New person
                </>
              ) : (
                <>
                  <Link2 className="size-4" /> Someone already in the tree
                </>
              )}
            </button>
          ))}
        </div>

        {mode === 'new' ? (
          <PersonFields
            key={relation}
            compact
            errors={errors}
            fixedSex={relation === 'father' ? 'M' : relation === 'mother' ? 'F' : undefined}
            defaults={{ surname: surnameDefault, sex: relation === 'father' ? 'M' : relation === 'mother' ? 'F' : 'U' }}
          />
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                autoFocus
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search by name…"
                className="pl-9"
              />
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto scrollbar-thin">
              {matches.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setExisting(p.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition',
                    existing === p.id ? 'border-brand bg-brand-soft' : 'border-transparent hover:bg-ink/[0.03]',
                  )}
                >
                  <Avatar given={p.given} surname={p.surname} sex={p.sex} photo={p.photo} size="sm" />
                  <span className="flex-1">
                    <span className="block text-sm font-medium">{displayName(p)}</span>
                    <span className="block text-xs text-muted">{lifespan(p) || ' '}</span>
                  </span>
                  {existing === p.id && <Check className="size-4 text-brand" />}
                </button>
              ))}
              {query && !matches.length && <p className="py-6 text-center text-sm text-muted">No matches</p>}
            </div>
          </div>
        )}

        {formError && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p>}
        <div className="flex justify-end gap-2 border-t border-line pt-5">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" loading={pending}>
            Add {RELATION_LABEL[relation].toLowerCase()}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
