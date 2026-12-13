import type { Metadata } from 'next'
import Link from 'next/link'
import Form from 'next/form'
import type { Prisma } from '@prisma/client'
import { Search, ChevronLeft, ChevronRight, GitBranch } from 'lucide-react'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { visibilityFor, PRIVATE_NAME } from '@/lib/privacy'
import { formatYear } from '@/lib/gedcom/dates'
import { Avatar } from '@/components/ui/avatar'
import { cn, plural } from '@/lib/utils'

export const metadata: Metadata = { title: 'People' }

const PAGE_SIZE = 60
const SORTS = {
  name: [{ surname: 'asc' }, { givenName: 'asc' }],
  given: [{ givenName: 'asc' }, { surname: 'asc' }],
  born: [{ birthSort: { sort: 'asc', nulls: 'last' } }, { surname: 'asc' }],
  recent: [{ updatedAt: 'desc' }],
} satisfies Record<string, Prisma.PersonOrderByWithRelationInput[]>

export default async function PeoplePage(props: PageProps<'/people'>) {
  const sp = await props.searchParams
  const q = (typeof sp.q === 'string' ? sp.q : '').trim()
  const surname = typeof sp.surname === 'string' ? sp.surname : ''
  const sort = (typeof sp.sort === 'string' && sp.sort in SORTS ? sp.sort : 'name') as keyof typeof SORTS
  const page = Math.max(1, Number(sp.page) || 1)
  const viewer = await getCurrentUser()

  const where: Prisma.PersonWhereInput = { AND: [] }
  const and = where.AND as Prisma.PersonWhereInput[]
  if (!viewer) and.push({ isPrivate: false })
  if (surname) and.push({ surname: { equals: surname, mode: 'insensitive' } })
  for (const term of q.split(/\s+/).filter(Boolean).slice(0, 5)) {
    and.push({
      OR: [
        { givenName: { contains: term, mode: 'insensitive' } },
        { surname: { contains: term, mode: 'insensitive' } },
        { nickname: { contains: term, mode: 'insensitive' } },
        { marriedName: { contains: term, mode: 'insensitive' } },
        ...(viewer ? [{ birthPlace: { contains: term, mode: 'insensitive' as const } }] : []),
      ],
    })
  }

  const [total, people, surnames] = await Promise.all([
    db.person.count({ where }),
    db.person.findMany({
      where,
      orderBy: SORTS[sort],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        givenName: true,
        surname: true,
        nickname: true,
        sex: true,
        isLiving: true,
        isPrivate: true,
        birthDate: true,
        deathDate: true,
        birthPlace: true,
        photoUrl: true,
      },
    }),
    db.person.groupBy({
      by: ['surname'],
      where: viewer ? {} : { isPrivate: false },
      _count: { _all: true },
      orderBy: { _count: { surname: 'desc' } },
      take: 14,
    }),
  ])
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const href = (over: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams()
    const merged: Record<string, string | number | undefined> = {
      q,
      surname,
      sort: sort === 'name' ? undefined : sort,
      page: undefined,
      ...over,
    }
    for (const [k, v] of Object.entries(merged))
      if (v !== undefined && v !== '' && !(k === 'page' && v === 1)) params.set(k, String(v))
    const s = params.toString()
    return s ? `/people?${s}` : '/people'
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl text-ink">People</h1>
          <p className="mt-1 text-muted">
            {plural(total, 'person', 'people')}
            {q || surname ? ' found' : ' in the tree'}
          </p>
        </div>
        <Form action="/people" className="flex w-full gap-2 sm:w-auto">
          {surname && <input type="hidden" name="surname" value={surname} />}
          {sort !== 'name' && <input type="hidden" name="sort" value={sort} />}
          <label className="relative flex-1 sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              name="q"
              defaultValue={q}
              placeholder={viewer ? 'Name, nickname or place…' : 'Name or nickname…'}
              className="h-10 w-full rounded-lg border border-line bg-card pl-9 pr-3 text-sm shadow-card focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
          </label>
        </Form>
      </header>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Link href={href({ surname: undefined })} className={chip(!surname)}>
          All
        </Link>
        {surnames
          .filter(s => s.surname)
          .map(s => (
            <Link
              key={s.surname}
              href={href({ surname: s.surname })}
              className={chip(surname.toLowerCase() === s.surname.toLowerCase())}
            >
              {s.surname} <span className="opacity-60 tabular">{s._count._all}</span>
            </Link>
          ))}
        <span className="ml-auto flex items-center gap-1 text-sm text-muted">
          Sort:
          {(
            [
              ['name', 'Surname'],
              ['given', 'First name'],
              ['born', 'Birth'],
              ['recent', 'Recently changed'],
            ] as const
          ).map(([k, label]) => (
            <Link
              key={k}
              href={href({ sort: k === 'name' ? undefined : k })}
              className={cn('rounded-md px-2 py-1', sort === k ? 'bg-ink/[0.06] text-ink' : 'hover:text-ink')}
            >
              {label}
            </Link>
          ))}
        </span>
      </div>

      {people.length === 0 ? (
        <div className="mt-16 text-center text-muted">
          <p>No one matches{q && <> “{q}”</>}.</p>
          {(q || surname) && (
            <Link href="/people" className="mt-2 inline-block text-brand hover:underline">
              Clear search
            </Link>
          )}
        </div>
      ) : (
        <ul className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {people.map(p => {
            const vis = visibilityFor(p, viewer)
            const hidden = vis === 'hidden'
            const full = vis === 'full'
            const years = full
              ? p.isLiving
                ? formatYear(p.birthDate) && `b. ${formatYear(p.birthDate)}`
                : `${formatYear(p.birthDate) || '?'} – ${formatYear(p.deathDate) || '?'}`
              : p.isLiving
                ? 'Living'
                : ''
            return (
              <li
                key={p.id}
                className="group relative flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5 shadow-card transition hover:border-line-strong hover:shadow-lift"
              >
                <Avatar
                  given={hidden ? PRIVATE_NAME : p.givenName}
                  surname={hidden ? '' : p.surname}
                  sex={hidden ? 'U' : p.sex}
                  photo={full ? p.photoUrl : null}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  {hidden ? (
                    <span className="text-sm text-muted">{PRIVATE_NAME}</span>
                  ) : (
                    <Link
                      href={`/people/${p.id}`}
                      className="block truncate text-sm font-semibold text-ink after:absolute after:inset-0"
                    >
                      {p.givenName} {p.surname}
                      {p.nickname && <span className="font-normal text-muted"> “{p.nickname}”</span>}
                    </Link>
                  )}
                  <p className="truncate text-xs text-muted tabular">
                    {[years, full && p.birthPlace].filter(Boolean).join(' · ') || ' '}
                  </p>
                </div>
                {!hidden && (
                  <Link
                    href={`/tree?focus=${p.id}`}
                    title="Show in tree"
                    className="relative z-10 rounded-lg p-2 text-muted opacity-0 transition group-hover:opacity-100 hover:bg-brand-soft hover:text-brand focus:opacity-100"
                  >
                    <GitBranch className="size-4" />
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-2 text-sm">
          <PageLink href={page > 1 ? href({ page: page - 1 }) : undefined}>
            <ChevronLeft className="size-4" /> Previous
          </PageLink>
          <span className="px-3 text-muted tabular">
            Page {page} of {pages}
          </span>
          <PageLink href={page < pages ? href({ page: page + 1 }) : undefined}>
            Next <ChevronRight className="size-4" />
          </PageLink>
        </nav>
      )}
    </main>
  )
}

function chip(active: boolean) {
  return cn(
    'rounded-full border px-3 py-1 text-sm transition',
    active ? 'border-brand bg-brand text-white' : 'border-line bg-card text-ink-soft hover:border-line-strong',
  )
}

function PageLink({ href, children }: { href?: string; children: React.ReactNode }) {
  if (!href) return <span className="flex items-center gap-1 rounded-lg px-3 py-2 text-muted/50">{children}</span>
  return (
    <Link
      href={href}
      className="flex items-center gap-1 rounded-lg border border-line bg-card px-3 py-2 shadow-card hover:border-line-strong"
    >
      {children}
    </Link>
  )
}
