// DB-agnostic shape of a family tree, shared by the importer and exporter.
// Ids here are GEDCOM xrefs on import (e.g. "@I1@") and database ids on export.

export type Sex = 'M' | 'F' | 'U'

export interface TreeCitation {
  sourceId?: string
  page?: string
  text?: string
}

export interface TreeEvent {
  tag: string // GEDCOM tag: BIRT, DEAT, OCCU, RESI, EVEN, _MILT, ...
  label?: string // TYPE for EVEN/FACT, or a friendly label for custom tags
  date?: string // raw GEDCOM date phrase
  place?: string
  value?: string // e.g. occupation text
  notes?: string
  latitude?: number
  longitude?: number
  citations: TreeCitation[]
}

export interface TreeMedia {
  url: string
  title?: string
  format?: string
  isPrimary?: boolean
}

export interface TreePerson {
  id: string
  uid?: string
  givenName: string
  surname: string
  marriedName?: string
  nickname?: string
  prefix?: string
  suffix?: string
  sex: Sex
  isLiving: boolean
  isPrivate: boolean
  birth?: TreeEvent
  death?: TreeEvent
  events: TreeEvent[] // everything except BIRT / DEAT
  notes?: string
  media: TreeMedia[]
  citations: TreeCitation[] // person-level sources
}

export interface TreeFamilyChild {
  personId: string
  pedigree?: string // birth | adopted | foster | sealing | step
}

export interface TreeFamily {
  id: string
  uid?: string
  partner1Id?: string // HUSB
  partner2Id?: string // WIFE
  status?: string // married | divorced | partners
  marriage?: TreeEvent
  divorce?: TreeEvent
  events: TreeEvent[]
  children: TreeFamilyChild[]
  notes?: string
  citations: TreeCitation[]
}

export interface TreeSource {
  id: string
  title: string
  author?: string
  publication?: string
  text?: string
  url?: string
}

export interface TreeData {
  persons: TreePerson[]
  families: TreeFamily[]
  sources: TreeSource[]
}

/** Labels for every event tag we know how to show. Unknown tags still import. */
export const EVENT_LABELS: Record<string, string> = {
  BIRT: 'Birth',
  CHR: 'Christening',
  BAPM: 'Baptism',
  DEAT: 'Death',
  BURI: 'Burial',
  CREM: 'Cremation',
  ADOP: 'Adoption',
  BARM: 'Bar Mitzvah',
  BASM: 'Bat Mitzvah',
  BLES: 'Blessing',
  CONF: 'Confirmation',
  FCOM: 'First Communion',
  ORDN: 'Ordination',
  NATU: 'Naturalization',
  EMIG: 'Emigration',
  IMMI: 'Immigration',
  CENS: 'Census',
  PROB: 'Probate',
  WILL: 'Will',
  GRAD: 'Graduation',
  RETI: 'Retirement',
  EVEN: 'Event',
  RESI: 'Residence',
  OCCU: 'Occupation',
  EDUC: 'Education',
  RELI: 'Religion',
  TITL: 'Title',
  NATI: 'Nationality',
  CAST: 'Caste',
  DSCR: 'Description',
  PROP: 'Property',
  FACT: 'Fact',
  NCHI: 'Number of children',
  NMR: 'Number of marriages',
  SSN: 'Social security number',
  IDNO: 'ID number',
  MARR: 'Marriage',
  DIV: 'Divorce',
  ENGA: 'Engagement',
  MARB: 'Marriage banns',
  MARC: 'Marriage contract',
  MARL: 'Marriage license',
  MARS: 'Marriage settlement',
  ANUL: 'Annulment',
  DIVF: 'Divorce filed',
  _MILT: 'Military service',
  _MILI: 'Military service',
  MILI: 'Military service',
  _DEG: 'Degree',
  _ELEC: 'Elected',
  _EMPLOY: 'Employment',
  _MDCL: 'Medical',
  _HEIG: 'Height',
  _WEIG: 'Weight',
}

export function eventLabel(tag: string, label?: string | null): string {
  if (label && (tag === 'EVEN' || tag === 'FACT' || !EVENT_LABELS[tag])) return label
  return (
    EVENT_LABELS[tag] ||
    label ||
    tag
      .replace(/^_/, '')
      .toLowerCase()
      .replace(/^\w/, c => c.toUpperCase())
  )
}
