import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { importGedcomText } from '../gedcom/import'
import { FamilyGraph } from '../graph'
import { layoutTree, layoutPedigree, roundedPath, CARD_W, CARD_H, type Layout } from '../tree-layout'
import { layoutFan } from '../fan-layout'
import type { GraphPayload } from '../graph-types'

function sampleGraph() {
  const { data } = importGedcomText(
    readFileSync(join(__dirname, '../gedcom/__tests__/fixtures/myheritage-sample.ged'), 'utf8'),
  )
  return new FamilyGraph({
    people: data.persons.map(p => ({
      id: p.id,
      given: p.givenName,
      surname: p.surname,
      sex: p.sex,
      living: p.isLiving,
    })),
    families: data.families.map(f => ({
      id: f.id,
      p1: f.partner1Id,
      p2: f.partner2Id,
      children: f.children.map(c => ({ id: c.personId, pedigree: c.pedigree })),
    })),
    version: '1',
  })
}

/** Deterministic random tree: founders, marriages, 0-6 kids, some remarriages. */
function bigGraph(target: number): GraphPayload {
  let seed = 42
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const people: GraphPayload['people'] = []
  const families: GraphPayload['families'] = []
  const add = (sex: 'M' | 'F') => {
    const id = `p${people.length}`
    people.push({ id, given: id, surname: 'X', sex, living: false })
    return id
  }
  let generation = [add('M'), add('M')]
  while (people.length < target) {
    const next: string[] = []
    for (const person of generation) {
      const marriages = rnd() < 0.15 ? 2 : 1
      for (let m = 0; m < marriages && people.length < target; m++) {
        const sex = people.find(p => p.id === person)!.sex
        const spouse = add(sex === 'M' ? 'F' : 'M')
        const kids: string[] = []
        const n = Math.floor(rnd() * 6)
        for (let k = 0; k < n && people.length < target; k++) kids.push(add(rnd() < 0.5 ? 'M' : 'F'))
        families.push({
          id: `f${families.length}`,
          p1: sex === 'M' ? person : spouse,
          p2: sex === 'M' ? spouse : person,
          children: kids.map(id => ({ id })),
        })
        next.push(...kids)
      }
    }
    if (!next.length) break
    generation = next
  }
  return { people, families, version: '1' }
}

function assertNoOverlap(l: Layout) {
  const sorted = [...l.nodes].sort((a, b) => a.y - b.y || a.x - b.x)
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1],
      b = sorted[i]
    if (Math.abs(a.y - b.y) < CARD_H)
      expect(Math.abs(a.x - b.x), `${a.key} overlaps ${b.key}`).toBeGreaterThanOrEqual(CARD_W)
  }
}

describe('family graph', () => {
  const g = sampleGraph()
  it('finds relatives', () => {
    expect(g.parents('@I3@')).toEqual({ father: '@I1@', mother: '@I2@' })
    expect(g.spouses('@I2@').sort()).toEqual(['@I1@', '@I5@'])
    expect(g.siblings('@I3@')).toEqual([{ id: '@I6@', half: true }])
  })
  it('names relationships', () => {
    expect(g.relationship('@I4@', '@I1@')).toBe('grandfather')
    expect(g.relationship('@I1@', '@I4@')).toBe('granddaughter')
    expect(g.relationship('@I1@', '@I2@')).toBe('wife')
    expect(g.relationship('@I7@', '@I1@')).toBe('father-in-law')
  })
  it('searches accent- and case-insensitively', () => {
    expect(g.search('saad')[0].id).toBe('@I3@')
    expect(g.search('raji mod')[0].id).toBe('@I1@')
  })
})

describe('tree layout', () => {
  it('never overlaps cards on the sample', () => {
    const g = sampleGraph()
    for (const id of g.people.keys())
      assertNoOverlap(layoutTree(g, id, { ancestors: 4, descendants: 4, siblings: true, placeholders: true }))
  })

  it('handles a 3,000 person tree quickly and without overlaps', () => {
    const g = new FamilyGraph(bigGraph(3000))
    const t0 = performance.now()
    const l = layoutTree(g, 'p0', { ancestors: 4, descendants: 4, siblings: true, placeholders: false })
    const ms = performance.now() - t0
    expect(l.nodes.length).toBeGreaterThan(50)
    expect(l.nodes.length).toBeLessThanOrEqual(1300)
    expect(ms).toBeLessThan(200)
    assertNoOverlap(l)
    // Deep focus in the middle of the tree.
    const mid = g.people.get('p1500') ? 'p1500' : 'p100'
    assertNoOverlap(layoutTree(g, mid, { ancestors: 5, descendants: 3, siblings: true, placeholders: true }))
  })
})

function assertNoOverlapAny(l: Layout) {
  for (let i = 0; i < l.nodes.length; i++)
    for (let j = i + 1; j < l.nodes.length; j++) {
      const a = l.nodes[i],
        b = l.nodes[j]
      const overlap = Math.abs(a.x - b.x) < CARD_W && Math.abs(a.y - b.y) < CARD_H
      expect(overlap, `${a.key} overlaps ${b.key}`).toBe(false)
    }
}

describe('chart conventions', () => {
  it('draws only the focus partners; descendants get a couple badge', () => {
    const g = new FamilyGraph(bigGraph(400))
    const l = layoutTree(g, 'p0', { ancestors: 0, descendants: 3, siblings: false, placeholders: false })
    const partners = l.nodes.filter(n => n.role === 'partner')
    expect(partners.length).toBe(g.spouses('p0').length)
    const married = l.nodes.filter(n => n.role === 'descendant' && g.spouses(n.id).length)
    expect(married.length).toBeGreaterThan(0)
    for (const n of married) expect(n.partners).toBe(g.spouses(n.id).length)
    assertNoOverlap(l)
  })

  it('lays out a pedigree left to right without overlaps', () => {
    const g = new FamilyGraph(bigGraph(3000))
    const deep = [...g.people.keys()]
      .reverse()
      .find(id => g.parents(id).father && g.parents(g.parents(id).father!).father)!
    const l = layoutPedigree(g, deep, { generations: 5, placeholders: true })
    expect(l.orientation).toBe('h')
    const focus = l.nodes.find(n => n.role === 'focus')!
    expect(focus.x).toBe(0)
    expect(focus.y).toBe(0)
    for (const n of l.nodes) if (n !== focus) expect(n.x).toBeGreaterThan(0)
    assertNoOverlapAny(l)
  })

  it('builds fan-chart sectors per generation', () => {
    const g = new FamilyGraph(bigGraph(3000))
    const deep = [...g.people.keys()]
      .reverse()
      .find(id => g.parents(id).father && g.parents(g.parents(id).father!).father)!
    const fan = layoutFan(g, deep, 4, false)
    const { father, mother } = g.parents(deep)
    expect(fan.slots.find(s => s.gen === 1 && s.relation === 'father')?.id).toBe(father)
    expect(fan.slots.find(s => s.gen === 1 && s.relation === 'mother')?.id).toBe(mother)
    for (const s of fan.slots) {
      expect(s.a1 - s.a0).toBeCloseTo(240 / 2 ** s.gen)
      expect(s.gen).toBeLessThanOrEqual(4)
    }
  })

  it('rounds connector corners', () => {
    expect(
      roundedPath([
        [0, 0],
        [0, 50],
        [100, 50],
        [100, 100],
      ]),
    ).toBe('M0,0 L0,40 Q0,50 10,50 L90,50 Q100,50 100,60 L100,100')
    // A straight drop stays straight.
    expect(
      roundedPath([
        [0, 0],
        [0, 50],
        [0, 50],
        [0, 100],
      ]),
    ).toBe('M0,0 L0,100')
  })
})
