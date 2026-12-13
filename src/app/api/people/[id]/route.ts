import { getCurrentUser } from '@/lib/auth'
import { getPersonDetail } from '@/lib/person-server'

export async function GET(_req: Request, ctx: RouteContext<'/api/people/[id]'>) {
  const { id } = await ctx.params
  const viewer = await getCurrentUser()
  const person = await getPersonDetail(id, viewer)
  if (!person) return Response.json({ error: 'Not found' }, { status: 404 })
  return Response.json(person, { headers: { 'Cache-Control': 'private, no-cache' } })
}
