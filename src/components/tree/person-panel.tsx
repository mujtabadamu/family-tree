'use client'

import { useEffect, useState } from 'react'
import { X, ArrowUpRight, Pencil, UserPlus, MapPin, Heart, Loader2 } from 'lucide-react'
import { useGraph } from '@/components/graph/graph-store'
import { Avatar } from '@/components/ui/avatar'
import { Button, ButtonLink } from '@/components/ui/button'
import { EditPersonDialog } from '@/components/person/edit-dialogs'
import { toPartnerships } from '@/lib/relationship'
import { displayName, lifespan } from '@/lib/graph'
import type { PersonDetail } from '@/lib/person-server'
import type { Relation } from '@/lib/validation'
import { cn } from '@/lib/utils'

export function PersonPanel({
  id,
  canEdit,
  myPersonId,
  onClose,
  onFocus,
  onAdd,
  startEditing,
}: {
  id: string
  canEdit: boolean
  myPersonId: string | null
  onClose: () => void
  onFocus: (id: string) => void
  onAdd: (relation: Relation) => void
  startEditing?: boolean
}) {
  const { graph, data } = useGraph()
  const [detail, setDetail] = useState<PersonDetail | null>(null)
  const [editing, setEditing] = useState(!!startEditing)
  const p = graph?.get(id)

  // Refetch when the tree version changes (after edits).
  useEffect(() => {
    let cancelled = false
    fetch(`/api/people/${id}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!cancelled) setDetail(d)
      })
    return () => {
      cancelled = true
    }
  }, [id, data?.version])

  if (!graph || !p) return null
  const rel = myPersonId && myPersonId !== id ? graph.relationship(myPersonId, id) : myPersonId === id ? 'you' : null
  const { father, mother } = graph.parents(id)
  const spouses = graph.spouses(id)
  const children = graph.children(id)
  const siblings = graph.siblings(id)
  const highlights = detail?.timeline.filter(t => !['BIRT', 'DEAT', 'MARR'].includes(t.tag)).slice(0, 4) ?? []

  return (
    <aside className="absolute inset-x-0 bottom-0 z-30 flex max-h-[70dvh] flex-col rounded-t-3xl border-t border-line bg-card shadow-lift animate-fade-in md:static md:max-h-none md:w-[380px] md:rounded-none md:border-l md:border-t-0 md:shadow-none md:animate-slide-in">
      <div className="flex items-start gap-4 border-b border-line p-5">
        <Avatar given={p.given} surname={p.surname} sex={p.sex} photo={p.photo} size="lg" />
        <div className="min-w-0 flex-1">
          {p.prefix && <p className="text-xs font-medium uppercase tracking-wide text-gold">{p.prefix}</p>}
          <h2 className="font-display text-xl leading-tight text-ink">{displayName(p)}</h2>
          {p.nick && <p className="text-sm text-muted">“{p.nick}”</p>}
          <p className="mt-1 text-sm text-ink-soft tabular">{lifespan(p) || (p.living ? 'Living' : '')}</p>
          {rel && (
            <p className="mt-2 inline-flex rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-medium capitalize text-gold">
              {rel === 'you' ? 'This is you' : `Your ${rel}`}
            </p>
          )}
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="-mr-1 rounded-lg p-1.5 text-muted hover:bg-ink/5 hover:text-ink"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-5 scrollbar-thin">
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={`/people/${id}`} size="sm" variant="secondary">
            <ArrowUpRight className="size-4" /> Full profile
          </ButtonLink>
          {canEdit && detail && (
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-3.5" /> Edit
            </Button>
          )}
          {canEdit && <AddMenu onAdd={onAdd} />}
        </div>

        {detail?.visibility === 'full' &&
          (detail.birthDate || detail.birthPlace || detail.deathDate || detail.deathPlace) && (
            <dl className="space-y-3 text-sm">
              {(detail.birthDate || detail.birthPlace) && (
                <Fact label="Born" date={detail.birthDate} place={detail.birthPlace} />
              )}
              {(detail.deathDate || detail.deathPlace) && (
                <Fact label="Died" date={detail.deathDate} place={detail.deathPlace} />
              )}
            </dl>
          )}

        {highlights.length > 0 && (
          <Section title="Life">
            <ul className="space-y-2 text-sm">
              {highlights.map(h => (
                <li key={h.key} className="flex gap-3">
                  <span className="w-24 shrink-0 text-muted">{h.label}</span>
                  <span className="text-ink-soft">{[h.value, h.date, h.place].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {detail?.notes && (
          <Section title="Notes">
            <p className="line-clamp-6 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{detail.notes}</p>
          </Section>
        )}

        <Section title="Family">
          <div className="space-y-4">
            {(father || mother) && (
              <PeopleRow label="Parents" ids={[father, mother].filter(Boolean) as string[]} onFocus={onFocus} />
            )}
            {spouses.length > 0 && (
              <PeopleRow
                label={spouses.length > 1 ? 'Spouses' : 'Spouse'}
                ids={spouses}
                onFocus={onFocus}
                icon={<Heart className="size-3" />}
              />
            )}
            {children.length > 0 && (
              <PeopleRow label={`Children (${children.length})`} ids={children} onFocus={onFocus} />
            )}
            {siblings.length > 0 && (
              <PeopleRow
                label={`Siblings (${siblings.length})`}
                ids={siblings.map(s => s.id)}
                half={new Set(siblings.filter(s => s.half).map(s => s.id))}
                onFocus={onFocus}
              />
            )}
            {!father && !mother && !spouses.length && !children.length && (
              <p className="text-sm text-muted">No relatives recorded yet.</p>
            )}
          </div>
        </Section>

        {!detail && <Loader2 className="mx-auto size-4 animate-spin text-muted" />}
      </div>

      {editing && detail && (
        <EditPersonDialog
          open
          onOpenChange={setEditing}
          personId={id}
          defaults={{ ...detail, birthDate: detail.raw.birthDate, deathDate: detail.raw.deathDate }}
          partnerships={toPartnerships(detail.families)}
        />
      )}
    </aside>
  )

  function PeopleRow({
    label,
    ids,
    onFocus,
    icon,
    half,
  }: {
    label: string
    ids: string[]
    onFocus: (id: string) => void
    icon?: React.ReactNode
    half?: Set<string>
  }) {
    return (
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
          {icon}
          {label}
        </p>
        <div className="space-y-1">
          {ids.map(pid => {
            const r = graph!.get(pid)
            if (!r) return null
            return (
              <button
                key={pid}
                onClick={() => !r.hidden && onFocus(pid)}
                disabled={r.hidden}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-ink/[0.04] disabled:cursor-default"
              >
                <Avatar given={r.given} surname={r.surname} sex={r.sex} photo={r.photo} size="xs" />
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{displayName(r)}</span>
                {half?.has(pid) && <span className="text-[10px] uppercase tracking-wide text-muted">half</span>}
                <span className="text-xs text-muted tabular">{lifespan(r)}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }
}

function Fact({ label, date, place }: { label: string; date: string | null; place: string | null }) {
  return (
    <div className="flex gap-3">
      <dt className="w-12 shrink-0 text-muted">{label}</dt>
      <dd className="text-ink">
        {date && <span className="block">{date}</span>}
        {place && (
          <span className="flex items-center gap-1 text-ink-soft">
            <MapPin className="size-3 shrink-0" />
            {place}
          </span>
        )}
      </dd>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{title}</h3>
      {children}
    </section>
  )
}

function AddMenu({ onAdd }: { onAdd: (r: Relation) => void }) {
  const [open, setOpen] = useState(false)
  const items: [Relation, string][] = [
    ['father', 'Father'],
    ['mother', 'Mother'],
    ['spouse', 'Spouse'],
    ['child', 'Child'],
    ['sibling', 'Sibling'],
  ]
  return (
    <div className="relative">
      <Button size="sm" variant="subtle" onClick={() => setOpen(o => !o)}>
        <UserPlus className="size-4" /> Add relative
      </Button>
      {open && (
        <div className="absolute left-0 top-full z-10 mt-1 w-40 rounded-xl border border-line bg-card p-1 shadow-lift animate-pop-in">
          {items.map(([r, label]) => (
            <button
              key={r}
              onClick={() => {
                setOpen(false)
                onAdd(r)
              }}
              className={cn('block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-ink/5')}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
