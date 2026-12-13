import { describe, it, expect } from 'vitest'
import { hasEnded, parseCoupleStatus, partnerTitle, COUPLE_STATUSES } from '../relationship'
import { importGedcomText } from '../gedcom/import'
import { exportGedcom } from '../gedcom/export'
import { FamilyGraph } from '../graph'
import { layoutTree } from '../tree-layout'

describe('couple relationship types', () => {
  it('offers the same choices as MyHeritage', () => {
    expect(COUPLE_STATUSES).toEqual([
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
    ])
  })

  it('draws a broken line only for relationships that ended', () => {
    expect(['divorced', 'separated', 'annulled'].every(hasEnded)).toBe(true)
    expect(['married', 'widowed', 'engaged', 'partners', 'friends', 'unknown', 'other', null].some(hasEnded)).toBe(
      false,
    )
  })

  it('names the partner by relationship and sex', () => {
    expect(partnerTitle('divorced', 'M')).toBe('Ex-husband')
    expect(partnerTitle('married', 'F')).toBe('Wife')
    expect(partnerTitle('engaged', 'M')).toBe('Fiancé')
    expect(partnerTitle('widowed', 'F')).toBe('Late wife')
    expect(partnerTitle('partners', 'M')).toBe('Partner')
  })

  it('reads statuses written by genealogy apps', () => {
    expect(parseCoupleStatus('Divorced')).toBe('divorced')
    expect(parseCoupleStatus('Annulment')).toBe('annulled')
    expect(parseCoupleStatus('Engaged')).toBe('engaged')
    expect(parseCoupleStatus('Never married')).toBe('partners')
    expect(parseCoupleStatus('')).toBeUndefined()
  })

  it('keeps the relationship type through GEDCOM export and re-import', () => {
    const ged = [
      '0 HEAD',
      '1 CHAR UTF-8',
      '0 @I1@ INDI',
      '1 NAME Musa /Bello/',
      '1 SEX M',
      '1 FAMS @F1@',
      '0 @I2@ INDI',
      '1 NAME Aisha /Umar/',
      '1 SEX F',
      '1 FAMS @F1@',
      '0 @F1@ FAM',
      '1 HUSB @I1@',
      '1 WIFE @I2@',
      '1 _STAT Separated',
      '1 MARR',
      '2 DATE 1990',
      '0 TRLR',
    ].join('\n')
    const first = importGedcomText(ged).data
    expect(first.families[0].status).toBe('separated')
    const again = importGedcomText(exportGedcom(first, { appName: 'test' })).data
    expect(again.families[0].status).toBe('separated')

    const g = new FamilyGraph({
      version: '1',
      people: first.persons.map(p => ({ id: p.id, given: p.givenName, surname: p.surname, sex: p.sex, living: false })),
      families: first.families.map(f => ({
        id: f.id,
        p1: f.partner1Id ?? undefined,
        p2: f.partner2Id ?? undefined,
        status: f.status ?? undefined,
        children: [],
      })),
    })
    const l = layoutTree(g, first.persons[0].id, { ancestors: 0, descendants: 1, siblings: false, placeholders: false })
    expect(l.links.find(k => k.kind === 'couple')?.style).toBe('dotted')
  })
})
