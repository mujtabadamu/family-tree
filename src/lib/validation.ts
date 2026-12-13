import { z } from 'zod'
import { normalizeDateInput } from './gedcom/dates'

const text = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform(v => v || null)

export const personInput = z
  .object({
    givenName: z.string().trim().max(200).default(''),
    surname: z.string().trim().max(200).default(''),
    nickname: text(),
    prefix: text(60),
    suffix: text(60),
    marriedName: text(),
    sex: z.enum(['M', 'F', 'U']).default('U'),
    isLiving: z.boolean().default(true),
    isPrivate: z.boolean().default(false),
    birthDate: text(100).transform(v => normalizeDateInput(v)),
    birthPlace: text(300),
    deathDate: text(100).transform(v => normalizeDateInput(v)),
    deathPlace: text(300),
    photoUrl: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .transform(v => v || null)
      .refine(v => !v || /^https?:\/\//i.test(v), 'Photo must be a web address starting with http(s)://'),
    notes: text(20_000),
  })
  .refine(p => p.givenName || p.surname, { message: 'Enter at least a first name or a surname', path: ['givenName'] })

export type PersonInput = z.input<typeof personInput>

export function formDataToPerson(fd: FormData): PersonInput {
  const s = (k: string) => (fd.get(k) as string | null) ?? undefined
  return {
    givenName: s('givenName') ?? '',
    surname: s('surname') ?? '',
    nickname: s('nickname'),
    prefix: s('prefix'),
    suffix: s('suffix'),
    marriedName: s('marriedName'),
    sex: (s('sex') as 'M' | 'F' | 'U') || 'U',
    isLiving: fd.get('isLiving') === 'on',
    isPrivate: fd.get('isPrivate') === 'on',
    birthDate: s('birthDate'),
    birthPlace: s('birthPlace'),
    deathDate: s('deathDate'),
    deathPlace: s('deathPlace'),
    photoUrl: s('photoUrl'),
    notes: s('notes'),
  }
}

export const RELATIONS = ['father', 'mother', 'spouse', 'child', 'sibling'] as const
export type Relation = (typeof RELATIONS)[number]
