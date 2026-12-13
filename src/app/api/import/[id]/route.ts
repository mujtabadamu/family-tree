// Step 2 of an import: apply (POST) or discard (DELETE) a previewed file.

import { revalidatePath } from 'next/cache'
import { requireRole, AuthError } from '@/lib/auth'
import { db } from '@/lib/db'
import { importGedcomText } from '@/lib/gedcom/import'
import { applyImport } from '@/lib/tree-io'

export const maxDuration = 300

export async function POST(_req: Request, ctx: RouteContext<'/api/import/[id]'>) {
  const { id } = await ctx.params
  try {
    await requireRole('ADMIN')
    const job = await db.importJob.findUnique({ where: { id } })
    if (!job || job.status !== 'preview')
      return Response.json({ error: 'This import has expired. Please upload the file again.' }, { status: 404 })

    const started = Date.now()
    const { data } = importGedcomText(job.content)
    const plan = await applyImport(data)
    const ms = Date.now() - started

    await db.importJob.update({
      where: { id },
      data: { status: 'applied', appliedAt: new Date(), summary: { ...(job.summary as object), plan, durationMs: ms } },
    })
    revalidatePath('/', 'layout')
    return Response.json({ ok: true, plan, durationMs: ms })
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status })
    console.error('Import failed', e)
    await db.importJob.update({ where: { id }, data: { status: 'failed', error: String(e) } }).catch(() => {})
    return Response.json({ error: 'The import failed and nothing was changed. Please try again.' }, { status: 500 })
  }
}

export async function DELETE(_req: Request, ctx: RouteContext<'/api/import/[id]'>) {
  const { id } = await ctx.params
  try {
    await requireRole('ADMIN')
    await db.importJob.deleteMany({ where: { id, status: 'preview' } })
    return new Response(null, { status: 204 })
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status })
    throw e
  }
}
