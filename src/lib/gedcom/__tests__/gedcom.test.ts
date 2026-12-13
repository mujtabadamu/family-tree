import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { importGedcomText } from '../import'
import { exportGedcom } from '../export'
import { parseGedcom } from '../parser'
import { formatDate, dateSortKey, normalizeDateInput, formatYear } from '../dates'

const sample = readFileSync(join(__dirname, 'fixtures/myheritage-sample.ged'), 'utf8')

describe('dates', () => {
  it('formats common GEDCOM dates', () => {
    expect(formatDate('12 MAR 1952')).toBe('12 Mar 1952')
    expect(formatDate('ABT 1880')).toBe('c. 1880')
    expect(formatDate('BEF 1900')).toBe('before 1900')
    expect(formatDate('BET 1925 AND 1930')).toBe('1925 – 1930')
    expect(formatDate('FROM 1905 TO 1950')).toBe('1905 – 1950')
    expect(formatDate('(during the war)')).toBe('during the war')
    expect(formatYear('ABT 1880')).toBe('c.1880')
  })
  it('creates sortable keys', () => {
    expect(dateSortKey('12 MAR 1952')).toBe(19520312)
    expect(dateSortKey('1952')).toBe(19520000)
    expect(dateSortKey('1750/51')).toBe(17500000)
    expect(dateSortKey('unknown')).toBeNull()
  })
  it('normalizes typed input', () => {
    expect(normalizeDateInput('12/03/1950')).toBe('12 MAR 1950')
    expect(normalizeDateInput('March 1950')).toBe('MAR 1950')
    expect(normalizeDateInput('abt 1950')).toBe('ABT 1950')
    expect(normalizeDateInput('1950-03-12')).toBe('12 MAR 1950')
    expect(normalizeDateInput('between 1900 and 1910')).toBe('BET 1900 AND 1910')
    expect(normalizeDateInput('1900-1910')).toBe('BET 1900 AND 1910')
    expect(normalizeDateInput('family bible says spring')).toBe('family bible says spring')
    expect(normalizeDateInput('BET 1900 AND 1910')).toBe('BET 1900 AND 1910')
    expect(normalizeDateInput('')).toBeNull()
  })
})

describe('parser', () => {
  it('joins CONC/CONT and handles CRLF + BOM', () => {
    const { records } = parseGedcom('﻿0 @N1@ NOTE abc\r\n1 CONC def\r\n1 CONT ghi\r\n0 TRLR\r\n')
    expect(records[0].value).toBe('abcdef\nghi')
  })
})

describe('MyHeritage import', () => {
  const { data, warnings, source } = importGedcomText(sample)
  const byName = (g: string) => data.persons.find(p => p.givenName === g)!

  it('reads header and all people', () => {
    expect(source).toBe('MYHERITAGE')
    expect(data.persons).toHaveLength(7)
    expect(data.families).toHaveLength(3)
    expect(data.sources).toHaveLength(1)
  })

  it('reads names, prefixes, married names and nicknames', () => {
    const raji = byName('Modibbo')
    expect(raji.surname).toBe('Raji')
    expect(raji.prefix).toBe('Alhaji')
    const f = byName('Fadimatu')
    expect(f.marriedName).toBe('Raji')
    expect(f.nickname).toBe('Salti')
  })

  it('reads events, coordinates, notes, media and citations', () => {
    const raji = byName('Modibbo')
    expect(raji.birth?.date).toBe('ABT 1880')
    expect(raji.birth?.latitude).toBeCloseTo(9.2035)
    expect(raji.death?.citations[0]).toEqual({ sourceId: '@S1@', page: 'Vol. 2, p. 14', text: undefined })
    expect(raji.events.find(e => e.tag === 'OCCU')?.value).toBe('Islamic scholar')
    expect(raji.events.find(e => e.tag === 'EVEN')?.label).toBe('Pilgrimage')
    expect(raji.notes).toBe(
      'A long biography line that MyHeritage wraps at a fixed width so the importer must join the pieces back together without adding spaces.\nSecond paragraph.',
    )
    expect(raji.media[0]).toMatchObject({ url: 'https://sites-cf.mhcache.com/t/1/1/raji.jpg', isPrimary: true })
    expect(raji.uid).toBe('5F1C4A2B3D4E5F60718293A4B5C6D7E8')
  })

  it('works out who is living', () => {
    expect(byName('Modibbo').isLiving).toBe(false)
    expect(byName('Fadimatu').isLiving).toBe(false) // burial implies death
    expect(byName("Sa'ad").isLiving).toBe(false) // "DEAT Y"
    expect(byName('Zainab').isLiving).toBe(true)
    expect(byName('Aisha').isPrivate).toBe(true)
  })

  it('normalizes braced/dashed uids', () => {
    expect(byName("Sa'ad").uid).toBe('7B3C4D5E6F708192A3B4C5D6E7F8091A')
  })

  it('handles remarriage, divorce, adoption and dangling links', () => {
    const f2 = data.families.find(f => f.id === '@F2@')!
    expect(f2.status).toBe('divorced')
    expect(f2.children).toEqual([{ personId: '@I6@', pedigree: 'adopted' }])
    const f3 = data.families.find(f => f.id === '@F3@')!
    expect(f3.children.map(c => c.personId)).toEqual(['@I4@'])
    expect(warnings.some(w => w.includes('@I99@'))).toBe(true)
  })
})

describe('export round-trip', () => {
  it('re-imports to the same tree', () => {
    const first = importGedcomText(sample).data
    const text = exportGedcom(first)
    const second = importGedcomText(text).data

    expect(second.persons).toHaveLength(first.persons.length)
    expect(second.families).toHaveLength(first.families.length)
    const strip = (d: typeof first) =>
      d.persons.map(p => ({
        name: `${p.prefix ?? ''} ${p.givenName} ${p.surname}`,
        sex: p.sex,
        uid: p.uid,
        living: p.isLiving,
        birth: p.birth?.date,
        death: p.death?.date,
        notes: p.notes,
        events: p.events.length,
        media: p.media.length,
        married: p.marriedName,
        nick: p.nickname,
        priv: p.isPrivate,
      }))
    expect(strip(second)).toEqual(strip(first))
    const adopted = second.families.flatMap(f => f.children).find(c => c.pedigree === 'adopted')
    expect(adopted).toBeTruthy()
  })

  it('wraps long lines with CONC', () => {
    const long = 'x'.repeat(600)
    const text = exportGedcom({
      persons: [
        {
          id: 'a',
          givenName: 'A',
          surname: 'B',
          sex: 'U',
          isLiving: true,
          isPrivate: false,
          events: [],
          media: [],
          citations: [],
          notes: long,
        },
      ],
      families: [],
      sources: [],
    })
    expect(text.split('\r\n').every(l => l.length < 255)).toBe(true)
    expect(importGedcomText(text).data.persons[0].notes).toBe(long)
  })
})

describe('real-world quirks', () => {
  it('decodes ANSEL text', async () => {
    const { decodeAnsel, decodeGedcomBuffer } = await import('../parser')
    // "Müller" and "Łódź" in ANSEL: diacritic byte comes before the letter.
    expect(decodeAnsel(Uint8Array.from([0x4d, 0xe8, 0x75, 0x6c, 0x6c, 0x65, 0x72]))).toBe('Müller')
    expect(decodeAnsel(Uint8Array.from([0xa1, 0xe2, 0x6f, 0x64, 0xe2, 0x7a]))).toBe('Łódź')
    const file = Uint8Array.from([
      ...Buffer.from('0 HEAD\n1 CHAR ANSEL\n0 @I1@ INDI\n1 NAME J'),
      0xe8,
      0x6f,
      ...Buffer.from('rg /M/\n0 TRLR\n'),
    ])
    expect(importGedcomText(decodeGedcomBuffer(file)).data.persons[0].givenName).toBe('Jörg')
  })

  it('treats placeholder names as unknown', () => {
    const { data } = importGedcomText(
      '0 HEAD\n0 @I1@ INDI\n1 NAME Rachel /_____/\n0 @I2@ INDI\n1 NAME ? /Unknown/\n0 TRLR\n',
    )
    expect(data.persons[0]).toMatchObject({ givenName: 'Rachel', surname: '' })
    expect(data.persons[1]).toMatchObject({ givenName: '', surname: '' })
  })

  it('infers that undated ancestors are not living', () => {
    const ged = [
      '0 HEAD',
      '0 @I1@ INDI',
      '1 NAME Old /Grandpa/',
      '1 FAMS @F1@',
      '0 @I2@ INDI',
      '1 NAME Son /Grandpa/',
      '1 FAMC @F1@',
      '1 FAMS @F2@',
      '0 @I3@ INDI',
      '1 NAME Grandson /Grandpa/',
      '1 BIRT',
      '2 DATE 1850',
      '1 FAMC @F2@',
      '0 @I4@ INDI',
      '1 NAME Recent /Person/',
      '1 BIRT',
      '2 DATE 1990',
      '0 @I5@ INDI',
      '1 NAME No /Info/',
      '0 @F1@ FAM',
      '1 HUSB @I1@',
      '1 CHIL @I2@',
      '0 @F2@ FAM',
      '1 HUSB @I2@',
      '1 CHIL @I3@',
      '0 TRLR',
    ].join('\n')
    const living = Object.fromEntries(importGedcomText(ged).data.persons.map(p => [p.givenName, p.isLiving]))
    expect(living).toEqual({ Old: false, Son: false, Grandson: false, Recent: true, No: true })
  })
})
