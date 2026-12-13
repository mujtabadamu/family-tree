import { requireRole, AuthError } from '@/lib/auth'
import { exportGedcom } from '@/lib/gedcom/export'
import { loadTreeData } from '@/lib/tree-io'
import { SITE_NAME } from '@/lib/utils'

export const maxDuration = 120

export async function GET(req: Request) {
  try {
    await requireRole('EDITOR')
    const privatize = new URL(req.url).searchParams.get('living') === 'private'
    const data = await loadTreeData()
    const text = exportGedcom(data, { appName: SITE_NAME, treeName: SITE_NAME, privatizeLiving: privatize })
    const date = new Date().toISOString().slice(0, 10)
    const slug =
      SITE_NAME.toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'family-tree'
    return new Response('﻿' + text, {
      headers: {
        'Content-Type': 'text/vnd.familysearch.gedcom; charset=utf-8',
        'Content-Disposition': `attachment; filename="${slug}-${date}.ged"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status })
    throw e
  }
}
