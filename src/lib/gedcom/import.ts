// GEDCOM records -> TreeData. Tuned for MyHeritage exports (_UID, _MARNM, OBJE/FILE
// URLs, _PRIM, EVEN+TYPE, _MILT ...) but works with any GEDCOM 5.5 / 5.5.1 file.

import { parseGedcom, child, children, childValue, type GedNode } from './parser'
import type { TreeData, TreePerson, TreeFamily, TreeEvent, TreeSource, TreeCitation, TreeMedia, Sex } from './model'
import { dateYear } from './dates'

export interface ImportResult {
  data: TreeData
  warnings: string[]
  source?: string
}

// Tags under INDI / FAM that are structural, not events.
const INDI_SKIP = new Set([
  'NAME',
  'SEX',
  'FAMC',
  'FAMS',
  'NOTE',
  'SOUR',
  'OBJE',
  'RESN',
  '_UID',
  'UID',
  'CHAN',
  'RIN',
  'RFN',
  'AFN',
  'REFN',
  'SUBM',
  'ASSO',
  'ALIA',
  'ANCI',
  'DESI',
  '_UPD',
  '_PHOTO',
  '_PRIM',
  'CREA',
  '_CREA',
])
const FAM_SKIP = new Set([
  'HUSB',
  'WIFE',
  'CHIL',
  'NOTE',
  'SOUR',
  'OBJE',
  'RESN',
  '_UID',
  'UID',
  'CHAN',
  'RIN',
  'REFN',
  'SUBM',
  '_UPD',
  'NCHI',
  '_STAT',
  '_MSTAT',
  'CREA',
  '_CREA',
])

const BURIAL_LIKE = new Set(['BURI', 'CREM', 'PROB', 'WILL'])
const MAX_AGE = 110

export function importGedcomText(text: string): ImportResult {
  const { records, warnings, source } = parseGedcom(text)

  const notes = new Map<string, string>()
  const objects = new Map<string, TreeMedia>()
  const sources: TreeSource[] = []

  for (const r of records) {
    if (r.tag === 'NOTE' && r.xref) notes.set(r.xref, r.value)
    if (r.tag === 'OBJE' && r.xref) {
      const m = readMedia(r)
      if (m) objects.set(r.xref, m)
    }
    if (r.tag === 'SOUR' && r.xref) {
      sources.push({
        id: r.xref,
        title: childValue(r, 'TITL') || childValue(r, 'ABBR') || r.value || 'Untitled source',
        author: childValue(r, 'AUTH'),
        publication: childValue(r, 'PUBL'),
        text: childValue(r, 'TEXT'),
        url: childValue(r, 'WWW') || childValue(r, '_LINK') || childValue(r, 'URL'),
      })
    }
  }
  const sourceIds = new Set(sources.map(s => s.id))

  const ctx = { notes, objects, sourceIds, warnings }

  const persons: TreePerson[] = []
  const families: TreeFamily[] = []
  const currentYear = new Date().getFullYear()

  for (const r of records) {
    if (r.tag === 'INDI') {
      if (!r.xref) {
        warnings.push(`Line ${r.line}: individual without an id skipped`)
        continue
      }
      persons.push(readPerson(r, ctx, currentYear))
    } else if (r.tag === 'FAM') {
      if (!r.xref) {
        warnings.push(`Line ${r.line}: family without an id skipped`)
        continue
      }
      families.push(readFamily(r, ctx))
    }
  }

  // GEDCOM 5.5.1 puts adoption info on INDI.FAMC.PEDI; some files also list a child
  // only via FAMC. Merge both into the family's children list.
  const famById = new Map(families.map(f => [f.id, f]))
  for (const r of records) {
    if (r.tag !== 'INDI' || !r.xref) continue
    for (const famc of children(r, 'FAMC')) {
      const fam = famById.get(famc.value.trim())
      if (!fam) continue
      const pedi = childValue(famc, 'PEDI')?.toLowerCase()
      let kid = fam.children.find(c => c.personId === r.xref)
      if (!kid) {
        kid = { personId: r.xref }
        fam.children.push(kid)
      }
      if (pedi && pedi !== 'birth' && !kid.pedigree) kid.pedigree = pedi
    }
  }

  // Integrity: drop links to people that don't exist.
  const ids = new Set(persons.map(p => p.id))
  for (const f of families) {
    if (f.partner1Id && !ids.has(f.partner1Id)) {
      warnings.push(`Family ${f.id}: unknown partner ${f.partner1Id}`)
      f.partner1Id = undefined
    }
    if (f.partner2Id && !ids.has(f.partner2Id)) {
      warnings.push(`Family ${f.id}: unknown partner ${f.partner2Id}`)
      f.partner2Id = undefined
    }
    const seen = new Set<string>()
    f.children = f.children.filter(c => {
      if (!ids.has(c.personId)) {
        warnings.push(`Family ${f.id}: unknown child ${c.personId}`)
        return false
      }
      if (seen.has(c.personId)) return false
      seen.add(c.personId)
      return true
    })
  }
  const usable = families.filter(f => f.partner1Id || f.partner2Id || f.children.length)

  // Deduplicate person uids (some tools emit the same _UID twice after merges).
  const uids = new Set<string>()
  for (const p of persons) {
    if (!p.uid) continue
    if (uids.has(p.uid)) {
      warnings.push(`Duplicate _UID ${p.uid} on ${p.id}; ignoring it`)
      p.uid = undefined
    } else uids.add(p.uid)
  }

  inferDeceased(persons, usable, currentYear)

  return { data: { persons, families: usable, sources }, warnings, source }
}

interface Ctx {
  notes: Map<string, string>
  objects: Map<string, TreeMedia>
  sourceIds: Set<string>
  warnings: string[]
}

function readNotes(node: GedNode, ctx: Ctx): string | undefined {
  const parts: string[] = []
  for (const n of children(node, 'NOTE')) {
    const v = n.value.trim()
    if (/^@[^@]+@$/.test(v)) {
      const t = ctx.notes.get(v)
      if (t) parts.push(t.trim())
    } else if (v) parts.push(v)
  }
  return parts.length ? parts.join('\n\n') : undefined
}

function readCitations(node: GedNode, ctx: Ctx): TreeCitation[] {
  const out: TreeCitation[] = []
  for (const s of children(node, 'SOUR')) {
    const v = s.value.trim()
    const page = childValue(s, 'PAGE')
    const dataText = child(s, 'DATA') ? childValue(child(s, 'DATA')!, 'TEXT') : undefined
    const text = dataText || childValue(s, 'TEXT')
    if (/^@[^@]+@$/.test(v)) {
      if (ctx.sourceIds.has(v)) out.push({ sourceId: v, page, text })
    } else if (v || page || text) {
      // Inline source: keep the description as text.
      out.push({ page, text: [v, text].filter(Boolean).join('\n') })
    }
  }
  return out
}

function readMedia(node: GedNode): TreeMedia | null {
  const file = child(node, 'FILE')
  const url = (file?.value || '').trim()
  if (!url) return null
  const form = (file && childValue(file, 'FORM')) || childValue(node, 'FORM')
  const title = (file && childValue(file, 'TITL')) || childValue(node, 'TITL')
  const prim = childValue(node, '_PRIM') || childValue(node, '_PRIM_CUTOUT')
  return { url, format: form?.toLowerCase(), title, isPrimary: prim === 'Y' }
}

function readEvent(node: GedNode, ctx: Ctx): TreeEvent {
  const plac = child(node, 'PLAC')
  let latitude: number | undefined
  let longitude: number | undefined
  const map = plac && child(plac, 'MAP')
  if (map) {
    latitude = parseCoord(childValue(map, 'LATI'))
    longitude = parseCoord(childValue(map, 'LONG'))
  }
  const value = node.value.trim()
  return {
    tag: node.tag,
    label: childValue(node, 'TYPE'),
    date: childValue(node, 'DATE'),
    place: plac?.value.trim() || undefined,
    // "1 DEAT Y" just flags the event as known: not a meaningful value.
    value: value && value !== 'Y' ? value : undefined,
    notes: readNotes(node, ctx),
    latitude,
    longitude,
    citations: readCitations(node, ctx),
  }
}

function parseCoord(v?: string): number | undefined {
  if (!v) return undefined
  const m = v.trim().match(/^([NSEW])?\s*(-?\d+(?:\.\d+)?)$/i)
  if (!m) return undefined
  let n = parseFloat(m[2])
  if (m[1] && /[SW]/i.test(m[1])) n = -Math.abs(n)
  return isFinite(n) ? n : undefined
}

/**
 * Many people have no dates at all (common for ancestors). Estimate their birth
 * year from close relatives and mark them deceased when that is clearly over
 * MAX_AGE years ago, so a 17th-century ancestor isn't shown as "living".
 */
function inferDeceased(persons: TreePerson[], families: TreeFamily[], currentYear: number) {
  const est = new Map<string, number>()
  for (const p of persons) {
    const y = dateYear(p.birth?.date) ?? (p.death?.date ? (dateYear(p.death.date) ?? undefined) : undefined)
    if (y) est.set(p.id, y)
    else {
      // Any dated event gives an upper bound on the birth year.
      const ys = p.events.map(e => dateYear(e.date)).filter((v): v is number => !!v)
      if (ys.length) est.set(p.id, Math.min(...ys) - 20)
    }
  }
  const GEN = 28
  // A few passes let estimates flow across several generations.
  for (let pass = 0; pass < 6; pass++) {
    let changed = false
    const offer = (id: string | undefined, y: number | undefined) => {
      if (!id || y === undefined || est.has(id)) return
      est.set(id, y)
      changed = true
    }
    for (const f of families) {
      const marr = dateYear(f.marriage?.date) ?? undefined
      const parents = [f.partner1Id, f.partner2Id].filter(Boolean) as string[]
      const parentYs = parents.map(id => est.get(id)).filter((v): v is number => v !== undefined)
      const kidYs = f.children.map(c => est.get(c.personId)).filter((v): v is number => v !== undefined)
      const parentGuess = parentYs.length
        ? Math.min(...parentYs)
        : marr
          ? marr - 25
          : kidYs.length
            ? Math.min(...kidYs) - GEN
            : undefined
      for (const id of parents) offer(id, parentGuess)
      for (const c of f.children) offer(c.personId, parentGuess !== undefined ? parentGuess + GEN : undefined)
    }
    if (!changed) break
  }
  for (const p of persons) {
    if (!p.isLiving) continue
    const y = est.get(p.id)
    if (y !== undefined && currentYear - y > MAX_AGE) p.isLiving = false
  }
}

/** "_____", "?", "Unknown", "NN" etc. mean "not known": store as empty. */
function cleanName(s: string | undefined): string {
  const v = (s || '').trim()
  if (!v || /^[_\-?.\s]+$/.test(v) || /^(unknown|unk|nn|n\.n\.|\?+)$/i.test(v)) return ''
  return v
}

function splitName(raw: string): { given: string; surname: string; suffix?: string } {
  const m = raw.match(/^([^/]*)\/([^/]*)\/?(.*)$/)
  if (!m) return { given: raw.trim(), surname: '' }
  return {
    given: m[1].trim(),
    surname: m[2].trim(),
    suffix: m[3].trim() || undefined,
  }
}

function readPerson(r: GedNode, ctx: Ctx, currentYear: number): TreePerson {
  const names = children(r, 'NAME')
  // Prefer the birth name; a NAME with TYPE married becomes marriedName.
  const primary = names.find(n => !/married/i.test(childValue(n, 'TYPE') || '')) || names[0]
  let givenName = '',
    surname = '',
    suffix: string | undefined
  let prefix: string | undefined, nickname: string | undefined, marriedName: string | undefined

  if (primary) {
    const split = splitName(primary.value)
    givenName = cleanName(childValue(primary, 'GIVN') || split.given)
    surname = cleanName(childValue(primary, 'SURN') || split.surname)
    suffix = childValue(primary, 'NSFX') || split.suffix
    prefix = childValue(primary, 'NPFX')
    nickname = childValue(primary, 'NICK')
    marriedName = childValue(primary, '_MARNM') || childValue(primary, '_MARN')
    // When GIVN contains the prefix already, MyHeritage also emits NPFX: avoid "Dr Dr John".
    if (prefix && givenName.toLowerCase().startsWith(prefix.toLowerCase() + ' ')) {
      givenName = givenName.slice(prefix.length).trim()
    }
  }
  for (const n of names) {
    if (n === primary) continue
    const type = childValue(n, 'TYPE') || ''
    if (/married/i.test(type) && !marriedName) marriedName = childValue(n, 'SURN') || splitName(n.value).surname
    if (/aka|nick/i.test(type) && !nickname) nickname = n.value.replace(/\//g, '').trim()
  }

  const sexRaw = (childValue(r, 'SEX') || 'U').toUpperCase()[0]
  const sex: Sex = sexRaw === 'M' ? 'M' : sexRaw === 'F' ? 'F' : 'U'

  let birth: TreeEvent | undefined
  let death: TreeEvent | undefined
  const events: TreeEvent[] = []
  let hasDeathEvidence = false

  for (const c of r.children) {
    if (INDI_SKIP.has(c.tag)) continue
    if (c.tag === 'BIRT') {
      if (!birth) birth = readEvent(c, ctx)
      else events.push({ ...readEvent(c, ctx), label: 'Alternate birth' })
      continue
    }
    if (c.tag === 'DEAT') {
      hasDeathEvidence = true
      if (!death) death = readEvent(c, ctx)
      else events.push({ ...readEvent(c, ctx), label: 'Alternate death' })
      continue
    }
    // Only keep tags that look like events/attributes: known tags, or anything with
    // a date/place/value. Skips unknown structural vendor tags.
    const isEventLike = c.children.some(g => g.tag === 'DATE' || g.tag === 'PLAC' || g.tag === 'TYPE') || c.value.trim()
    if (!isEventLike) continue
    if (BURIAL_LIKE.has(c.tag)) hasDeathEvidence = true
    events.push(readEvent(c, ctx))
  }

  const uid = (childValue(r, '_UID') || childValue(r, 'UID'))?.replace(/[{}-]/g, '').toUpperCase()
  const resn = (childValue(r, 'RESN') || '').toLowerCase()

  // Living if no death evidence and not implausibly old.
  const by = dateYear(birth?.date)
  const isLiving = !hasDeathEvidence && !(by && currentYear - by > MAX_AGE)

  // Media: inline OBJE or pointer to OBJE record.
  const media: TreeMedia[] = []
  for (const o of children(r, 'OBJE')) {
    const v = o.value.trim()
    const m = /^@[^@]+@$/.test(v) ? ctx.objects.get(v) : readMedia(o)
    if (!m) continue
    // _PRIM can sit on the pointer line's children too.
    const prim = childValue(o, '_PRIM') === 'Y'
    media.push({ ...m, isPrimary: m.isPrimary || prim })
  }

  return {
    id: r.xref!,
    uid: uid || undefined,
    givenName,
    surname,
    marriedName,
    nickname,
    prefix,
    suffix,
    sex,
    isLiving,
    isPrivate: resn === 'privacy' || resn === 'confidential',
    birth,
    death,
    events,
    notes: readNotes(r, ctx),
    media,
    citations: readCitations(r, ctx),
  }
}

function readFamily(r: GedNode, ctx: Ctx): TreeFamily {
  let marriage: TreeEvent | undefined
  let divorce: TreeEvent | undefined
  const events: TreeEvent[] = []
  for (const c of r.children) {
    if (FAM_SKIP.has(c.tag)) continue
    if (c.tag === 'MARR' && !marriage) {
      marriage = readEvent(c, ctx)
      continue
    }
    if (c.tag === 'DIV' && !divorce) {
      divorce = readEvent(c, ctx)
      continue
    }
    const isEventLike = c.children.some(g => g.tag === 'DATE' || g.tag === 'PLAC' || g.tag === 'TYPE') || c.value.trim()
    if (isEventLike) events.push(readEvent(c, ctx))
  }

  const statusRaw = (childValue(r, '_STAT') || childValue(r, '_MSTAT') || '').toLowerCase()
  let status: string | undefined
  if (divorce || /divorc/.test(statusRaw)) status = 'divorced'
  else if (/separat/.test(statusRaw)) status = 'separated'
  else if (/partner|friend|engag|unmarried|never/.test(statusRaw)) status = 'partners'
  else if (marriage || /marri/.test(statusRaw)) status = 'married'

  const kids = children(r, 'CHIL').map(c => {
    const rel = (childValue(c, '_FREL') || childValue(c, '_MREL') || childValue(c, 'PEDI') || '').toLowerCase()
    let pedigree: string | undefined
    if (/adopt/.test(rel)) pedigree = 'adopted'
    else if (/foster/.test(rel)) pedigree = 'foster'
    else if (/step/.test(rel)) pedigree = 'step'
    return { personId: c.value.trim(), pedigree }
  })

  const uid = (childValue(r, '_UID') || childValue(r, 'UID'))?.replace(/[{}-]/g, '').toUpperCase()

  return {
    id: r.xref!,
    uid: uid || undefined,
    partner1Id: childValue(r, 'HUSB'),
    partner2Id: childValue(r, 'WIFE'),
    status,
    marriage,
    divorce,
    events,
    children: kids,
    notes: readNotes(r, ctx),
    citations: readCitations(r, ctx),
  }
}
