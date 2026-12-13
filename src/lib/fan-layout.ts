// Fan chart: the focus in a centre circle, each generation of ancestors in a
// ring around it. Fathers' lines sit on the left, mothers' on the right.

import type { FamilyGraph } from './graph'

export const FAN_CENTER_R = 78
export const FAN_SWEEP = 240 // degrees

export interface FanSlot {
  key: string
  gen: number // 1 = parents
  index: number // Ahnentafel position inside the generation, 0 = leftmost
  id?: string // person, or undefined for an empty slot
  childId: string // whose parent this slot is
  relation: 'father' | 'mother'
  r0: number
  r1: number
  a0: number // degrees, clockwise from 12 o'clock
  a1: number
  d: string // sector path
  moreUp?: boolean // outermost ring: has parents beyond the chart
}

export interface FanLayout {
  slots: FanSlot[]
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
}

/** Ring thickness: inner rings are wide enough for names written along the arc. */
export function ringWidth(gen: number): number {
  return gen <= 2 ? 92 : gen <= 4 ? 118 : 104
}

export function ringRadius(gen: number): number {
  let r = FAN_CENTER_R
  for (let k = 1; k < gen; k++) r += ringWidth(k)
  return r
}

export function polar(r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180
  return [r * Math.sin(a), -r * Math.cos(a)]
}

const f = (n: number) => Math.round(n * 10) / 10

export function sectorPath(r0: number, r1: number, a0: number, a1: number): string {
  const large = a1 - a0 > 180 ? 1 : 0
  const [x0, y0] = polar(r1, a0),
    [x1, y1] = polar(r1, a1)
  const [x2, y2] = polar(r0, a1),
    [x3, y3] = polar(r0, a0)
  return `M${f(x0)},${f(y0)} A${r1},${r1} 0 ${large} 1 ${f(x1)},${f(y1)} L${f(x2)},${f(y2)} A${r0},${r0} 0 ${large} 0 ${f(x3)},${f(y3)} Z`
}

export function layoutFan(
  g: FamilyGraph,
  focusId: string,
  generations: number,
  showEmpty: boolean,
  parentChoice?: Record<string, string>,
): FanLayout {
  const slots: FanSlot[] = []
  const start = -FAN_SWEEP / 2

  const walk = (childId: string | undefined, gen: number, index: number) => {
    if (gen > generations || !childId) return
    const { father, mother } = g.parents(childId, parentChoice)
    const span = FAN_SWEEP / 2 ** gen
    const r0 = ringRadius(gen),
      r1 = r0 + ringWidth(gen)
    ;(
      [
        ['father', father, index * 2],
        ['mother', mother, index * 2 + 1],
      ] as const
    ).forEach(([relation, id, i]) => {
      if (!id && !showEmpty) return
      const a0 = start + i * span,
        a1 = a0 + span
      slots.push({
        key: `${gen}-${i}`,
        gen,
        index: i,
        id,
        childId,
        relation,
        r0,
        r1,
        a0,
        a1,
        d: sectorPath(r0, r1, a0, a1),
        moreUp: gen === generations && !!id && !!g.parentFamily(id),
      })
      if (id) walk(id, gen + 1, i)
    })
  }
  if (g.get(focusId)) walk(focusId, 1, 0)

  const R = ringRadius(generations + 1)
  const lowest = Math.max(FAN_CENTER_R, -R * Math.cos(((FAN_SWEEP / 2) * Math.PI) / 180))
  return { slots, bounds: { minX: -R, maxX: R, minY: -R, maxY: lowest } }
}
