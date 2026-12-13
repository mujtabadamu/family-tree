'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { requireRole, AuthError } from '@/lib/auth'
import { dateSortKey, dateYear, normalizeDateInput } from '@/lib/gedcom/dates'
import { hasEnded, isCoupleStatus } from '@/lib/relationship'
import { personInput, formDataToPerson, RELATIONS, type Relation } from '@/lib/validation'

export type ActionResult<T = undefined> =
  { ok: true; data?: T } | { ok: false; error: string; fieldErrors?: Record<string, string> }

async function guard<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message }
    console.error(e)
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}

/**
 * Partnership fields from the edit form, named `fam.<familyId>.<field>`:
 * relationship type, marriage date & place, divorce date (MyHeritage's edit box).
 */
function parsePartnerships(
  fd: FormData,
): { updates: Map<string, Prisma.FamilyUpdateManyMutationInput> } | { error: ActionResult<never> } {
  const updates = new Map<string, Prisma.FamilyUpdateManyMutationInput>()
  const fieldErrors: Record<string, string> = {}
  for (const [key, value] of fd.entries()) {
    const m = /^fam\.([\w-]{1,40})\.(status|marriageDate|marriagePlace|divorceDate)$/.exec(key)
    if (!m || typeof value !== 'string') continue
    const [, familyId, field] = m
    const u = updates.get(familyId) ?? {}
    const v = value.trim().slice(0, 300)
    if (field === 'status') {
      if (v && !isCoupleStatus(v)) fieldErrors[key] = 'Unknown relationship'
      u.status = v || null
    } else if (field === 'marriagePlace') {
      u.marriagePlace = v || null
    } else {
      const date = v ? normalizeDateInput(v) : ''
      if (v && !date) fieldErrors[key] = 'Use a date like 12 Mar 1950, 1950 or abt 1950'
      if (field === 'marriageDate') {
        u.marriageDate = date || null
        u.marriageSort = date ? dateSortKey(date) : null
      } else u.divorceDate = date || null
    }
    updates.set(familyId, u)
  }
  // A divorce date only belongs to an ended relationship.
  for (const u of updates.values()) if (typeof u.status === 'string' && !hasEnded(u.status)) u.divorceDate = null
  if (Object.keys(fieldErrors).length)
    return { error: { ok: false, error: 'Please check the highlighted fields', fieldErrors } }
  return { updates }
}

function bornLongAgo(date: string | null) {
  const y = dateYear(date)
  return !!y && new Date().getFullYear() - y > 110
}

function parsePerson(fd: FormData) {
  const parsed = personInput.safeParse(formDataToPerson(fd))
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? 'form')] = issue.message
    return {
      error: { ok: false as const, error: Object.values(fieldErrors)[0] ?? 'Please check the form', fieldErrors },
    }
  }
  const p = parsed.data
  const data = {
    ...p,
    birthSort: dateSortKey(p.birthDate),
    deathSort: dateSortKey(p.deathDate),
    // Anyone with a death date/place, or born over 110 years ago, is not living.
    isLiving: p.deathDate || p.deathPlace || bornLongAgo(p.birthDate) ? false : p.isLiving,
  }
  return { data }
}

function revalidateTree(...personIds: (string | null | undefined)[]) {
  revalidatePath('/')
  revalidatePath('/people')
  for (const id of personIds) if (id) revalidatePath(`/people/${id}`)
}

export async function updatePerson(id: string, fd: FormData): Promise<ActionResult> {
  return guard(async () => {
    await requireRole('EDITOR')
    const { data, error } = parsePerson(fd)
    if (error) return error
    const partnerships = parsePartnerships(fd)
    if ('error' in partnerships) return partnerships.error
    await db.$transaction(async tx => {
      await tx.person.update({ where: { id }, data })
      for (const [familyId, fam] of partnerships.updates) {
        // Only partnerships this person is part of.
        await tx.family.updateMany({ where: { id: familyId, OR: [{ partner1Id: id }, { partner2Id: id }] }, data: fam })
      }
    })
    revalidateTree(id)
    return { ok: true }
  })
}

/**
 * Add a relative to `personId`: either a brand new person (from the form) or an
 * existing one (`existingId`). For children, `familyId` picks which partnership
 * ("new" or empty = a family with only this parent).
 */
export async function addRelative(
  personId: string,
  relation: Relation,
  fd: FormData,
  opts: { existingId?: string; familyId?: string } = {},
): Promise<ActionResult<{ id: string }>> {
  return guard(async () => {
    await requireRole('EDITOR')
    if (!RELATIONS.includes(relation)) return { ok: false, error: 'Unknown relation' }
    const anchor = await db.person.findUnique({ where: { id: personId }, select: { id: true, sex: true } })
    if (!anchor) return { ok: false, error: 'That person no longer exists' }

    let newData: Prisma.PersonCreateInput | null = null
    if (!opts.existingId) {
      const { data, error } = parsePerson(fd)
      if (error) return error
      if (relation === 'father') data.sex = 'M'
      if (relation === 'mother') data.sex = 'F'
      newData = data
    } else if (opts.existingId === personId) {
      return { ok: false, error: 'A person can’t be their own relative' }
    }

    const id = await db.$transaction(async tx => {
      const otherId = opts.existingId ?? (await tx.person.create({ data: newData!, select: { id: true } })).id
      const other = await tx.person.findUniqueOrThrow({ where: { id: otherId }, select: { id: true, sex: true } })

      const parentFamilyOf = async (childId: string) =>
        (
          await tx.familyChild.findFirst({
            where: { childId },
            orderBy: [{ pedigree: { sort: 'asc', nulls: 'first' } }],
            include: { family: true },
          })
        )?.family

      const addChild = async (familyId: string, childId: string) => {
        const exists = await tx.familyChild.findUnique({ where: { familyId_childId: { familyId, childId } } })
        if (exists) return
        const count = await tx.familyChild.count({ where: { familyId } })
        await tx.familyChild.create({ data: { familyId, childId, sortOrder: count } })
      }

      switch (relation) {
        case 'father':
        case 'mother': {
          const slot = relation === 'father' ? 'partner1Id' : 'partner2Id'
          const fam = await parentFamilyOf(personId)
          if (fam && !fam[slot]) {
            await tx.family.update({ where: { id: fam.id }, data: { [slot]: otherId } })
          } else if (fam && fam[slot] === otherId) {
            // already linked
          } else {
            // Join an existing partnership of the other parent if it has the free slot,
            // otherwise start a new family.
            const otherSlot = slot === 'partner1Id' ? 'partner2Id' : 'partner1Id'
            const reuse = !fam ? await tx.family.findFirst({ where: { [slot]: otherId, [otherSlot]: null } }) : null
            const famId = reuse?.id ?? (await tx.family.create({ data: { [slot]: otherId } })).id
            await addChild(famId, personId)
          }
          break
        }
        case 'spouse': {
          const exists = await tx.family.findFirst({
            where: {
              OR: [
                { partner1Id: personId, partner2Id: otherId },
                { partner1Id: otherId, partner2Id: personId },
              ],
            },
          })
          if (!exists) {
            const anchorFirst = anchor.sex === 'M' || (anchor.sex === 'U' && other.sex !== 'M')
            await tx.family.create({
              data: {
                partner1Id: anchorFirst ? personId : otherId,
                partner2Id: anchorFirst ? otherId : personId,
                status: 'married',
              },
            })
          }
          break
        }
        case 'child': {
          let famId = opts.familyId && opts.familyId !== 'new' ? opts.familyId : undefined
          if (famId) {
            const fam = await tx.family.findUnique({ where: { id: famId } })
            if (!fam || (fam.partner1Id !== personId && fam.partner2Id !== personId)) famId = undefined
          }
          if (!famId) {
            const single = await tx.family.findFirst({
              where: {
                OR: [
                  { partner1Id: personId, partner2Id: null },
                  { partner2Id: personId, partner1Id: null },
                ],
              },
            })
            famId =
              single?.id ??
              (
                await tx.family.create({
                  data: anchor.sex === 'F' ? { partner2Id: personId } : { partner1Id: personId },
                })
              ).id
          }
          await addChild(famId, otherId)
          break
        }
        case 'sibling': {
          const fam = await parentFamilyOf(personId)
          const famId = fam?.id ?? (await tx.family.create({ data: {} })).id
          if (!fam) await addChild(famId, personId)
          await addChild(famId, otherId)
          break
        }
      }
      return otherId
    })

    revalidateTree(personId, id)
    return { ok: true, data: { id } }
  })
}

export async function deletePerson(id: string): Promise<ActionResult> {
  return guard(async () => {
    await requireRole('EDITOR')
    await db.$transaction(async tx => {
      await tx.person.delete({ where: { id } })
      // Remove families left with nobody in them.
      await tx.family.deleteMany({ where: { partner1Id: null, partner2Id: null, children: { none: {} } } })
      await tx.user.updateMany({ where: { personId: id }, data: { personId: null } })
    })
    revalidateTree()
    return { ok: true }
  })
}

/** Remove a parent-child link (the people themselves are kept). */
export async function unlinkChild(familyId: string, childId: string): Promise<ActionResult> {
  return guard(async () => {
    await requireRole('EDITOR')
    const fam = await db.family.findUnique({ where: { id: familyId }, select: { partner1Id: true, partner2Id: true } })
    await db.familyChild.delete({ where: { familyId_childId: { familyId, childId } } })
    await db.family.deleteMany({ where: { id: familyId, partner1Id: null, partner2Id: null, children: { none: {} } } })
    revalidateTree(childId, fam?.partner1Id, fam?.partner2Id)
    return { ok: true }
  })
}

/** Remove a person from a partnership (their children stay linked to the other partner). */
export async function unlinkPartner(familyId: string, personId: string): Promise<ActionResult> {
  return guard(async () => {
    await requireRole('EDITOR')
    const fam = await db.family.findUnique({ where: { id: familyId } })
    if (!fam) return { ok: false, error: 'That family no longer exists' }
    const slot = fam.partner1Id === personId ? 'partner1Id' : fam.partner2Id === personId ? 'partner2Id' : null
    if (!slot) return { ok: false, error: 'Not a partner in this family' }
    await db.family.update({ where: { id: familyId }, data: { [slot]: null } })
    await db.family.deleteMany({ where: { id: familyId, partner1Id: null, partner2Id: null, children: { none: {} } } })
    revalidateTree(fam.partner1Id, fam.partner2Id)
    return { ok: true }
  })
}

/** Link the signed-in user to a person in the tree ("This is me"). */
export async function setMyPerson(personId: string | null): Promise<ActionResult> {
  return guard(async () => {
    const user = await requireRole('VIEWER')
    await db.user.update({ where: { id: user.id }, data: { personId } })
    revalidateTree(personId)
    return { ok: true }
  })
}
