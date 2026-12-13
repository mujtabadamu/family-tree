// GEDCOM date handling.
//
// We always store the original GEDCOM date phrase (e.g. "ABT 1950", "12 MAR 1950",
// "BET 1900 AND 1910") so nothing is lost on export, and derive from it a numeric
// sort key and a human-friendly display string.

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const MONTH_ALIASES: Record<string, number> = {}
MONTHS.forEach((m, i) => (MONTH_ALIASES[m] = i + 1))
;[
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
].forEach((m, i) => {
  MONTH_ALIASES[m.toUpperCase()] = i + 1
  MONTH_ALIASES[m.slice(0, 3).toUpperCase()] = i + 1
  MONTH_ALIASES[m.slice(0, 4).toUpperCase()] = i + 1 // SEPT
})

export type DateQualifier =
  'exact' | 'about' | 'estimated' | 'calculated' | 'before' | 'after' | 'between' | 'from' | 'to' | 'text'

export interface SimpleDate {
  year?: number
  month?: number
  day?: number
}

export interface ParsedDate extends SimpleDate {
  qualifier: DateQualifier
  /** Second date for ranges (BET..AND / FROM..TO). */
  end?: SimpleDate
  /** Free text from "(...)" or unparseable input. */
  text?: string
}

function parseSimple(input: string): SimpleDate | null {
  // Strip calendar escapes like @#DGREGORIAN@ and trailing B.C. markers we can't model.
  const s = input.replace(/@#D[A-Z ]+@/g, '').trim()
  if (!s) return null
  const tokens = s.split(/[\s,.\-/]+/).filter(Boolean)

  let year: number | undefined
  let month: number | undefined
  let day: number | undefined

  // ISO-ish "1950-03-12"
  const iso = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/)
  if (iso) {
    year = +iso[1]
    month = +iso[2]
    day = iso[3] ? +iso[3] : undefined
    return valid({ year, month, day })
  }

  for (const t of tokens) {
    const up = t.toUpperCase()
    if (MONTH_ALIASES[up] && month === undefined) {
      month = MONTH_ALIASES[up]
    } else if (/^\d{3,4}$/.test(t) && year === undefined) {
      year = +t
    } else if (/^\d{1,2}$/.test(t)) {
      // Dual-dated years like "1750/51" leave a 2-digit fragment after the year: ignore it.
      if (year !== undefined) continue
      if (day === undefined) day = +t
      else if (month === undefined && +t <= 12) month = +t
    }
  }
  // "12/03/1950": day then numeric month, picked up above.
  if (year === undefined && month === undefined && day === undefined) return null
  if (year === undefined) {
    // A lone day/month without a year isn't useful for sorting but keep it.
    return valid({ month, day })
  }
  return valid({ year, month, day })
}

/** "1900-1910" / "1900 – 1910" -> [whole, "1900", "1910"] */
function rangeMatch(s: string): RegExpMatchArray | null {
  return s.match(/^(\d{3,4})\s*[–-]\s*(\d{3,4})$/)
}

function valid(d: SimpleDate): SimpleDate {
  if (d.month !== undefined && (d.month < 1 || d.month > 12)) d.month = undefined
  if (d.day !== undefined && (d.day < 1 || d.day > 31 || d.month === undefined)) d.day = undefined
  return d
}

export function parseGedcomDate(raw?: string | null): ParsedDate | null {
  if (!raw) return null
  let s = raw.trim()
  if (!s) return null

  // Interpreted dates: "INT 1950 (from family bible)"
  let text: string | undefined
  const paren = s.match(/\(([^)]*)\)\s*$/)
  if (paren) {
    text = paren[1].trim()
    s = s.slice(0, paren.index).trim()
    if (!s) return { qualifier: 'text', text }
  }
  s = s.replace(/^INT\s+/i, '')

  const up = s.toUpperCase()

  const between = up.match(/^(?:BET\.?|BETWEEN)\s+(.+?)\s+(?:AND|-|–)\s+(.+)$/) || rangeMatch(up)
  if (between) {
    const a = parseSimple(between[1])
    const b = parseSimple(between[2])
    if (a || b) return { qualifier: 'between', ...(a || {}), end: b || undefined, text }
  }
  const fromTo = up.match(/^FROM\s+(.+?)(?:\s+TO\s+(.+))?$/)
  if (fromTo) {
    const a = parseSimple(fromTo[1])
    const b = fromTo[2] ? parseSimple(fromTo[2]) : null
    if (a) return { qualifier: b ? 'between' : 'from', ...a, end: b || undefined, text }
  }
  const to = up.match(/^TO\s+(.+)$/)
  if (to) {
    const a = parseSimple(to[1])
    if (a) return { qualifier: 'to', ...a, text }
  }

  const prefixes: [RegExp, DateQualifier][] = [
    [/^(ABT\.?|ABOUT|CIRCA|CA\.?|C\.|~)\s*/i, 'about'],
    [/^(EST\.?|ESTIMATED)\s+/i, 'estimated'],
    [/^(CAL\.?|CALCULATED)\s+/i, 'calculated'],
    [/^(BEF\.?|BEFORE)\s+/i, 'before'],
    [/^(AFT\.?|AFTER)\s+/i, 'after'],
  ]
  for (const [re, q] of prefixes) {
    if (re.test(s)) {
      const d = parseSimple(s.replace(re, ''))
      if (d) return { qualifier: q, ...d, text }
    }
  }

  const d = parseSimple(s)
  if (d && (d.year !== undefined || d.month !== undefined)) return { qualifier: 'exact', ...d, text }
  return { qualifier: 'text', text: raw.trim() }
}

/** Sortable integer: YYYYMMDD, with unknown parts as 00. Undefined if no year. */
export function dateSortKey(raw?: string | null): number | null {
  const d = parseGedcomDate(raw)
  if (!d?.year) return null
  return d.year * 10000 + (d.month || 0) * 100 + (d.day || 0)
}

export function dateYear(raw?: string | null): number | null {
  return parseGedcomDate(raw)?.year ?? null
}

function fmtSimple(d: SimpleDate): string {
  const parts: string[] = []
  if (d.day) parts.push(String(d.day))
  if (d.month) parts.push(MONTH_NAMES[d.month - 1])
  if (d.year !== undefined) parts.push(String(d.year))
  return parts.join(' ')
}

/** Human display: "12 Mar 1950", "c. 1950", "before 1950", "1900–1910". */
export function formatDate(raw?: string | null): string {
  const d = parseGedcomDate(raw)
  if (!d) return ''
  if (d.qualifier === 'text') return d.text || ''
  const main = fmtSimple(d)
  switch (d.qualifier) {
    case 'about':
      return `c. ${main}`
    case 'estimated':
      return `est. ${main}`
    case 'calculated':
      return `calc. ${main}`
    case 'before':
      return `before ${main}`
    case 'after':
      return `after ${main}`
    case 'from':
      return `from ${main}`
    case 'to':
      return `until ${main}`
    case 'between':
      return d.end ? `${main} – ${fmtSimple(d.end)}` : main
    default:
      return main
  }
}

/** Short year-only display used on tree cards: "1950", "c.1950", "<1950". */
export function formatYear(raw?: string | null): string {
  const d = parseGedcomDate(raw)
  if (!d?.year) return ''
  switch (d.qualifier) {
    case 'about':
    case 'estimated':
    case 'calculated':
      return `c.${d.year}`
    case 'before':
      return `<${d.year}`
    case 'after':
      return `>${d.year}`
    default:
      return String(d.year)
  }
}

function gedSimple(d: SimpleDate): string {
  const parts: string[] = []
  if (d.day) parts.push(String(d.day))
  if (d.month) parts.push(MONTHS[d.month - 1])
  if (d.year !== undefined) parts.push(String(d.year))
  return parts.join(' ')
}

/**
 * Turn whatever a person typed ("12/03/1950", "March 1950", "abt 1950", "1950-03-12")
 * into a canonical GEDCOM date phrase. Returns null for empty input.
 * Numeric "a/b/yyyy" is read as day/month/year.
 */
export function normalizeDateInput(input?: string | null): string | null {
  const s = (input || '').trim()
  if (!s) return null
  const d = parseGedcomDate(s)
  if (!d || d.qualifier === 'text') return s // keep free text as GEDCOM date phrase-ish
  const main = gedSimple(d)
  const textSuffix = d.text ? ` (${d.text})` : ''
  switch (d.qualifier) {
    case 'about':
      return `ABT ${main}${textSuffix}`
    case 'estimated':
      return `EST ${main}${textSuffix}`
    case 'calculated':
      return `CAL ${main}${textSuffix}`
    case 'before':
      return `BEF ${main}${textSuffix}`
    case 'after':
      return `AFT ${main}${textSuffix}`
    case 'from':
      return `FROM ${main}${textSuffix}`
    case 'to':
      return `TO ${main}${textSuffix}`
    case 'between':
      return d.end ? `BET ${main} AND ${gedSimple(d.end)}${textSuffix}` : main
    default:
      return `${main}${textSuffix}`
  }
}
