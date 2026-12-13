'use server'

import { revalidatePath } from 'next/cache'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireRole, AuthError } from '@/lib/auth'
import type { ActionResult } from './people'

const newUser = z.object({
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role: z.enum(['VIEWER', 'EDITOR', 'ADMIN']),
})

async function wrap(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message }
    console.error(e)
    return { ok: false, error: 'Something went wrong' }
  }
}

export async function createUser(fd: FormData): Promise<ActionResult> {
  return wrap(async () => {
    await requireRole('ADMIN')
    const parsed = newUser.safeParse(Object.fromEntries(fd))
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
    const { name, email, password, role } = parsed.data
    if (await db.user.findUnique({ where: { email } })) return { ok: false, error: 'Someone already uses that email' }
    await db.user.create({ data: { name: name || null, email, role, password: await bcrypt.hash(password, 12) } })
    revalidatePath('/admin')
    return { ok: true }
  })
}

export async function setUserRole(userId: string, role: 'VIEWER' | 'EDITOR' | 'ADMIN'): Promise<ActionResult> {
  return wrap(async () => {
    const me = await requireRole('ADMIN')
    if (me.id === userId && role !== 'ADMIN') return { ok: false, error: 'You can’t remove your own admin access' }
    await db.user.update({ where: { id: userId }, data: { role } })
    revalidatePath('/admin')
    return { ok: true }
  })
}

export async function deleteUser(userId: string): Promise<ActionResult> {
  return wrap(async () => {
    const me = await requireRole('ADMIN')
    if (me.id === userId) return { ok: false, error: 'You can’t delete your own account' }
    await db.user.delete({ where: { id: userId } })
    revalidatePath('/admin')
    return { ok: true }
  })
}

export async function linkUserToPerson(userId: string, personId: string | null): Promise<ActionResult> {
  return wrap(async () => {
    await requireRole('ADMIN')
    await db.user.update({ where: { id: userId }, data: { personId } })
    revalidatePath('/admin')
    return { ok: true }
  })
}
