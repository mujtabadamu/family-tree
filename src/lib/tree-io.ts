// Moves whole trees between the database and the GEDCOM model.
import 'server-only'
import { randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { db } from './db'
import { dateSortKey } from './gedcom/dates'
import type { TreeData, TreeEvent, TreeCitation, TreePerson } from './gedcom/model'

const CHUNK = 1000
const newId = () => randomUUID().replace(/-/g, '').slice(0, 25)

// A type alias (not interface) so it can be stored in a Prisma Json column.
export type ImportPlan = {
  totals: { persons: number; families: number; events: number; sources: number; media: number }
  created: number
  updated: number
  removed: number
  removedSample: string[]
  livingCount: number
  surnames: { name: string; count: number }[]
  dateRange: { from?: number; to?: number }
}

interface Matching {
  idFor: Map<string, string> // file person id (xref) -> db id
  plan: ImportPlan
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
function sameName(a: { givenName: string; surname: string }, b: { givenName: string; surname: string }) {
  return norm(a.givenName) === norm(b.givenName) && norm(a.surname) === norm(b.surname)
}

async function matchPersons(data: TreeData): Promise<Matching> {
  const existing = await db.person.findMany({
    select: { id: true, uid: true, xref: true, givenName: true, surname: true },
  })
  const byUid = new Map(existing.filter(e => e.uid).map(e => [e.uid!, e]))
  const byXref = new Map(existing.filter(e => e.xref).map(e => [e.xref!, e]))
  const used = new Set<string>()
  const idFor = new Map<string, string>()
  let updated = 0

  for (const p of data.persons) {
    let hit = p.uid ? byUid.get(p.uid) : undefined
    // Fall back to the GEDCOM id, but only for the same person: record numbers like
    // @I1@ are reused by every file, so the name must match and no uid may contradict.
    if (!hit) {
      const x = byXref.get(p.id)
      if (x && (!x.uid || !p.uid) && sameName(x, p)) hit = x
    }
    if (hit && !used.has(hit.id)) {
      used.add(hit.id)
      idFor.set(p.id, hit.id)
      updated++
    } else {
      idFor.set(p.id, newId())
    }
  }
  const removedList = existing.filter(e => !used.has(e.id))

  const surnameCounts = new Map<string, number>()
  let from: number | undefined, to: number | undefined
  for (const p of data.persons) {
    if (p.surname) surnameCounts.set(p.surname, (surnameCounts.get(p.surname) || 0) + 1)
    const y = dateSortKey(p.birth?.date)
    if (y) {
      const yr = Math.floor(y / 10000)
      from = Math.min(from ?? yr, yr)
      to = Math.max(to ?? yr, yr)
    }
  }

  const countEvents = (evs: TreeEvent[]) => evs.length
  return {
    idFor,
    plan: {
      totals: {
        persons: data.persons.length,
        families: data.families.length,
        sources: data.sources.length,
        events:
          data.persons.reduce((n, p) => n + countEvents(p.events) + (p.birth ? 1 : 0) + (p.death ? 1 : 0), 0) +
          data.families.reduce((n, f) => n + f.events.length + (f.marriage ? 1 : 0) + (f.divorce ? 1 : 0), 0),
        media: data.persons.reduce((n, p) => n + p.media.length, 0),
      },
      created: data.persons.length - updated,
      updated,
      removed: removedList.length,
      removedSample: removedList.slice(0, 12).map(e => `${e.givenName} ${e.surname}`.trim()),
      livingCount: data.persons.filter(p => p.isLiving).length,
      surnames: [...surnameCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([name, count]) => ({ name, count })),
      dateRange: { from, to },
    },
  }
}

export async function planImport(data: TreeData): Promise<ImportPlan> {
  return (await matchPersons(data)).plan
}

function primaryPhoto(p: TreePerson): string | null {
  const isImage = (u: string, f?: string) =>
    /^https?:\/\//i.test(u) &&
    (/^(jpe?g|png|gif|webp|bmp|heic)$/i.test(f || '') || /\.(jpe?g|png|gif|webp|bmp)(\?|$)/i.test(u))
  const prim = p.media.find(m => m.isPrimary && isImage(m.url, m.format))
  return (prim || p.media.find(m => isImage(m.url, m.format)))?.url ?? null
}

/**
 * Replace the tree with the file's contents. People matched by MyHeritage _UID
 * (or GEDCOM id) keep their database id, so links and bookmarks keep working.
 */
export async function applyImport(data: TreeData): Promise<ImportPlan> {
  const { idFor, plan } = await matchPersons(data)
  const sourceIdFor = new Map(data.sources.map(s => [s.id, newId()]))

  const persons: Prisma.PersonCreateManyInput[] = []
  const families: Prisma.FamilyCreateManyInput[] = []
  const familyChildren: Prisma.FamilyChildCreateManyInput[] = []
  const events: Prisma.EventCreateManyInput[] = []
  const citations: Prisma.CitationCreateManyInput[] = []
  const media: Prisma.MediaCreateManyInput[] = []

  const addCitations = (cits: TreeCitation[], owner: Partial<Prisma.CitationCreateManyInput>) => {
    for (const c of cits) {
      citations.push({
        id: newId(),
        sourceId: c.sourceId ? (sourceIdFor.get(c.sourceId) ?? null) : null,
        page: c.page ?? null,
        text: c.text ?? null,
        ...owner,
      })
    }
  }
  const addEvent = (ev: TreeEvent, owner: { personId?: string; familyId?: string }, order: number) => {
    const id = newId()
    events.push({
      id,
      ...owner,
      tag: ev.tag,
      label: ev.label ?? null,
      date: ev.date ?? null,
      dateSort: dateSortKey(ev.date),
      place: ev.place ?? null,
      value: ev.value ?? null,
      notes: ev.notes ?? null,
      latitude: ev.latitude ?? null,
      longitude: ev.longitude ?? null,
      sortOrder: order,
    })
    addCitations(ev.citations, { eventId: id })
  }

  for (const p of data.persons) {
    const id = idFor.get(p.id)!
    persons.push({
      id,
      uid: p.uid ?? null,
      xref: p.id,
      givenName: p.givenName,
      surname: p.surname,
      marriedName: p.marriedName ?? null,
      nickname: p.nickname ?? null,
      prefix: p.prefix ?? null,
      suffix: p.suffix ?? null,
      sex: p.sex,
      isLiving: p.isLiving,
      isPrivate: p.isPrivate,
      birthDate: p.birth?.date ?? null,
      birthSort: dateSortKey(p.birth?.date),
      birthPlace: p.birth?.place ?? null,
      deathDate: p.death?.date ?? null,
      deathSort: dateSortKey(p.death?.date),
      deathPlace: p.death?.place ?? null,
      photoUrl: primaryPhoto(p),
      notes: p.notes ?? null,
    })
    // Birth/death keep their notes, coordinates and citations as events too,
    // flagged by tag; the Person columns are the fast-path summary.
    if (p.birth) addEvent(p.birth, { personId: id }, 0)
    p.events.forEach((ev, i) => addEvent(ev, { personId: id }, i + 1))
    if (p.death) addEvent(p.death, { personId: id }, 10_000)
    addCitations(p.citations, { personId: id })
    p.media.forEach((m, i) =>
      media.push({
        id: newId(),
        personId: id,
        url: m.url,
        title: m.title ?? null,
        format: m.format ?? null,
        isPrimary: !!m.isPrimary,
        sortOrder: i,
      }),
    )
  }

  for (const f of data.families) {
    const id = newId()
    families.push({
      id,
      uid: f.uid ?? null,
      xref: f.id,
      partner1Id: f.partner1Id ? (idFor.get(f.partner1Id) ?? null) : null,
      partner2Id: f.partner2Id ? (idFor.get(f.partner2Id) ?? null) : null,
      status: f.status ?? null,
      marriageDate: f.marriage?.date ?? null,
      marriageSort: dateSortKey(f.marriage?.date),
      marriagePlace: f.marriage?.place ?? null,
      divorceDate: f.divorce?.date ?? null,
      notes: f.notes ?? null,
    })
    if (f.marriage) addEvent(f.marriage, { familyId: id }, 0)
    f.events.forEach((ev, i) => addEvent(ev, { familyId: id }, i + 1))
    if (f.divorce) addEvent(f.divorce, { familyId: id }, 10_000)
    addCitations(f.citations, { familyId: id })
    f.children.forEach((c, i) =>
      familyChildren.push({
        familyId: id,
        childId: idFor.get(c.personId)!,
        pedigree: c.pedigree ?? null,
        sortOrder: i,
      }),
    )
  }

  const sources: Prisma.SourceCreateManyInput[] = data.sources.map(s => ({
    id: sourceIdFor.get(s.id)!,
    xref: s.id,
    title: s.title,
    author: s.author ?? null,
    publication: s.publication ?? null,
    text: s.text ?? null,
    url: s.url ?? null,
  }))

  await db.$transaction(
    async tx => {
      // Families first (they reference people with SET NULL), then sources and people;
      // events, media, citations and child links cascade.
      await tx.family.deleteMany()
      await tx.source.deleteMany()
      await tx.person.deleteMany()

      for (const [rows, model] of [
        [persons, tx.person],
        [sources, tx.source],
        [families, tx.family],
        [familyChildren, tx.familyChild],
        [events, tx.event],
        [citations, tx.citation],
        [media, tx.media],
      ] as const) {
        for (let i = 0; i < rows.length; i += CHUNK) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (model as any).createMany({ data: rows.slice(i, i + CHUNK) })
        }
      }
      // Drop "this is me" links to people that no longer exist.
      await tx.$executeRaw`UPDATE "User" SET "personId" = NULL
      WHERE "personId" IS NOT NULL AND "personId" NOT IN (SELECT id FROM "Person")`
    },
    { timeout: 5 * 60_000, maxWait: 30_000 },
  )

  return plan
}

/** Load the whole tree from the database as GEDCOM model data (for export). */
export async function loadTreeData(): Promise<TreeData> {
  const [persons, families, sources] = await Promise.all([
    db.person.findMany({
      orderBy: [{ surname: 'asc' }, { givenName: 'asc' }],
      include: {
        events: { orderBy: { sortOrder: 'asc' }, include: { citations: true } },
        media: { orderBy: { sortOrder: 'asc' } },
        citations: true,
      },
    }),
    db.family.findMany({
      include: {
        events: { orderBy: { sortOrder: 'asc' }, include: { citations: true } },
        children: { orderBy: { sortOrder: 'asc' } },
        citations: true,
      },
    }),
    db.source.findMany(),
  ])

  type DbCit = { sourceId: string | null; page: string | null; text: string | null }
  const cits = (cs: DbCit[]): TreeCitation[] =>
    cs.map(c => ({ sourceId: c.sourceId ?? undefined, page: c.page ?? undefined, text: c.text ?? undefined }))
  type DbEv = (typeof persons)[number]['events'][number]
  const ev = (e: DbEv): TreeEvent => ({
    tag: e.tag,
    label: e.label ?? undefined,
    date: e.date ?? undefined,
    place: e.place ?? undefined,
    value: e.value ?? undefined,
    notes: e.notes ?? undefined,
    latitude: e.latitude ?? undefined,
    longitude: e.longitude ?? undefined,
    citations: cits(e.citations),
  })
  // Person columns are authoritative for vitals (they are what the UI edits);
  // the BIRT/DEAT event rows contribute notes, coordinates and citations.
  const vital = (tag: string, date: string | null, place: string | null, evs: DbEv[]): TreeEvent | undefined => {
    const row = evs.find(e => e.tag === tag)
    if (!date && !place && !row) return undefined
    return { ...(row ? ev(row) : { tag, citations: [] }), date: date ?? undefined, place: place ?? undefined }
  }

  return {
    persons: persons.map(p => ({
      id: p.id,
      uid: p.uid ?? undefined,
      givenName: p.givenName,
      surname: p.surname,
      marriedName: p.marriedName ?? undefined,
      nickname: p.nickname ?? undefined,
      prefix: p.prefix ?? undefined,
      suffix: p.suffix ?? undefined,
      sex: p.sex,
      isLiving: p.isLiving,
      isPrivate: p.isPrivate,
      birth: vital('BIRT', p.birthDate, p.birthPlace, p.events),
      death: vital('DEAT', p.deathDate, p.deathPlace, p.events),
      events: p.events.filter(e => e.tag !== 'BIRT' && e.tag !== 'DEAT').map(ev),
      notes: p.notes ?? undefined,
      media: p.media.map(m => ({
        url: m.url,
        title: m.title ?? undefined,
        format: m.format ?? undefined,
        isPrimary: m.isPrimary,
      })),
      citations: cits(p.citations),
    })),
    families: families.map(f => {
      const marr = f.events.find(e => e.tag === 'MARR')
      const div = f.events.find(e => e.tag === 'DIV')
      return {
        id: f.id,
        uid: f.uid ?? undefined,
        partner1Id: f.partner1Id ?? undefined,
        partner2Id: f.partner2Id ?? undefined,
        status: f.status ?? undefined,
        marriage:
          marr || f.marriageDate || f.marriagePlace
            ? {
                ...(marr ? ev(marr) : { tag: 'MARR', citations: [] }),
                date: f.marriageDate ?? undefined,
                place: f.marriagePlace ?? undefined,
              }
            : undefined,
        divorce:
          div || f.divorceDate
            ? { ...(div ? ev(div) : { tag: 'DIV', citations: [] }), date: f.divorceDate ?? undefined }
            : undefined,
        events: f.events.filter(e => e.tag !== 'MARR' && e.tag !== 'DIV').map(ev),
        children: f.children.map(c => ({ personId: c.childId, pedigree: c.pedigree ?? undefined })),
        notes: f.notes ?? undefined,
        citations: cits(f.citations),
      }
    }),
    sources: sources.map(s => ({
      id: s.id,
      title: s.title,
      author: s.author ?? undefined,
      publication: s.publication ?? undefined,
      text: s.text ?? undefined,
      url: s.url ?? undefined,
    })),
  }
}
