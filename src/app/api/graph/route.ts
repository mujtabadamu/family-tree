import { getCurrentUser } from '@/lib/auth'
import { loadGraph, treeVersion } from '@/lib/graph-server'

// The whole tree in one response. It is a few MB of very repetitive JSON for large
// families; compression is left to the host (`next start` and Vercel both gzip it).
// Compressing here as well breaks on Vercel, which does not pass a function's own
// Content-Encoding through, so the browser receives raw gzip bytes as "JSON".
export async function GET(req: Request) {
  const viewer = await getCurrentUser()
  // ETag lets the browser revalidate cheaply: unchanged trees return 304.
  const etag = `"${await treeVersion()}-${viewer ? 'u' + (viewer.personId ?? '') : 'a'}"`
  const headers: Record<string, string> = {
    ETag: etag,
    'Cache-Control': 'private, no-cache',
    Vary: 'Cookie',
  }
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers })

  return Response.json(await loadGraph(viewer), { headers })
}
