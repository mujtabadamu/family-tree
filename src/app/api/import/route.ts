// Step 1 of an import: upload a GEDCOM (or a .zip containing one), parse it,
// compare it with the current tree and keep it as a preview to confirm.

import { unzipSync } from 'fflate'
import { requireRole, AuthError } from '@/lib/auth'
import { db } from '@/lib/db'
import { decodeGedcomBuffer } from '@/lib/gedcom/parser'
import { importGedcomText } from '@/lib/gedcom/import'
import { planImport } from '@/lib/tree-io'

export const maxDuration = 300
const MAX_BYTES = 100 * 1024 * 1024

export async function POST(req: Request) {
  try {
    const user = await requireRole('ADMIN')
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) return Response.json({ error: 'Choose a .ged file to upload' }, { status: 400 })
    if (file.size > MAX_BYTES) return Response.json({ error: 'That file is larger than 100 MB' }, { status: 413 })

    let bytes = new Uint8Array(await file.arrayBuffer())
    let fileName = file.name
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      const entries = unzipSync(bytes, { filter: f => /\.ged$/i.test(f.name) })
      const first = Object.entries(entries)[0]
      if (!first) return Response.json({ error: 'That zip file doesn’t contain a .ged file' }, { status: 400 })
      ;[fileName, bytes] = [first[0].split('/').pop()!, first[1]]
    }

    const text = decodeGedcomBuffer(bytes)
    if (!/^\s*0\s+HEAD/m.test(text.slice(0, 5000))) {
      return Response.json(
        {
          error:
            'This doesn’t look like a GEDCOM file. In MyHeritage choose “Export to GEDCOM” and upload the .ged file you receive.',
        },
        { status: 400 },
      )
    }

    const { data, warnings, source } = importGedcomText(text)
    if (!data.persons.length) return Response.json({ error: 'No people were found in this file' }, { status: 400 })
    const plan = await planImport(data)

    const summary = { plan, warnings: warnings.slice(0, 200), warningCount: warnings.length }
    const job = await db.importJob.create({
      data: {
        userId: user.id,
        fileName,
        fileSize: bytes.length,
        status: 'preview',
        source: source ?? null,
        content: text,
        summary,
      },
      select: { id: true },
    })
    // Old previews nobody confirmed just take up space.
    await db.importJob.deleteMany({ where: { status: 'preview', id: { not: job.id } } })

    return Response.json({ id: job.id, fileName, source, ...summary })
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status })
    console.error('Import preview failed', e)
    return Response.json({ error: 'We couldn’t read that file. Is it a GEDCOM export?' }, { status: 500 })
  }
}
