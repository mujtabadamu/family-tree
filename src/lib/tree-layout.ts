// Chart layouts centred on one person.
//
// Family view ("hourglass"): ancestors fan out above, the focus row holds
// siblings and partners, descendants spread below. Below the focus the chart
// is compact like most genealogy apps: a child's own partners are not drawn,
// the card carries a small couple badge instead (click it to re-centre).
//
// Pedigree view: the focus on the left, parents and grandparents in columns
// to the right.
//
// Every subtree reserves its own span, so cards never overlap. Connectors are
// built as polylines and rendered with rounded corners at the very end.

import type { FamilyGraph } from './graph'

export const CARD_W = 216
export const CARD_H = 84
const COUPLE_GAP = 24
const SIB_GAP = 28
const ROW_H = CARD_H + 92
const MAX_NODES = 1200
const CORNER = 0 // square elbows, like MyHeritage
// Couple lines: the nearest partner's line sits a little below the card centre; each
// further partner gets its own line higher up, passing behind the partners in between.
const COUPLE_Y0 = 10
const COUPLE_STEP = 10
const TICK = 4 // half-height of the end ticks where a couple line goes behind a card

export type NodeRole = 'focus' | 'ancestor' | 'descendant' | 'partner' | 'sibling' | 'placeholder'

export interface LayoutNode {
  key: string
  id: string // person id ('' for placeholders)
  x: number // card centre
  y: number
  role: NodeRole
  /** Has parents that are not drawn. */
  moreUp?: boolean
  /** Has children that are not drawn. */
  moreDown?: number
  /** Number of partners who are not drawn next to this card. */
  partners?: number
  /** Other sets of parents (adoptive, step…) besides the ones drawn: the "+1" on the card. */
  otherParents?: number
  placeholder?: { relation: 'father' | 'mother'; childId: string }
}

/**
 * Line conventions (as in MyHeritage):
 *  - solid  = biological parent → child, or a couple
 *  - dashed = adoptive / foster / step parent → child, or a parent who isn't entered yet
 *  - dotted = a divorced couple
 */
export type LineStyle = 'solid' | 'dashed' | 'dotted'

export interface LayoutLink {
  key: string
  d: string
  kind: 'couple' | 'lineage'
  style: LineStyle
}

export interface Layout {
  nodes: LayoutNode[]
  links: LayoutLink[]
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
  /** 'v' = parents above, 'h' = parents to the right. */
  orientation: 'v' | 'h'
}

export interface LayoutOptions {
  ancestors: number
  descendants: number
  siblings: boolean
  placeholders: boolean
  /** Which set of parents to draw for people who have several: personId → familyId. */
  parentChoice?: Record<string, string>
}

type Pt = [number, number]
interface RawLink {
  key: string
  kind: LayoutLink['kind']
  style?: LineStyle
  lines: Pt[][]
}

const isBirth = (pedigree?: string) => !pedigree || pedigree === 'birth'

interface DTree {
  id: string
  partners: string[] // drawn beside the card
  hiddenPartners: number // shown as a badge
  groups: { partner?: string; kids: DTree[]; adopted: boolean[] }[]
  divorced: Set<string> // partners the person is divorced from
  width: number
  unitW: number
  moreDown: number
}

interface ATree {
  id?: string
  placeholder?: 'father' | 'mother'
  childId: string
  father?: ATree
  mother?: ATree
  width: number
  moreUp: boolean
  adopted?: boolean // not a birth child of the parents drawn above
  divorced?: boolean // the parents drawn above are divorced
}

/** Sets of parents beyond the first (adoptive, step…), or undefined when there are none. */
function extraParents(g: FamilyGraph, id: string): number | undefined {
  return Math.max(0, g.parentFamiliesOf(id).length - 1) || undefined
}

/** Partners of `id` other than `except`. */
function otherPartners(g: FamilyGraph, id: string, except?: string): number {
  let n = 0
  for (const p of g.spouses(id)) if (p !== except) n++
  return n
}

export function layoutTree(g: FamilyGraph, focusId: string, opts: LayoutOptions): Layout {
  const nodes: LayoutNode[] = []
  const links: RawLink[] = []
  const seenKeys = new Map<string, number>()
  let budget = MAX_NODES

  const keyFor = (id: string) => {
    const n = seenKeys.get(id) || 0
    seenKeys.set(id, n + 1)
    return n ? `${id}#${n}` : id
  }
  const addNode = (n: Omit<LayoutNode, 'key'>) =>
    nodes.push({ ...n, key: n.id ? keyFor(n.id) : `ph-${n.placeholder?.relation}-${n.placeholder?.childId}` })

  // ── Descendants ──────────────────────────────────────────────────────────
  const buildD = (id: string, depth: number, path: Set<string>): DTree => {
    budget--
    const fams = g.familiesOf(id)
    const all: string[] = []
    const divorced = new Set<string>()
    for (const f of fams) {
      const p = g.partnerIn_(f, id)
      if (p && !all.includes(p)) all.push(p)
    }
    for (const p of all) if (g.isDivorced(g.coupleFamily(id, p))) divorced.add(p)
    // Only the focus shows partner cards; everyone below gets a badge.
    const partners = depth === 0 ? all : []
    budget -= partners.length
    const unitW = CARD_W + partners.length * (CARD_W + COUPLE_GAP)
    const groups: DTree['groups'] = []
    let moreDown = 0
    const childCount = fams.reduce((n, f) => n + f.children.length, 0)
    if (depth < opts.descendants && budget > childCount) {
      const nextPath = new Set(path).add(id)
      for (const f of fams) {
        const shown = f.children.filter(c => !nextPath.has(c.id))
        if (shown.length)
          groups.push({
            partner: g.partnerIn_(f, id),
            kids: shown.map(c => buildD(c.id, depth + 1, nextPath)),
            adopted: shown.map(c => !isBirth(c.pedigree)),
          })
      }
    } else {
      moreDown = childCount
    }
    const kidsW = groups.flatMap(gr => gr.kids).reduce((w, k, i) => w + k.width + (i ? SIB_GAP : 0), 0)
    return {
      id,
      partners,
      hiddenPartners: all.length - partners.length,
      groups,
      divorced,
      unitW,
      width: Math.max(unitW, kidsW),
      moreDown,
    }
  }

  /** Places a descendant subtree whose span starts at `left`. Returns the person's centre x. */
  const placeD = (t: DTree, left: number, y: number, role: NodeRole): number => {
    const unitLeft = left + (t.width - t.unitW) / 2
    const cx = unitLeft + CARD_W / 2
    addNode({
      id: t.id,
      x: cx,
      y,
      role,
      moreDown: t.moreDown || undefined,
      partners: t.hiddenPartners || undefined,
      otherParents: role === 'descendant' ? extraParents(g, t.id) : undefined,
    })
    const partnerX = new Map<string, number>()
    const partnerY = new Map<string, number>()
    const step =
      t.partners.length > 1 ? Math.min(COUPLE_STEP, (CARD_H / 2 + COUPLE_Y0 - 14) / (t.partners.length - 1)) : 0
    t.partners.forEach((p, i) => {
      const px = cx + (i + 1) * (CARD_W + COUPLE_GAP)
      const ly = y + COUPLE_Y0 - i * step
      partnerX.set(p, px)
      partnerY.set(p, ly)
      addNode({
        id: p,
        x: px,
        y,
        role: 'partner',
        moreUp: g.parentFamily(p) ? true : undefined,
        partners: otherPartners(g, p, t.id) || undefined,
        otherParents: extraParents(g, p),
      })
      // One line per partner, from this person straight to them (behind any partner in between).
      links.push({
        key: `c-${t.id}-${p}-${y}`,
        kind: 'couple',
        style: t.divorced.has(p) ? 'dotted' : 'solid',
        lines: [
          [
            [cx + CARD_W / 2, ly],
            [px - CARD_W / 2, ly],
          ],
        ],
      })
      // End ticks where the line disappears behind (and comes out of) a partner in between.
      if (i > 0) {
        const ticks: Pt[][] = []
        for (let j = 0; j < i; j++) {
          const jx = cx + (j + 1) * (CARD_W + COUPLE_GAP)
          for (const ex of [jx - CARD_W / 2 - 3, jx + CARD_W / 2 + 3])
            ticks.push([
              [ex, ly - TICK],
              [ex, ly + TICK],
            ])
        }
        links.push({ key: `ct-${t.id}-${p}-${y}`, kind: 'couple', lines: ticks })
      }
    })

    const allKids = t.groups.flatMap(gr => gr.kids)
    const kidsW = allKids.reduce((w, k, i) => w + k.width + (i ? SIB_GAP : 0), 0)
    let kx = left + (t.width - kidsW) / 2
    const childTop = y + ROW_H - CARD_H / 2
    t.groups.forEach((gr, gi) => {
      const px = gr.partner !== undefined ? partnerX.get(gr.partner) : undefined
      // From the middle of the couple line, or from under the card.
      const sx = px !== undefined ? px - (CARD_W + COUPLE_GAP) / 2 : cx
      const sy = px !== undefined ? partnerY.get(gr.partner!)! : y + CARD_H / 2
      const busY = y + CARD_H / 2 + (ROW_H - CARD_H) / 2 - (px !== undefined ? (t.groups.length - 1 - gi) * 8 : 0)
      const centres: number[] = []
      for (const k of gr.kids) {
        centres.push(placeD(k, kx, y + ROW_H, 'descendant'))
        kx += k.width + SIB_GAP
      }
      // Birth children on solid lines, adopted/foster/step children on dashed ones.
      const birth = centres.filter((_, i) => !gr.adopted[i])
      const other = centres.filter((_, i) => gr.adopted[i])
      if (birth.length)
        links.push({ key: `l-${t.id}-${gi}-${y}`, kind: 'lineage', lines: bus(sx, sy, busY, birth, childTop) })
      if (other.length)
        links.push({
          key: `la-${t.id}-${gi}-${y}`,
          kind: 'lineage',
          style: 'dashed',
          lines: bus(sx, sy, busY, other, childTop),
        })
    })
    return cx
  }

  // ── Ancestors ────────────────────────────────────────────────────────────
  const buildA = (id: string, depth: number, path: Set<string>): ATree => {
    budget--
    const fam = g.parentFamilyFor(id, opts.parentChoice)
    const { father, mother } = g.parentsIn(fam)
    const hasParents = !!(father || mother)
    if (depth >= opts.ancestors || path.has(id)) return { id, childId: id, width: CARD_W, moreUp: hasParents }
    const next = new Set(path).add(id)
    const fT = father
      ? buildA(father, depth + 1, next)
      : opts.placeholders && depth === 0
        ? { placeholder: 'father' as const, childId: id, width: CARD_W, moreUp: false }
        : undefined
    const mT = mother
      ? buildA(mother, depth + 1, next)
      : opts.placeholders && depth === 0
        ? { placeholder: 'mother' as const, childId: id, width: CARD_W, moreUp: false }
        : undefined
    const width = Math.max(CARD_W, (fT?.width ?? 0) + (mT?.width ?? 0) + (fT && mT ? COUPLE_GAP : 0))
    return {
      id,
      childId: id,
      father: fT,
      mother: mT,
      width,
      moreUp: false,
      adopted: !isBirth(g.pedigreeIn(fam, id)),
      divorced: g.isDivorced(fam),
    }
  }

  /** Lays out the parents above `t` within [left, left+width]; returns t's centre x. */
  const placeA = (t: ATree, left: number, y: number, draw: boolean, coParent?: string): number => {
    let fx: number | undefined, mx: number | undefined
    const fId = t.father?.id,
      mId = t.mother?.id
    if (t.father) fx = placeA(t.father, left, y - ROW_H, true, mId)
    if (t.mother) mx = placeA(t.mother, left + (t.father ? t.father.width + COUPLE_GAP : 0), y - ROW_H, true, fId)
    const cx = fx !== undefined && mx !== undefined ? (fx + mx) / 2 : (fx ?? mx ?? left + t.width / 2)
    if (draw) {
      if (t.placeholder)
        addNode({ id: '', x: cx, y, role: 'placeholder', placeholder: { relation: t.placeholder, childId: t.childId } })
      else
        addNode({
          id: t.id!,
          x: cx,
          y,
          role: 'ancestor',
          moreUp: t.moreUp || undefined,
          partners: otherPartners(g, t.id!, coParent) || undefined,
          otherParents: extraParents(g, t.id!),
        })
    }
    const py = y - ROW_H
    if (fx !== undefined && mx !== undefined) {
      links.push({
        key: `ac-${t.childId}-${y}`,
        kind: 'couple',
        style: t.father?.placeholder || t.mother?.placeholder ? 'dashed' : t.divorced ? 'dotted' : 'solid',
        lines: [
          [
            [fx + CARD_W / 2, py + COUPLE_Y0],
            [mx - CARD_W / 2, py + COUPLE_Y0],
          ],
        ],
      })
    }
    if (fx !== undefined || mx !== undefined) {
      const sx = fx !== undefined && mx !== undefined ? (fx + mx) / 2 : (fx ?? mx)!
      const sy = fx !== undefined && mx !== undefined ? py + COUPLE_Y0 : py + CARD_H / 2
      const dashed = !!(t.father?.placeholder && t.mother?.placeholder) || !!t.adopted
      links.push({
        key: `al-${t.childId}-${y}`,
        kind: 'lineage',
        style: dashed ? 'dashed' : 'solid',
        lines: bus(sx, sy, y - ROW_H / 2, [cx], y - CARD_H / 2),
      })
    }
    return cx
  }

  // ── Assemble around the focus ───────────────────────────────────────────
  if (!g.get(focusId)) return finish([], [], 'v')

  const d = buildD(focusId, 0, new Set())
  const start = nodes.length
  const focusX = placeD(d, 0, 0, 'focus')
  shift(nodes, links, start, 0, -focusX, 0)

  // Siblings on either side of the focus unit, in birth order.
  const sibX: number[] = []
  const sibIds: string[] = []
  if (opts.siblings) {
    const fam = g.parentFamilyFor(focusId, opts.parentChoice)
    if (fam) {
      const order = fam.children.map(c => c.id)
      const me = order.indexOf(focusId)
      const older = order
        .slice(0, me)
        .filter(id => id !== focusId)
        .reverse()
      const younger = order.slice(me + 1)
      const unitRight = CARD_W / 2 + d.partners.length * (CARD_W + COUPLE_GAP)
      const sib = (id: string, x: number) => {
        sibX.push(x)
        sibIds.push(id)
        addNode({
          id,
          x,
          y: 0,
          role: 'sibling',
          moreDown: g.children(id).length || undefined,
          partners: g.spouses(id).length || undefined,
          otherParents: extraParents(g, id),
        })
      }
      older.forEach((id, i) => sib(id, -CARD_W / 2 - SIB_GAP - CARD_W / 2 - i * (CARD_W + SIB_GAP)))
      younger.forEach((id, i) => sib(id, unitRight + SIB_GAP + CARD_W / 2 + i * (CARD_W + SIB_GAP)))
    }
  }

  if (opts.ancestors > 0) {
    const a = buildA(focusId, 0, new Set())
    const aStart = nodes.length
    const aLinkStart = links.length
    const ax = placeA(a, 0, 0, false)
    shift(nodes, links, aStart, aLinkStart, -ax, 0)
    // Re-route the parents' line so it also reaches the siblings.
    const last = links[links.length - 1]
    if (sibX.length && last?.key === `al-${focusId}-0`) {
      const [[sx, sy], [, busY]] = last.lines[0]
      if (last.style === 'dashed' && !a.adopted) {
        // Only placeholder parents: one dashed line to everyone.
        last.lines = bus(sx, sy, busY, [0, ...sibX], -CARD_H / 2)
      } else {
        // Each child gets a solid (birth) or dashed (adopted, step…) line.
        const fam = g.parentFamilyFor(focusId, opts.parentChoice)
        const kids = [{ id: focusId, x: 0 }, ...sibIds.map((id, i) => ({ id, x: sibX[i] }))]
        const birth = kids.filter(c => isBirth(g.pedigreeIn(fam, c.id))).map(c => c.x)
        const other = kids.filter(c => !isBirth(g.pedigreeIn(fam, c.id))).map(c => c.x)
        links.pop()
        if (birth.length)
          links.push({ key: last.key, kind: 'lineage', style: 'solid', lines: bus(sx, sy, busY, birth, -CARD_H / 2) })
        if (other.length)
          links.push({
            key: `${last.key}-a`,
            kind: 'lineage',
            style: 'dashed',
            lines: bus(sx, sy, busY, other, -CARD_H / 2),
          })
      }
    }
  } else {
    const focus = nodes.find(n => n.role === 'focus')
    if (focus && g.parentFamily(focusId)) focus.moreUp = true
  }
  const focusNode = nodes.find(n => n.role === 'focus')
  if (focusNode) focusNode.otherParents = extraParents(g, focusId)

  return finish(nodes, links, 'v')
}

// ── Pedigree (horizontal) ────────────────────────────────────────────────────

const COL_GAP = 64
const PED_VGAP = 18

interface PTree {
  id?: string
  placeholder?: 'father' | 'mother'
  childId: string
  father?: PTree
  mother?: PTree
  height: number
  moreUp: boolean
  adopted?: boolean
}

export function layoutPedigree(
  g: FamilyGraph,
  focusId: string,
  opts: { generations: number; placeholders: boolean; parentChoice?: Record<string, string> },
): Layout {
  const nodes: LayoutNode[] = []
  const links: RawLink[] = []
  if (!g.get(focusId)) return finish(nodes, links, 'h')

  const build = (id: string, depth: number, path: Set<string>): PTree => {
    const fam = g.parentFamilyFor(id, opts.parentChoice)
    const { father, mother } = g.parentsIn(fam)
    if (depth >= opts.generations || path.has(id))
      return { id, childId: id, height: CARD_H, moreUp: !!(father || mother) }
    const next = new Set(path).add(id)
    // Placeholders for the first two generations, where adding someone is likely.
    const ph = opts.placeholders && depth < 2 && depth + 1 <= opts.generations
    const fT = father
      ? build(father, depth + 1, next)
      : ph
        ? { placeholder: 'father' as const, childId: id, height: CARD_H, moreUp: false }
        : undefined
    const mT = mother
      ? build(mother, depth + 1, next)
      : ph
        ? { placeholder: 'mother' as const, childId: id, height: CARD_H, moreUp: false }
        : undefined
    const height = Math.max(CARD_H, (fT?.height ?? 0) + (mT?.height ?? 0) + (fT && mT ? PED_VGAP : 0))
    return {
      id,
      childId: id,
      father: fT,
      mother: mT,
      height,
      moreUp: false,
      adopted: !isBirth(g.pedigreeIn(fam, id)),
    }
  }

  const place = (t: PTree, top: number, depth: number, coParent?: string): number => {
    const x = depth * (CARD_W + COL_GAP)
    let fy: number | undefined, my: number | undefined
    if (t.father) fy = place(t.father, top, depth + 1, t.mother?.id)
    if (t.mother) my = place(t.mother, top + (t.father ? t.father.height + PED_VGAP : 0), depth + 1, t.father?.id)
    const cy = fy !== undefined && my !== undefined ? (fy + my) / 2 : (fy ?? my ?? top + t.height / 2)
    if (t.placeholder)
      nodes.push({
        key: `ph-${t.placeholder}-${t.childId}`,
        id: '',
        x,
        y: cy,
        role: 'placeholder',
        placeholder: { relation: t.placeholder, childId: t.childId },
      })
    else
      nodes.push({
        key: `${t.id}@${depth}-${Math.round(cy)}`,
        id: t.id!,
        x,
        y: cy,
        role: depth === 0 ? 'focus' : 'ancestor',
        moreUp: t.moreUp || undefined,
        partners: (depth === 0 ? g.spouses(t.id!).length : otherPartners(g, t.id!, coParent)) || undefined,
        otherParents: extraParents(g, t.id!),
      })
    const sx = x + CARD_W / 2,
      midX = sx + COL_GAP / 2,
      px = x + CARD_W + COL_GAP - CARD_W / 2
    const lines: Pt[][] = []
    for (const py of [fy, my])
      if (py !== undefined)
        lines.push([
          [sx, cy],
          [midX, cy],
          [midX, py],
          [px, py],
        ])
    if (lines.length) {
      const dashed = (!!(t.father?.placeholder || !t.father) && !!(t.mother?.placeholder || !t.mother)) || !!t.adopted
      links.push({
        key: `p-${t.childId}-${depth}-${Math.round(cy)}`,
        kind: 'lineage',
        style: dashed ? 'dashed' : 'solid',
        lines,
      })
    }
    return cy
  }

  const tree = build(focusId, 0, new Set())
  const cy = place(tree, 0, 0)
  shift(nodes, links, 0, 0, 0, -cy)
  return finish(nodes, links, 'h')
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Lines from (sx,sy) down to a bus at busY, across, and down to each child's top edge. */
function bus(sx: number, sy: number, busY: number, childXs: number[], childTop: number): Pt[][] {
  return childXs.map(
    x =>
      [
        [sx, sy],
        [sx, busY],
        [x, busY],
        [x, childTop],
      ] as Pt[],
  )
}

function shift(nodes: LayoutNode[], links: RawLink[], nodeFrom: number, linkFrom: number, dx: number, dy: number) {
  for (let i = nodeFrom; i < nodes.length; i++) {
    nodes[i].x += dx
    nodes[i].y += dy
  }
  for (let i = linkFrom; i < links.length; i++) {
    links[i].lines = links[i].lines.map(line => line.map(([x, y]) => [x + dx, y + dy] as Pt))
  }
}

function finish(nodes: LayoutNode[], raw: RawLink[], orientation: Layout['orientation']): Layout {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity
  for (const n of nodes) {
    minX = Math.min(minX, n.x - CARD_W / 2)
    maxX = Math.max(maxX, n.x + CARD_W / 2)
    minY = Math.min(minY, n.y - CARD_H / 2)
    maxY = Math.max(maxY, n.y + CARD_H / 2)
  }
  if (!nodes.length) minX = maxX = minY = maxY = 0
  const links = raw.map(l => ({
    key: l.key,
    kind: l.kind,
    style: l.style ?? 'solid',
    d: l.lines.map(roundedPath).join(' '),
  }))
  return { nodes, links, bounds: { minX, maxX, minY, maxY }, orientation }
}

const r = (n: number) => Math.round(n * 10) / 10

/** An orthogonal polyline as an SVG path with rounded corners. */
export function roundedPath(input: Pt[]): string {
  // Drop repeated and collinear points.
  const pts: Pt[] = []
  for (const p of input) {
    const last = pts[pts.length - 1]
    if (last && Math.abs(last[0] - p[0]) < 0.5 && Math.abs(last[1] - p[1]) < 0.5) continue
    if (pts.length >= 2) {
      const a = pts[pts.length - 2],
        b = last!
      const cross = (b[0] - a[0]) * (p[1] - b[1]) - (b[1] - a[1]) * (p[0] - b[0])
      if (Math.abs(cross) < 0.5) {
        pts[pts.length - 1] = p
        continue
      }
    }
    pts.push(p)
  }
  if (!pts.length) return ''
  let d = `M${r(pts[0][0])},${r(pts[0][1])}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1],
      [x, y] = pts[i],
      [nx, ny] = pts[i + 1]
    const l1 = Math.hypot(x - px, y - py),
      l2 = Math.hypot(nx - x, ny - y)
    const k = Math.min(CORNER, l1 / 2, l2 / 2)
    if (k < 0.5) {
      d += ` L${r(x)},${r(y)}`
      continue
    }
    const ax = x - ((x - px) / l1) * k,
      ay = y - ((y - py) / l1) * k
    const bx = x + ((nx - x) / l2) * k,
      by = y + ((ny - y) / l2) * k
    d += ` L${r(ax)},${r(ay)} Q${r(x)},${r(y)} ${r(bx)},${r(by)}`
  }
  const end = pts[pts.length - 1]
  return d + ` L${r(end[0])},${r(end[1])}`
}
