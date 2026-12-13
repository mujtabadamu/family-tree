// TreeData -> GEDCOM 5.5.1 text (UTF-8). Lossless for everything we import:
// names, all events with dates/places/notes/citations, families with pedigree,
// sources, media links, privacy flags and _UID ids.

import { isCoupleStatus, STATUS_LABEL } from '../relationship'
import type { TreeData, TreeEvent, TreeCitation, TreeMedia } from './model'

const MAX_LINE = 240

export interface ExportOptions {
  appName?: string
  treeName?: string
  /** Omit living people's details (keep only name + sex). */
  privatizeLiving?: boolean
}

export function exportGedcom(data: TreeData, opts: ExportOptions = {}): string {
  const out: string[] = []
  const now = new Date()
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

  // Stable xrefs: I1.., F1.., S1..
  const pid = new Map(data.persons.map((p, i) => [p.id, `@I${i + 1}@`]))
  const fid = new Map(data.families.map((f, i) => [f.id, `@F${i + 1}@`]))
  const sid = new Map(data.sources.map((s, i) => [s.id, `@S${i + 1}@`]))

  const living = new Set(data.persons.filter(p => p.isLiving).map(p => p.id))
  const famsOf = new Map<string, string[]>()
  const famcOf = new Map<string, { fam: string; pedigree?: string }[]>()
  for (const f of data.families) {
    for (const p of [f.partner1Id, f.partner2Id]) {
      if (p && pid.has(p)) famsOf.set(p, [...(famsOf.get(p) || []), f.id])
    }
    for (const c of f.children) {
      if (pid.has(c.personId))
        famcOf.set(c.personId, [...(famcOf.get(c.personId) || []), { fam: f.id, pedigree: c.pedigree }])
    }
  }

  const line = (level: number, tag: string, value?: string | null) => {
    pushValue(out, level, tag, value ?? undefined)
  }

  line(0, 'HEAD')
  line(1, 'SOUR', 'FAMILY_TREE_APP')
  line(2, 'NAME', opts.appName || 'Family Tree')
  line(1, 'DATE', `${now.getUTCDate()} ${months[now.getUTCMonth()]} ${now.getUTCFullYear()}`)
  line(1, 'GEDC')
  line(2, 'VERS', '5.5.1')
  line(2, 'FORM', 'LINEAGE-LINKED')
  line(1, 'CHAR', 'UTF-8')
  if (opts.treeName) line(1, 'FILE', opts.treeName)
  line(1, 'SUBM', '@U1@')
  line(0, '@U1@ SUBM')
  line(1, 'NAME', opts.appName || 'Family Tree')

  const writeCitations = (level: number, cits: TreeCitation[]) => {
    for (const c of cits) {
      if (c.sourceId && sid.has(c.sourceId)) {
        line(level, 'SOUR', sid.get(c.sourceId))
        if (c.page) line(level + 1, 'PAGE', c.page)
        if (c.text) {
          line(level + 1, 'DATA')
          line(level + 2, 'TEXT', c.text)
        }
      } else if (c.text || c.page) {
        line(level, 'SOUR', [c.page, c.text].filter(Boolean).join(' — '))
      }
    }
  }

  const writeEvent = (level: number, ev: TreeEvent, flagIfEmpty = false) => {
    const empty = !ev.date && !ev.place && !ev.value && !ev.notes && !ev.citations.length && !ev.label
    line(level, ev.tag, ev.value || (flagIfEmpty && empty ? 'Y' : undefined))
    if (ev.label) line(level + 1, 'TYPE', ev.label)
    if (ev.date) line(level + 1, 'DATE', ev.date)
    if (ev.place) {
      line(level + 1, 'PLAC', ev.place)
      if (ev.latitude != null && ev.longitude != null) {
        line(level + 2, 'MAP')
        line(level + 3, 'LATI', `${ev.latitude < 0 ? 'S' : 'N'}${Math.abs(ev.latitude)}`)
        line(level + 3, 'LONG', `${ev.longitude < 0 ? 'W' : 'E'}${Math.abs(ev.longitude)}`)
      }
    }
    if (ev.notes) line(level + 1, 'NOTE', ev.notes)
    writeCitations(level + 1, ev.citations)
  }

  const writeMedia = (level: number, media: TreeMedia[]) => {
    for (const m of media) {
      line(level, 'OBJE')
      line(level + 1, 'FILE', m.url)
      line(level + 2, 'FORM', m.format || guessFormat(m.url))
      if (m.title) line(level + 2, 'TITL', m.title)
      if (m.isPrimary) line(level + 1, '_PRIM', 'Y')
    }
  }

  for (const p of data.persons) {
    const hide = opts.privatizeLiving && p.isLiving
    line(0, `${pid.get(p.id)} INDI`)
    const given = [p.givenName].filter(Boolean).join(' ')
    line(1, 'NAME', `${given} /${p.surname}/${p.suffix ? ' ' + p.suffix : ''}`.trim())
    if (p.prefix) line(2, 'NPFX', p.prefix)
    if (p.givenName) line(2, 'GIVN', p.givenName)
    if (p.surname) line(2, 'SURN', p.surname)
    if (p.suffix) line(2, 'NSFX', p.suffix)
    if (p.nickname) line(2, 'NICK', p.nickname)
    if (p.marriedName) line(2, '_MARNM', p.marriedName)
    line(1, 'SEX', p.sex)
    if (p.isPrivate) line(1, 'RESN', 'privacy')
    if (!hide) {
      if (p.birth) writeEvent(1, p.birth)
      for (const ev of p.events) writeEvent(1, ev)
      if (p.death) writeEvent(1, p.death, true)
      else if (!p.isLiving) line(1, 'DEAT', 'Y')
      if (p.notes) line(1, 'NOTE', p.notes)
      writeCitations(1, p.citations)
      writeMedia(1, p.media)
    }
    for (const f of famcOf.get(p.id) || []) {
      line(1, 'FAMC', fid.get(f.fam))
      if (f.pedigree && f.pedigree !== 'birth') line(2, 'PEDI', f.pedigree)
    }
    for (const f of famsOf.get(p.id) || []) line(1, 'FAMS', fid.get(f))
    if (p.uid) line(1, '_UID', p.uid)
  }

  for (const f of data.families) {
    line(0, `${fid.get(f.id)} FAM`)
    if (f.partner1Id && pid.has(f.partner1Id)) line(1, 'HUSB', pid.get(f.partner1Id))
    if (f.partner2Id && pid.has(f.partner2Id)) line(1, 'WIFE', pid.get(f.partner2Id))
    const hideFam = opts.privatizeLiving && [f.partner1Id, f.partner2Id].some(id => id && living.has(id))
    if (!hideFam) {
      if (f.marriage) writeEvent(1, f.marriage, true)
      else if (f.status === 'married' || f.status === 'divorced') line(1, 'MARR', 'Y')
      for (const ev of f.events) writeEvent(1, ev)
      if (f.divorce) writeEvent(1, f.divorce, true)
      else if (f.status === 'divorced') line(1, 'DIV', 'Y')
      // Relationship type (MyHeritage-style), so a re-import keeps e.g. "Engaged" or "Separated".
      if (f.status && isCoupleStatus(f.status) && f.status !== 'married') line(1, '_STAT', STATUS_LABEL[f.status])
      if (f.notes) line(1, 'NOTE', f.notes)
      writeCitations(1, f.citations)
    }
    for (const c of f.children) {
      if (!pid.has(c.personId)) continue
      line(1, 'CHIL', pid.get(c.personId))
      if (c.pedigree && c.pedigree !== 'birth') {
        line(2, '_FREL', cap(c.pedigree))
        line(2, '_MREL', cap(c.pedigree))
      }
    }
    if (f.uid) line(1, '_UID', f.uid)
  }

  for (const s of data.sources) {
    line(0, `${sid.get(s.id)} SOUR`)
    line(1, 'TITL', s.title)
    if (s.author) line(1, 'AUTH', s.author)
    if (s.publication) line(1, 'PUBL', s.publication)
    if (s.text) line(1, 'TEXT', s.text)
    if (s.url) line(1, 'WWW', s.url)
  }

  out.push('0 TRLR')
  return out.join('\r\n') + '\r\n'
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function guessFormat(url: string): string {
  const ext = url.split('?')[0].split('.').pop()?.toLowerCase()
  return ext && ext.length <= 4 ? ext : 'jpg'
}

/** Emit a tag + value, splitting newlines into CONT and long lines into CONC. */
function pushValue(out: string[], level: number, tag: string, value?: string) {
  if (value === undefined || value === '') {
    out.push(`${level} ${tag}`)
    return
  }
  const paragraphs = value.replace(/\r\n?/g, '\n').split('\n')
  paragraphs.forEach((para, i) => {
    const chunks = splitChunks(para)
    chunks.forEach((chunk, j) => {
      if (i === 0 && j === 0) out.push(`${level} ${tag} ${chunk}`.trimEnd())
      else if (j === 0) out.push(`${level + 1} CONT ${chunk}`.trimEnd())
      else out.push(`${level + 1} CONC ${chunk}`)
    })
  })
}

function splitChunks(s: string): string[] {
  if (s.length <= MAX_LINE) return [s]
  const chunks: string[] = []
  let rest = s
  while (rest.length > MAX_LINE) {
    // Never split right before/after a space (GEDCOM readers may trim it).
    let cut = MAX_LINE
    while (cut > MAX_LINE - 40 && (rest[cut] === ' ' || rest[cut - 1] === ' ')) cut--
    chunks.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  chunks.push(rest)
  return chunks
}
