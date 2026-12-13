import { gzipSync } from 'node:zlib'
import { getCurrentUser } from '@/lib/auth'
import { loadGraph, treeVersion } from '@/lib/graph-server'

export async function GET(req: Request) {
  const viewer = await getCurrentUser()
  // ETag lets the browser revalidate cheaply: unchanged trees return 304.
  const etag = `"${await treeVersion()}-${viewer ? 'u' + (viewer.personId ?? '') : 'a'}"`
  const headers: Record<string, string> = {
    ETag: etag,
    'Cache-Control': 'private, no-cache',
    Vary: 'Cookie, Accept-Encoding',
  }
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers })

  const json = JSON.stringify(await loadGraph(viewer))
  // The whole tree is a few MB of very repetitive JSON for large families: compress it (≈10× smaller).
  if (/\bgzip\b/.test(req.headers.get('accept-encoding') ?? '') && json.length > 2048) {
    return new Response(gzipSync(json, { level: 6 }), {
      headers: { ...headers, 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
    })
  }
  return new Response(json, { headers: { ...headers, 'Content-Type': 'application/json' } })
}
