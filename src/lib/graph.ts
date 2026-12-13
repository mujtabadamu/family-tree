// In-memory index over the compact graph: fast relative lookups for the tree
// view, search and relationship naming. Pure: no React, no DB.

import { hasEnded } from './relationship'
import type { GraphPayload, GPerson, GFamily } from './graph-types'

export class FamilyGraph {
  readonly people = new Map<string, GPerson>()
  readonly families = new Map<string, GFamily>()
  private partnerIn = new Map<string, GFamily[]>()
  private childIn = new Map<string, GFamily[]>()

  constructor(data: GraphPayload) {
    for (const p of data.people) this.people.set(p.id, p)
    for (const f of data.families) {
      this.families.set(f.id, f)
      for (const pid of [f.p1, f.p2]) if (pid) push(this.partnerIn, pid, f)
      for (const c of f.children) push(this.childIn, c.id, f)
    }
  }

  get(id: string) {
    return this.people.get(id)
  }

  /** Families where the person is a partner, oldest marriage first. */
  familiesOf(id: string): GFamily[] {
    return this.partnerIn.get(id) || []
  }

  /** Families where the person is a child (birth family first). */
  parentFamiliesOf(id: string): GFamily[] {
    const fams = this.childIn.get(id) || []
    if (fams.length < 2) return fams
    return [...fams].sort((a, b) => rank(a, id) - rank(b, id))
  }

  /** Primary parent family (birth over adoptive/step). */
  parentFamily(id: string): GFamily | undefined {
    return this.parentFamiliesOf(id)[0]
  }

  partnerIn_(f: GFamily, id: string): string | undefined {
    return f.p1 === id ? f.p2 : f.p1
  }

  /**
   * The parent family to draw for a person: `choice` (familyId per person) picks one of
   * several sets of parents, otherwise the birth family.
   */
  parentFamilyFor(id: string, choice?: Record<string, string>): GFamily | undefined {
    const fams = this.parentFamiliesOf(id)
    return (choice?.[id] && fams.find(f => f.id === choice[id])) || fams[0]
  }

  /** How `childId` belongs to family `f`: birth (default), adopted, foster, step… */
  pedigreeIn(f: GFamily | undefined, childId: string): string {
    return f?.children.find(c => c.id === childId)?.pedigree || 'birth'
  }

  /** The couple of `f` has split up (divorced, separated, annulled): drawn with the broken line. */
  isDivorced(f: GFamily | undefined): boolean {
    return hasEnded(f?.status)
  }

  /** The family in which `a` and `b` are partners (latest one if several). */
  coupleFamily(a: string, b: string): GFamily | undefined {
    return this.familiesOf(a).findLast(f => this.partnerIn_(f, a) === b)
  }

  parents(id: string, choice?: Record<string, string>): { father?: string; mother?: string } {
    return this.parentsIn(this.parentFamilyFor(id, choice))
  }

  /** Father and mother of a family, fixing husband/wife order when sex says otherwise. */
  parentsIn(f: GFamily | undefined): { father?: string; mother?: string } {
    if (!f) return {}
    let father = f.p1,
      mother = f.p2
    if (father && this.get(father)?.sex === 'F' && (!mother || this.get(mother)?.sex !== 'F'))
      [father, mother] = [mother, father]
    if (mother && this.get(mother)?.sex === 'M' && !father) [father, mother] = [mother, undefined]
    return { father, mother }
  }

  spouses(id: string): string[] {
    const out: string[] = []
    for (const f of this.familiesOf(id)) {
      const s = this.partnerIn_(f, id)
      if (s && !out.includes(s)) out.push(s)
    }
    return out
  }

  children(id: string): string[] {
    const out: string[] = []
    for (const f of this.familiesOf(id)) for (const c of f.children) if (!out.includes(c.id)) out.push(c.id)
    return out
  }

  /** Full and half siblings, excluding the person. */
  siblings(id: string): { id: string; half: boolean }[] {
    const primary = this.parentFamily(id)
    const out: { id: string; half: boolean }[] = []
    const seen = new Set([id])
    if (primary)
      for (const c of primary.children)
        if (!seen.has(c.id)) {
          seen.add(c.id)
          out.push({ id: c.id, half: false })
        }
    // Half siblings: other families of either parent.
    for (const parent of [primary?.p1, primary?.p2]) {
      if (!parent) continue
      for (const f of this.familiesOf(parent)) {
        if (f === primary) continue
        for (const c of f.children)
          if (!seen.has(c.id)) {
            seen.add(c.id)
            out.push({ id: c.id, half: true })
          }
      }
    }
    return out
  }

  /** Breadth-first relationship path, then a plain-English name for it. */
  relationship(fromId: string, toId: string): string | null {
    if (fromId === toId) return 'same person'
    const path = this.path(fromId, toId)
    if (!path) return null
    return describePath(path, this.get(toId)?.sex ?? 'U')
  }

  private path(fromId: string, toId: string): Step[] | null {
    const prev = new Map<string, { from: string; step: Step }>()
    const queue = [fromId]
    const seen = new Set([fromId])
    // Prefer blood relationships: expand parent/child edges before spouse edges.
    while (queue.length) {
      const cur = queue.shift()!
      if (cur === toId) break
      const edges: [string, Step][] = []
      for (const f of this.parentFamiliesOf(cur)) for (const p of [f.p1, f.p2]) if (p) edges.push([p, 'up'])
      for (const c of this.children(cur)) edges.push([c, 'down'])
      for (const s of this.spouses(cur)) edges.push([s, 'spouse'])
      for (const [n, step] of edges) {
        if (seen.has(n)) continue
        seen.add(n)
        prev.set(n, { from: cur, step })
        queue.push(n)
      }
      if (seen.size > 200_000) break
    }
    if (!prev.has(toId)) return null
    const steps: Step[] = []
    for (let at = toId; at !== fromId;) {
      const p = prev.get(at)!
      steps.unshift(p.step)
      at = p.from
    }
    return steps
  }

  search(query: string, limit = 20): GPerson[] {
    const q = normalize(query)
    if (!q) return []
    const terms = q.split(' ')
    const scored: { p: GPerson; score: number }[] = []
    for (const p of this.people.values()) {
      if (p.hidden) continue
      const hay = normalize(`${p.prefix ?? ''} ${p.given} ${p.surname} ${p.nick ?? ''}`)
      if (!terms.every(t => hay.includes(t))) continue
      const full = normalize(`${p.given} ${p.surname}`)
      let score = 0
      if (full === q) score += 100
      if (full.startsWith(q)) score += 50
      if (hay.split(' ').some(w => w.startsWith(terms[0]))) score += 20
      score -= full.length / 100
      scored.push({ p, score })
    }
    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, limit).map(s => s.p)
  }
}

type Step = 'up' | 'down' | 'spouse'

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const list = m.get(k)
  if (list) list.push(v)
  else m.set(k, [v])
}

function rank(f: GFamily, childId: string): number {
  const ped = f.children.find(c => c.id === childId)?.pedigree
  return !ped || ped === 'birth' ? 0 : ped === 'adopted' ? 1 : 2
}

export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function displayName(p?: GPerson, opts: { prefix?: boolean } = {}): string {
  if (!p) return 'Unknown'
  const name = [opts.prefix ? p.prefix : '', p.given, p.surname].filter(Boolean).join(' ').trim()
  return name || 'Unknown'
}

export function lifespan(p?: GPerson): string {
  if (!p) return ''
  if (!p.born && !p.died) return p.living ? '' : 'Deceased'
  if (p.living) return p.born ? `b. ${p.born}` : ''
  return `${p.born || '?'} – ${p.died || '?'}`
}

// ─── Relationship naming ─────────────────────────────────────────────────────

const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth']
const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times']

function gendered(sex: string, m: string, f: string, n: string) {
  return sex === 'M' ? m : sex === 'F' ? f : n
}

function greats(n: number) {
  return n <= 0 ? '' : n === 1 ? 'great-' : `${n}× great-`
}

function describePath(steps: Step[], sex: string): string {
  // Peel spouse steps at the ends into "-in-law" / "spouse of".
  let inLaw = false
  let core = steps
  if (core[0] === 'spouse' && core.length > 1) {
    core = core.slice(1)
    inLaw = true
  }
  if (core[core.length - 1] === 'spouse' && core.length > 1) {
    core = core.slice(0, -1)
    inLaw = true
  }
  if (core.includes('spouse')) {
    if (steps.length === 1) return gendered(sex, 'husband', 'wife', 'spouse')
    return 'related by marriage'
  }
  // Collapse into up-count then down-count (any up after down means a weird path).
  let ups = 0,
    downs = 0,
    i = 0
  while (core[i] === 'up') {
    ups++
    i++
  }
  while (core[i] === 'down') {
    downs++
    i++
  }
  if (i !== core.length) return 'distant relative'

  let name: string
  if (downs === 0) {
    name =
      ups === 1
        ? gendered(sex, 'father', 'mother', 'parent')
        : ups === 2
          ? gendered(sex, 'grandfather', 'grandmother', 'grandparent')
          : greats(ups - 2) + gendered(sex, 'grandfather', 'grandmother', 'grandparent')
  } else if (ups === 0) {
    name =
      downs === 1
        ? gendered(sex, 'son', 'daughter', 'child')
        : downs === 2
          ? gendered(sex, 'grandson', 'granddaughter', 'grandchild')
          : greats(downs - 2) + gendered(sex, 'grandson', 'granddaughter', 'grandchild')
  } else if (ups === 1 && downs === 1) {
    name = gendered(sex, 'brother', 'sister', 'sibling')
  } else if (downs === 1) {
    name = greats(ups - 2) + gendered(sex, 'uncle', 'aunt', 'aunt/uncle')
    if (ups > 2) name = greats(ups - 3) + 'grand' + gendered(sex, 'uncle', 'aunt', 'aunt/uncle')
  } else if (ups === 1) {
    name = gendered(sex, 'nephew', 'niece', 'nibling')
    if (downs > 2) name = greats(downs - 3) + 'grand' + name
  } else {
    const degree = Math.min(ups, downs) - 1
    const removed = Math.abs(ups - downs)
    name = `${ORD[degree] || degree + 'th'} cousin${removed ? ` ${TIMES[removed] || removed + ' times'} removed` : ''}`
  }
  if (!inLaw) return name
  const simple = ['father', 'mother', 'parent', 'son', 'daughter', 'child', 'brother', 'sister', 'sibling']
  return simple.includes(name) ? `${name}-in-law` : `${name} (by marriage)`
}
