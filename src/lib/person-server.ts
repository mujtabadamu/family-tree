import 'server-only'
import { db } from './db'
import { formatDate, formatYear } from './gedcom/dates'
import { eventLabel } from './gedcom/model'
import { visibilityFor, PRIVATE_NAME } from './privacy'
import type { CurrentUser } from './auth'

export interface PersonRef {
  id: string
  given: string
  surname: string
  sex: 'M' | 'F' | 'U'
  photo?: string | null
  years: string
  pedigree?: string | null
}

export interface TimelineItem {
  key: string
  tag: string
  label: string
  date?: string
  sort?: number | null
  place?: string | null
  value?: string | null
  notes?: string | null
  sources: { title: string; page?: string | null; text?: string | null; url?: string | null }[]
  related?: PersonRef
}

export interface PersonDetail {
  id: string
  visibility: 'full' | 'name-only'
  givenName: string
  surname: string
  nickname: string | null
  prefix: string | null
  suffix: string | null
  marriedName: string | null
  sex: 'M' | 'F' | 'U'
  isLiving: boolean
  isPrivate: boolean
  birthDate: string | null
  birthPlace: string | null
  deathDate: string | null
  deathPlace: string | null
  photoUrl: string | null
  notes: string | null
  updatedAt: string
  timeline: TimelineItem[]
  media: { id: string; url: string; title: string | null; isImage: boolean }[]
  parentFamilies: { id: string; parents: PersonRef[]; siblings: PersonRef[]; pedigree?: string | null }[]
  families: {
    id: string
    partner?: PersonRef
    status: string | null
    marriage?: string
    marriagePlace?: string | null
    divorce?: string
    children: PersonRef[]
    /** Raw values for the edit form (signed-in viewers only). */
    raw?: { marriageDate: string | null; marriagePlace: string | null; divorceDate: string | null }
  }[]
  /** Raw values for the edit form. */
  raw: { birthDate: string | null; deathDate: string | null }
}

const refSelect = {
  id: true,
  givenName: true,
  surname: true,
  sex: true,
  photoUrl: true,
  isLiving: true,
  isPrivate: true,
  birthDate: true,
  deathDate: true,
} as const

type RefRow = {
  id: string
  givenName: string
  surname: string
  sex: 'M' | 'F' | 'U'
  photoUrl: string | null
  isLiving: boolean
  isPrivate: boolean
  birthDate: string | null
  deathDate: string | null
}

function toRef(p: RefRow, viewer: CurrentUser | null, pedigree?: string | null): PersonRef {
  const vis = visibilityFor(p, viewer)
  if (vis === 'hidden') return { id: p.id, given: PRIVATE_NAME, surname: '', sex: 'U', years: '', pedigree }
  const years =
    vis === 'full'
      ? p.isLiving
        ? formatYear(p.birthDate)
          ? `b. ${formatYear(p.birthDate)}`
          : ''
        : `${formatYear(p.birthDate) || '?'} – ${formatYear(p.deathDate) || '?'}`
      : ''
  return {
    id: p.id,
    given: p.givenName,
    surname: p.surname,
    sex: p.sex,
    photo: vis === 'full' && p.photoUrl && isWeb(p.photoUrl) ? p.photoUrl : null,
    years,
    pedigree,
  }
}

const isWeb = (url: string) => /^https?:\/\//i.test(url)
const isImage = (url: string, format?: string | null) =>
  isWeb(url) && (/^(jpe?g|png|gif|webp|bmp)$/i.test(format || '') || /\.(jpe?g|png|gif|webp|bmp)(\?|$)/i.test(url))

export async function getPersonDetail(id: string, viewer: CurrentUser | null): Promise<PersonDetail | null> {
  const p = await db.person.findUnique({
    where: { id },
    include: {
      events: {
        orderBy: [{ dateSort: 'asc' }, { sortOrder: 'asc' }],
        include: { citations: { include: { source: true } } },
      },
      media: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
      citations: { include: { source: true } },
      childOf: {
        include: {
          family: {
            include: {
              partner1: { select: refSelect },
              partner2: { select: refSelect },
              children: { orderBy: { sortOrder: 'asc' }, include: { child: { select: refSelect } } },
            },
          },
        },
      },
      asPartner1: { include: familyInclude() },
      asPartner2: { include: familyInclude() },
    },
  })
  if (!p) return null
  const vis = visibilityFor(p, viewer)
  if (vis === 'hidden') return null
  const full = vis === 'full'

  const cite = (
    cs: { page: string | null; text: string | null; source: { title: string; url: string | null } | null }[],
  ) => cs.map(c => ({ title: c.source?.title ?? 'Source', page: c.page, text: c.text, url: c.source?.url ?? null }))

  const timeline: TimelineItem[] = []
  if (full) {
    const birthRow = p.events.find(e => e.tag === 'BIRT')
    const deathRow = p.events.find(e => e.tag === 'DEAT')
    if (p.birthDate || p.birthPlace)
      timeline.push({
        key: 'birth',
        tag: 'BIRT',
        label: 'Born',
        date: formatDate(p.birthDate),
        sort: p.birthSort ?? -Infinity,
        place: p.birthPlace,
        notes: birthRow?.notes,
        sources: cite(birthRow?.citations ?? []),
      })
    for (const e of p.events) {
      if (e.tag === 'BIRT' || e.tag === 'DEAT') continue
      timeline.push({
        key: e.id,
        tag: e.tag,
        label: eventLabel(e.tag, e.label),
        date: formatDate(e.date),
        sort: e.dateSort,
        place: e.place,
        value: e.value,
        notes: e.notes,
        sources: cite(e.citations),
      })
    }
    for (const f of [...p.asPartner1, ...p.asPartner2]) {
      const partner = f.partner1Id === p.id ? f.partner2 : f.partner1
      if (f.marriageDate || f.marriagePlace)
        timeline.push({
          key: `m-${f.id}`,
          tag: 'MARR',
          label: 'Married',
          date: formatDate(f.marriageDate),
          sort: f.marriageSort,
          place: f.marriagePlace,
          sources: [],
          related: partner ? toRef(partner, viewer) : undefined,
        })
    }
    if (!p.isLiving && (p.deathDate || p.deathPlace || deathRow))
      timeline.push({
        key: 'death',
        tag: 'DEAT',
        label: 'Died',
        date: formatDate(p.deathDate),
        sort: p.deathSort ?? Infinity,
        place: p.deathPlace,
        notes: deathRow?.notes,
        sources: cite(deathRow?.citations ?? []),
      })
    // Undated events keep their place between dated ones by falling back to insertion order.
    const birthSort = p.birthSort ?? -Infinity
    timeline.sort((a, b) => {
      if (a.tag === 'BIRT') return -1
      if (b.tag === 'BIRT') return 1
      if (a.tag === 'DEAT') return 1
      if (b.tag === 'DEAT') return -1
      return (a.sort ?? birthSort) - (b.sort ?? birthSort)
    })
  }

  const allFams = [...p.asPartner1, ...p.asPartner2].sort((a, b) => (a.marriageSort ?? 0) - (b.marriageSort ?? 0))

  return {
    id: p.id,
    visibility: full ? 'full' : 'name-only',
    givenName: p.givenName,
    surname: p.surname,
    nickname: p.nickname,
    prefix: p.prefix,
    suffix: p.suffix,
    marriedName: p.marriedName,
    sex: p.sex,
    isLiving: p.isLiving,
    isPrivate: p.isPrivate,
    birthDate: full ? formatDate(p.birthDate) || null : null,
    birthPlace: full ? p.birthPlace : null,
    deathDate: full ? formatDate(p.deathDate) || null : null,
    deathPlace: full ? p.deathPlace : null,
    photoUrl: full && p.photoUrl && isWeb(p.photoUrl) ? p.photoUrl : null,
    notes: full ? p.notes : null,
    updatedAt: p.updatedAt.toISOString(),
    timeline,
    media: full
      ? p.media
          .filter(m => isWeb(m.url))
          .map(m => ({ id: m.id, url: m.url, title: m.title, isImage: isImage(m.url, m.format) }))
      : [],
    parentFamilies: p.childOf.map(fc => ({
      id: fc.familyId,
      pedigree: fc.pedigree,
      parents: [fc.family.partner1, fc.family.partner2].filter(Boolean).map(x => toRef(x!, viewer)),
      siblings: fc.family.children.filter(c => c.childId !== p.id).map(c => toRef(c.child, viewer, c.pedigree)),
    })),
    families: allFams.map(f => {
      const partner = f.partner1Id === p.id ? f.partner2 : f.partner1
      return {
        id: f.id,
        partner: partner ? toRef(partner, viewer) : undefined,
        status: f.status,
        marriage: full ? formatDate(f.marriageDate) || undefined : undefined,
        marriagePlace: full ? f.marriagePlace : undefined,
        divorce: full ? formatDate(f.divorceDate) || undefined : undefined,
        children: f.children.map(c => toRef(c.child, viewer, c.pedigree)),
        raw: full
          ? { marriageDate: f.marriageDate, marriagePlace: f.marriagePlace, divorceDate: f.divorceDate }
          : undefined,
      }
    }),
    raw: { birthDate: full ? p.birthDate : null, deathDate: full ? p.deathDate : null },
  }
}

function familyInclude() {
  return {
    partner1: { select: refSelect },
    partner2: { select: refSelect },
    children: { orderBy: { sortOrder: 'asc' as const }, include: { child: { select: refSelect } } },
  }
}
