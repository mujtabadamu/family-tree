'use client'

import { memo } from 'react'
import { FAN_CENTER_R, polar, type FanLayout, type FanSlot } from '@/lib/fan-layout'
import { displayName, lifespan, type FamilyGraph } from '@/lib/graph'
import type { GPerson } from '@/lib/graph-types'

const CHAR_W = 0.58 // average glyph width relative to font size

function fit(text: string, px: number, size: number): string {
  const max = Math.floor(px / (size * CHAR_W))
  if (max < 3) return ''
  return text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…'
}

function fills(p?: GPerson) {
  if (!p) return { fill: 'transparent', stroke: 'var(--color-line-strong)' }
  if (p.sex === 'M') return { fill: 'var(--color-male-soft)', stroke: 'var(--color-male)' }
  if (p.sex === 'F') return { fill: 'var(--color-female-soft)', stroke: 'var(--color-female)' }
  return { fill: '#f1efe9', stroke: 'var(--color-line-strong)' }
}

export const FanChart = memo(function FanChart({
  fan,
  graph,
  focusId,
  canEdit,
}: {
  fan: FanLayout
  graph: FamilyGraph
  focusId: string
  canEdit: boolean
}) {
  const focus = graph.get(focusId)
  const f = fills(focus)
  const name = displayName(focus)
  const words = name.split(' ')
  const half = Math.ceil(words.length / 2)
  const centreLines =
    words.length > 2 || name.length > 16 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [name]

  return (
    <svg className="absolute overflow-visible" style={{ left: 0, top: 0 }} width="1" height="1">
      {fan.slots.map(s => (
        <Sector key={s.key} slot={s} person={s.id ? graph.get(s.id) : undefined} canEdit={canEdit} />
      ))}
      <g data-person={focusId} className="cursor-pointer">
        <circle r={FAN_CENTER_R - 4} fill="#fff" stroke={f.stroke} strokeWidth={3} className="drop-shadow-sm" />
        {centreLines.map((l, i) => (
          <text
            key={i}
            y={(i - (centreLines.length - 1) / 2) * 17 - 6}
            textAnchor="middle"
            className="fill-ink text-[14px] font-semibold"
          >
            {fit(l, 130, 14)}
          </text>
        ))}
        <text y={centreLines.length * 8.5 + 10} textAnchor="middle" className="fill-muted text-[12px] tabular">
          {lifespan(focus)}
        </text>
      </g>
    </svg>
  )
})

function Sector({ slot, person, canEdit }: { slot: FanSlot; person?: GPerson; canEdit: boolean }) {
  const { fill, stroke } = fills(person)
  const midA = (slot.a0 + slot.a1) / 2
  const midR = (slot.r0 + slot.r1) / 2
  const ringW = slot.r1 - slot.r0
  const span = ((slot.a1 - slot.a0) * Math.PI) / 180

  if (!person) {
    if (!canEdit) return null
    const [x, y] = polar(midR, midA)
    return (
      <g
        data-placeholder={`${slot.relation}:${slot.childId}`}
        className="cursor-pointer opacity-70 transition hover:opacity-100"
      >
        <path d={slot.d} fill="rgba(255,255,255,.55)" stroke={stroke} strokeWidth={1.25} strokeDasharray="4 4" />
        <text
          x={x}
          y={y}
          textAnchor="middle"
          dominantBaseline="middle"
          className="fill-muted text-[13px] font-semibold"
        >
          +
        </text>
      </g>
    )
  }

  const title = `${displayName(person)}${lifespan(person) ? ` (${lifespan(person)})` : ''}`
  const name = person.hidden ? 'Private' : displayName(person)
  const years = person.hidden ? '' : lifespan(person)
  // Inner rings: text along the arc. Outer rings: text along the radius.
  const along = slot.gen <= 2
  const size = slot.gen <= 2 ? 13 : slot.gen <= 4 ? 11.5 : 10
  const room = along ? midR * span - 18 : ringW - 14
  const thickness = along ? ringW : midR * span // the other dimension
  const lines = thickness > size * 3.2 ? 2 : thickness > size * 1.3 ? 1 : 0

  let label: React.ReactNode = null
  if (lines) {
    const [x, y] = polar(midR, midA)
    const rotate = along ? midA : midA < 0 ? midA + 90 : midA - 90
    label = (
      <g
        transform={`translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${rotate.toFixed(1)})`}
        className="pointer-events-none"
      >
        <text
          textAnchor="middle"
          y={lines === 2 ? -size * 0.25 : size * 0.35}
          className="fill-ink font-semibold"
          style={{ fontSize: size }}
        >
          {fit(name, room, size)}
        </text>
        {lines === 2 && years && (
          <text textAnchor="middle" y={size * 1.05} className="fill-muted tabular" style={{ fontSize: size - 1.5 }}>
            {fit(years, room, size - 1.5)}
          </text>
        )}
      </g>
    )
  }

  return (
    <g data-person={person.id} className="group cursor-pointer">
      <title>{title}</title>
      <path
        d={slot.d}
        fill={fill}
        stroke="#fff"
        strokeWidth={2}
        className="transition-[filter] group-hover:brightness-95"
      />
      <path d={slot.d} fill="none" stroke={stroke} strokeOpacity={0.35} strokeWidth={1} />
      {label}
      {slot.moreUp &&
        (() => {
          const [x, y] = polar(slot.r1 + 9, midA)
          return <circle data-expand={person.id} cx={x} cy={y} r={4.5} fill="#fff" stroke={stroke} strokeWidth={1.5} />
        })()}
    </g>
  )
}
