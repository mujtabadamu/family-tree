// Couple relationship types, as offered by MyHeritage's "Relationship" drop-down.
// The type decides how the couple's line is drawn on the chart.

export const COUPLE_STATUSES = [
  'married',
  'divorced',
  'separated',
  'widowed',
  'engaged',
  'partners',
  'friends',
  'annulled',
  'unknown',
  'other',
] as const

export type CoupleStatus = (typeof COUPLE_STATUSES)[number]

export const STATUS_LABEL: Record<CoupleStatus, string> = {
  married: 'Married',
  divorced: 'Divorced',
  separated: 'Separated',
  widowed: 'Widowed',
  engaged: 'Engaged',
  partners: 'Partner',
  friends: 'Friends',
  annulled: 'Annulment',
  unknown: 'Unknown',
  other: 'Other',
}

export function isCoupleStatus(v: unknown): v is CoupleStatus {
  return typeof v === 'string' && (COUPLE_STATUSES as readonly string[]).includes(v)
}

/** Relationships that have ended: drawn with the broken (divorce) line. */
const ENDED: ReadonlySet<string> = new Set(['divorced', 'separated', 'annulled'])

export function hasEnded(status?: string | null): boolean {
  return !!status && ENDED.has(status)
}

/** Divorce date is only asked for when the relationship has ended. */
export const asksDivorceDate = hasEnded

/** How to call someone's partner: "Husband", "Ex-wife", "Fiancé", "Partner"… */
export function partnerTitle(status: string | null | undefined, partnerSex?: string): string {
  const m = partnerSex === 'M',
    f = partnerSex === 'F'
  const pick = (male: string, female: string, other: string) => (m ? male : f ? female : other)
  switch (status) {
    case 'married':
    case 'separated':
      return pick('Husband', 'Wife', 'Spouse')
    case 'divorced':
    case 'annulled':
      return pick('Ex-husband', 'Ex-wife', 'Ex-spouse')
    case 'widowed':
      return pick('Late husband', 'Late wife', 'Late spouse')
    case 'engaged':
      return pick('Fiancé', 'Fiancée', 'Fiancé(e)')
    case 'friends':
      return 'Friend'
    case 'partners':
      return 'Partner'
    default:
      return pick('Husband', 'Wife', 'Partner')
  }
}

/** Reads a status written by genealogy apps (_STAT / _MSTAT values, free text). */
export function parseCoupleStatus(raw: string): CoupleStatus | undefined {
  const s = raw.toLowerCase()
  if (!s) return undefined
  if (/annul/.test(s)) return 'annulled'
  if (/divorc/.test(s)) return 'divorced'
  if (/separat/.test(s)) return 'separated'
  if (/widow/.test(s)) return 'widowed'
  if (/engag/.test(s)) return 'engaged'
  if (/friend/.test(s)) return 'friends'
  if (/partner|unmarried|never|cohabit|common.?law/.test(s)) return 'partners'
  if (/marri|spouse|wed/.test(s)) return 'married'
  if (/unknown/.test(s)) return 'unknown'
  return 'other'
}

// ── Edit form ───────────────────────────────────────────────────────────────

export interface PartnershipDefaults {
  id: string
  partner?: { given: string; surname: string; sex: string; photo?: string | null }
  status: string | null
  marriageDate: string | null
  marriagePlace: string | null
  divorceDate: string | null
}

/** Partnerships from a person detail, for the edit form. */
export function toPartnerships(
  families: {
    id: string
    partner?: { given: string; surname: string; sex: string; photo?: string | null }
    status: string | null
    raw?: { marriageDate: string | null; marriagePlace: string | null; divorceDate: string | null }
  }[],
): PartnershipDefaults[] {
  return families.filter(f => f.raw).map(f => ({ id: f.id, partner: f.partner, status: f.status, ...f.raw! }))
}
