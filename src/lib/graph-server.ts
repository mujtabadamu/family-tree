import 'server-only'
import { db } from './db'
import { formatYear } from './gedcom/dates'
import { visibilityFor, PRIVATE_NAME } from './privacy'
import type { CurrentUser } from './auth'
import type { GraphPayload, GPerson } from './graph-types'

/** Cheap fingerprint of the tree: changes whenever any person or family changes. */
export async function treeVersion(): Promise<string> {
  const [p, f, c] = await Promise.all([
    db.person.aggregate({ _max: { updatedAt: true }, _count: true }),
    db.family.aggregate({ _max: { updatedAt: true }, _count: true }),
    db.familyChild.count(),
  ])
  return [p._count, p._max.updatedAt?.getTime() ?? 0, f._count, f._max.updatedAt?.getTime() ?? 0, c].join('-')
}

export async function loadGraph(viewer: CurrentUser | null): Promise<GraphPayload> {
  const [people, families, version] = await Promise.all([
    db.person.findMany({
      select: {
        id: true,
        givenName: true,
        surname: true,
        nickname: true,
        prefix: true,
        sex: true,
        isLiving: true,
        isPrivate: true,
        birthDate: true,
        deathDate: true,
        birthPlace: true,
        photoUrl: true,
      },
    }),
    db.family.findMany({
      select: {
        id: true,
        partner1Id: true,
        partner2Id: true,
        status: true,
        marriageDate: true,
        children: { select: { childId: true, pedigree: true }, orderBy: { sortOrder: 'asc' } },
      },
    }),
    treeVersion(),
  ])

  const gpeople: GPerson[] = people.map(p => {
    const vis = visibilityFor(p, viewer)
    if (vis === 'hidden') return { id: p.id, given: PRIVATE_NAME, surname: '', sex: 'U', living: true, hidden: true }
    const base: GPerson = {
      id: p.id,
      given: p.givenName,
      surname: p.surname,
      sex: p.sex,
      living: p.isLiving,
      nick: p.nickname || undefined,
      prefix: p.prefix || undefined,
    }
    if (vis === 'name-only') return base
    return {
      ...base,
      born: formatYear(p.birthDate) || undefined,
      died: formatYear(p.deathDate) || undefined,
      birthPlace: p.birthPlace || undefined,
      photo: p.photoUrl || undefined,
    }
  })

  // Default starting point: the signed-in user's own profile, else the person
  // with the most descendants among the oldest generation.
  const rootId =
    viewer?.personId && people.some(p => p.id === viewer.personId) ? viewer.personId : pickRoot(people, families)

  return {
    people: gpeople,
    families: families.map(f => ({
      id: f.id,
      p1: f.partner1Id ?? undefined,
      p2: f.partner2Id ?? undefined,
      status: f.status ?? undefined,
      married: viewer ? formatYear(f.marriageDate) || undefined : undefined,
      children: f.children.map(c => ({ id: c.childId, pedigree: c.pedigree ?? undefined })),
    })),
    version,
    rootId,
  }
}

function pickRoot(
  people: { id: string }[],
  families: { partner1Id: string | null; partner2Id: string | null; children: { childId: string }[] }[],
): string | undefined {
  if (!people.length) return undefined
  const childrenOf = new Map<string, string[]>()
  const hasParents = new Set<string>()
  for (const f of families) {
    for (const p of [f.partner1Id, f.partner2Id]) {
      if (!p) continue
      const list = childrenOf.get(p) || []
      list.push(...f.children.map(c => c.childId))
      childrenOf.set(p, list)
    }
    for (const c of f.children) hasParents.add(c.childId)
  }
  // Approximate descendant counts with a memoized walk (shared lines count twice,
  // which is fine for picking a starting point).
  const memo = new Map<string, number>()
  const visiting = new Set<string>()
  const count = (id: string): number => {
    const known = memo.get(id)
    if (known !== undefined) return known
    if (visiting.has(id)) return 0 // guard against bad data loops
    visiting.add(id)
    let n = 0
    for (const c of new Set(childrenOf.get(id) || [])) n += 1 + count(c)
    visiting.delete(id)
    memo.set(id, n)
    return n
  }
  let best: string | undefined
  let bestCount = -1
  for (const p of people) {
    if (hasParents.has(p.id) || !childrenOf.has(p.id)) continue
    const n = count(p.id)
    if (n > bestCount) {
      bestCount = n
      best = p.id
    }
  }
  return best ?? people[0].id
}
