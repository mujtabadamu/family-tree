// Low-level GEDCOM line parser: text -> tree of records.
// Handles BOM, any line ending, leading whitespace, CONC/CONT continuation,
// and xref ids. Lenient by design: bad lines are reported, not fatal.

export interface GedNode {
  level: number
  xref?: string
  tag: string
  value: string
  children: GedNode[]
  line: number
}

export interface ParseResult {
  records: GedNode[]
  warnings: string[]
  /** Value of HEAD.SOUR, e.g. "MYHERITAGE". */
  source?: string
  charset?: string
}

const LINE_RE = /^\s*(\d{1,2})\s+(?:(@[^@\s]+@)\s+)?([A-Za-z0-9_]+)(?: (.*))?$/

export function decodeGedcomBuffer(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  // UTF-16 BOMs
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  if (!utf8.includes(REPLACEMENT)) return utf8
  // Not valid UTF-8: honour the declared legacy character set.
  if (/1 CHAR ANSEL/.test(utf8.slice(0, 3000).toUpperCase())) return decodeAnsel(bytes)
  return new TextDecoder('windows-1252').decode(bytes)
}

const REPLACEMENT = String.fromCharCode(0xfffd)

// ANSEL (ANSI Z39.47): spacing characters, plus combining diacritics that are
// written *before* the letter they modify (Unicode puts them after).
const ANSEL_SPACING: Record<number, number> = {
  0xa1: 0x141,
  0xa2: 0xd8,
  0xa3: 0x110,
  0xa4: 0xde,
  0xa5: 0xc6,
  0xa6: 0x152,
  0xa7: 0x2b9,
  0xa8: 0xb7,
  0xa9: 0x266d,
  0xaa: 0xae,
  0xab: 0xb1,
  0xac: 0x1a0,
  0xad: 0x1af,
  0xae: 0x2bc,
  0xb0: 0x2bb,
  0xb1: 0x142,
  0xb2: 0xf8,
  0xb3: 0x111,
  0xb4: 0xfe,
  0xb5: 0xe6,
  0xb6: 0x153,
  0xb7: 0x2ba,
  0xb8: 0x131,
  0xb9: 0xa3,
  0xba: 0xf0,
  0xbc: 0x1a1,
  0xbd: 0x1b0,
  0xc0: 0xb0,
  0xc1: 0x2113,
  0xc2: 0x2117,
  0xc3: 0xa9,
  0xc4: 0x266f,
  0xc5: 0xbf,
  0xc6: 0xa1,
  0xc7: 0xdf,
  0xc8: 0x20ac,
  0xcf: 0xdf,
}
const ANSEL_COMBINING: Record<number, number> = {
  0xe0: 0x309,
  0xe1: 0x300,
  0xe2: 0x301,
  0xe3: 0x302,
  0xe4: 0x303,
  0xe5: 0x304,
  0xe6: 0x306,
  0xe7: 0x307,
  0xe8: 0x308,
  0xe9: 0x30c,
  0xea: 0x30a,
  0xeb: 0xfe20,
  0xec: 0xfe21,
  0xed: 0x315,
  0xee: 0x30b,
  0xef: 0x310,
  0xf0: 0x327,
  0xf1: 0x328,
  0xf2: 0x323,
  0xf3: 0x324,
  0xf4: 0x325,
  0xf5: 0x333,
  0xf6: 0x332,
  0xf7: 0x326,
  0xf8: 0x31c,
  0xf9: 0x32e,
  0xfa: 0xfe22,
  0xfb: 0xfe23,
  0xfe: 0x313,
}

export function decodeAnsel(bytes: Uint8Array): string {
  let out = ''
  let pending = ''
  for (const b of bytes) {
    if (b < 0x80) {
      out += String.fromCharCode(b) + pending
      pending = ''
      continue
    }
    const comb = ANSEL_COMBINING[b]
    if (comb) {
      pending += String.fromCharCode(comb)
      continue
    }
    out += String.fromCharCode(ANSEL_SPACING[b] ?? 0xfffd) + pending
    pending = ''
  }
  return (out + pending).normalize('NFC')
}

export function parseGedcom(text: string): ParseResult {
  const warnings: string[] = []
  const records: GedNode[] = []
  const stack: GedNode[] = []
  const lines = text.replace(/^﻿/, '').split(/\r\n|\r|\n/)

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]
    if (!rawLine.trim()) continue
    const m = LINE_RE.exec(rawLine)
    if (!m) {
      // Some exporters wrap long notes without CONT; treat as continuation of previous value.
      const prev = stack[stack.length - 1]
      if (prev) prev.value += '\n' + rawLine.trim()
      else warnings.push(`Line ${i + 1}: unreadable line skipped`)
      continue
    }
    const level = +m[1]
    const xref = m[2]
    const tag = m[3].toUpperCase()
    let value = m[4] ?? ''
    if (value.endsWith('\r')) value = value.slice(0, -1)

    while (stack.length && stack[stack.length - 1].level >= level) stack.pop()
    const parent = stack[stack.length - 1]

    if ((tag === 'CONC' || tag === 'CONT') && parent) {
      parent.value += (tag === 'CONT' ? '\n' : '') + value
      continue
    }

    if (level > 0 && !parent) {
      warnings.push(`Line ${i + 1}: orphan ${tag} at level ${level} skipped`)
      continue
    }
    if (parent && level > parent.level + 1) {
      warnings.push(`Line ${i + 1}: level jumps from ${parent.level} to ${level}`)
    }

    const node: GedNode = { level, xref, tag, value, children: [], line: i + 1 }
    if (parent) parent.children.push(node)
    else records.push(node)
    stack.push(node)
  }

  const head = records.find(r => r.tag === 'HEAD')
  const source = head ? child(head, 'SOUR')?.value : undefined
  const charset = head ? child(head, 'CHAR')?.value : undefined
  if (!records.some(r => r.tag === 'INDI')) warnings.push('No individuals (INDI records) found in file')

  return { records, warnings, source, charset }
}

export function child(node: GedNode, tag: string): GedNode | undefined {
  for (const c of node.children) if (c.tag === tag) return c
  return undefined
}

export function children(node: GedNode, tag: string): GedNode[] {
  return node.children.filter(c => c.tag === tag)
}

export function childValue(node: GedNode, tag: string): string | undefined {
  const v = child(node, tag)?.value?.trim()
  return v || undefined
}
