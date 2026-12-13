/* eslint-disable @next/next/no-img-element -- photos come from arbitrary hosts (MyHeritage CDN etc.) */
'use client'

import { memo, useState } from 'react'
import { ChevronUp, ChevronRight, ChevronDown, Pencil, Plus, UserPlus } from 'lucide-react'
import { Silhouette } from '@/components/ui/avatar'
import { CARD_W, CARD_H, type LayoutNode } from '@/lib/tree-layout'
import { displayName, lifespan } from '@/lib/graph'
import type { GPerson } from '@/lib/graph-types'
import { cn, plural } from '@/lib/utils'

const EASE = 'duration-500 ease-[cubic-bezier(.2,.8,.2,1)]'

/**
 * A person on the chart. Conventions:
 *  - border colour = sex (blue male, coral female, grey unknown)
 *  - a couple badge above the card = has a partner who isn't drawn
 *  - chevron above (or to the right, in pedigree) = has parents beyond the chart
 *  - chevron below with a count = has children beyond the chart
 *  - pencil = edit, "+" tab below = add a relative (editors only)
 */
export const TreeCard = memo(function TreeCard({
  node,
  person,
  selected,
  relation,
  canEdit,
  horizontal,
}: {
  node: LayoutNode
  person?: GPerson
  selected: boolean
  relation?: string
  canEdit: boolean
  horizontal?: boolean
}) {
  const style: React.CSSProperties = {
    width: CARD_W,
    height: CARD_H,
    transform: `translate(${node.x - CARD_W / 2}px, ${node.y - CARD_H / 2}px)`,
  }

  if (node.role === 'placeholder') {
    const { relation: rel, childId } = node.placeholder!
    return (
      <button
        data-placeholder={`${rel}:${childId}`}
        style={style}
        className={cn(
          'tree-card absolute left-0 top-0 flex items-center gap-3 rounded-lg border border-dashed bg-card/70 px-3 text-left transition-[transform,background,border-color] animate-fade-in',
          EASE,
          rel === 'father'
            ? 'border-male/40 hover:border-male hover:bg-male-soft'
            : 'border-female/40 hover:border-female hover:bg-female-soft',
        )}
      >
        <span
          className={cn(
            'flex size-12 shrink-0 items-center justify-center rounded-lg border border-dashed',
            rel === 'father' ? 'border-male/40 text-male' : 'border-female/40 text-female',
          )}
        >
          <UserPlus className="size-5" />
        </span>
        <span className="text-sm font-semibold text-ink-soft">Add {rel}</span>
      </button>
    )
  }
  if (!person) return null

  const focus = node.role === 'focus'
  const sexBorder = person.sex === 'M' ? 'border-male' : person.sex === 'F' ? 'border-female' : 'border-line-strong'
  const years = person.hidden ? '' : lifespan(person) || (person.living ? 'Living' : '')

  return (
    <div
      data-person={person.id}
      style={style}
      className={cn(
        'tree-card group absolute left-0 top-0 transition-transform animate-fade-in',
        EASE,
        (focus || selected) && 'z-10',
      )}
    >
      <div
        className={cn(
          'relative flex h-full cursor-pointer items-center gap-3 rounded-lg bg-card pl-2.5 pr-3 shadow-card transition-[box-shadow] duration-150',
          'group-hover:shadow-lift',
          sexBorder,
          // The selected person gets a heavier border, the rest a fine one.
          focus || selected ? 'border-2 shadow-lift' : 'border',
          person.hidden && 'border-dashed opacity-75',
        )}
      >
        <Portrait person={person} />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="line-clamp-2 text-[14px] font-semibold text-ink">{displayName(person)}</p>
          {years && <p className="mt-1 truncate text-[12.5px] text-muted tabular">{years}</p>}
          {relation && <p className="mt-0.5 truncate text-[11.5px] font-semibold text-brand">{relation}</p>}
        </div>

        {canEdit && !person.hidden && (
          <span
            data-edit={person.id}
            title="Edit"
            className="absolute bottom-1 right-1 flex size-7 items-center justify-center rounded-md text-ink-soft/70 transition hover:bg-ink/5 hover:text-ink"
          >
            <Pencil className="size-4" strokeWidth={1.5} />
          </span>
        )}
      </div>

      {/* "+1": another set of parents (adoptive, step…). Click to show it instead. */}
      {!!node.otherParents && (
        <span
          data-parents={person.id}
          title={`Has ${node.otherParents === 1 ? 'another set' : `${node.otherParents} other sets`} of parents (e.g. adoptive) — click to show`}
          className="absolute -top-3 left-4 flex h-6 cursor-pointer items-center rounded-full border border-line bg-card px-2 text-[11px] font-bold text-ink-soft shadow-card transition hover:border-ink/30 hover:text-ink tabular"
        >
          +{node.otherParents}
        </span>
      )}

      {/* Couple badge: has partner(s) not shown here. */}
      {!!node.partners && (
        <span
          data-expand={person.id}
          title={`${plural(node.partners, 'spouse')} — click to show`}
          className="absolute -top-3 right-4 flex h-6 cursor-pointer items-center gap-0.5 rounded-full border border-line bg-card px-1.5 shadow-card transition hover:border-ink/30"
        >
          <span className={cn('h-2.5 w-3.5 rounded-full', person.sex === 'F' ? 'bg-male/70' : 'bg-female/70')} />
          <span className="h-px w-1.5 bg-line-strong" />
          <span className={cn('h-2.5 w-3.5 rounded-full', person.sex === 'F' ? 'bg-female/70' : 'bg-male/70')} />
          {node.partners > 1 && (
            <span className="ml-0.5 text-[10px] font-semibold text-muted tabular">{node.partners}</span>
          )}
        </span>
      )}

      {node.moreUp && (
        <span
          data-expand={person.id}
          title="Show parents"
          className={cn(
            'absolute flex size-6 cursor-pointer items-center justify-center rounded-full border border-line bg-card text-muted shadow-card transition hover:border-brand hover:text-brand',
            horizontal ? '-right-3 top-1/2 -translate-y-1/2' : '-top-3 left-1/2 -translate-x-1/2',
          )}
        >
          {horizontal ? <ChevronRight className="size-3.5" /> : <ChevronUp className="size-3.5" />}
        </span>
      )}

      {!!node.moreDown && (
        <span
          data-expand={person.id}
          title={`Show ${plural(node.moreDown, 'child', 'children')}`}
          className={cn(
            'absolute -bottom-3 flex h-6 cursor-pointer items-center gap-0.5 rounded-full border border-line bg-card pl-1.5 pr-2 text-[11px] font-semibold text-muted shadow-card transition hover:border-brand hover:text-brand tabular',
            canEdit ? 'left-4' : 'left-1/2 -translate-x-1/2',
          )}
        >
          <ChevronDown className="size-3.5" />
          {node.moreDown}
        </span>
      )}

      {canEdit && !person.hidden && <AddTab id={person.id} />}
    </div>
  )
})

/** The "+" under a card: a white tab whose shoulders curve into the card's bottom edge. */
function AddTab({ id }: { id: string }) {
  return (
    <span
      data-add={id}
      title="Add a relative"
      className="group/add absolute left-1/2 top-full flex h-[22px] w-[84px] -translate-x-1/2 cursor-pointer justify-center text-ink-soft"
    >
      <svg
        viewBox="0 0 84 22"
        className="absolute inset-0 size-full drop-shadow-[0_2px_2px_rgb(0_0_0/0.12)]"
        aria-hidden
      >
        <path
          d="M0,0 H84 C72,0 66,3 60,10 C55,17 51,22 45,22 H39 C33,22 29,17 24,10 C18,3 12,0 0,0 Z"
          className="fill-card transition-colors group-hover/add:fill-paper"
        />
      </svg>
      <Plus className="relative mt-[2px] size-4 transition-colors group-hover/add:text-ink" strokeWidth={2.25} />
    </span>
  )
}

function Portrait({ person }: { person: GPerson }) {
  const [failed, setFailed] = useState(false)
  const box = 'size-[58px] shrink-0 rounded-full ring-1 ring-black/10'
  if (person.photo && !failed && /^(https?:\/\/|\/)/i.test(person.photo)) {
    return (
      <img
        src={person.photo}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setFailed(true)}
        className={cn(box, 'bg-ink/5 object-cover')}
      />
    )
  }
  return <Silhouette sex={person.sex} className={box} />
}
