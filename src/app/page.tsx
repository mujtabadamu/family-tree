import Link from 'next/link'
import { ArrowRight, GitBranch, Users, Upload, Cake } from 'lucide-react'
import { db } from '@/lib/db'
import { getCurrentUser, hasRole } from '@/lib/auth'
import { formatYear } from '@/lib/gedcom/dates'
import { ButtonLink } from '@/components/ui/button'
import { Avatar } from '@/components/ui/avatar'
import { SearchButton } from '@/components/search/search-button'
import { SITE_NAME, plural } from '@/lib/utils'

export default async function HomePage() {
  const viewer = await getCurrentUser()
  const total = await db.person.count()

  if (total === 0) return <Welcome isAdmin={hasRole(viewer, 'ADMIN')} signedIn={!!viewer} />

  const visible = viewer ? {} : { isPrivate: false }
  const now = new Date()
  const mmdd = (now.getMonth() + 1) * 100 + now.getDate()

  const [families, deceased, surnames, earliest, recent, onThisDay] = await Promise.all([
    db.family.count(),
    db.person.count({ where: { isLiving: false } }),
    db.person.groupBy({
      by: ['surname'],
      where: { ...visible, surname: { not: '' } },
      _count: { _all: true },
      orderBy: { _count: { surname: 'desc' } },
      take: 12,
    }),
    db.person.findFirst({
      where: { birthSort: { not: null }, ...visible, ...(viewer ? {} : { isLiving: false }) },
      orderBy: { birthSort: 'asc' },
      select: { birthDate: true },
    }),
    db.person.findMany({
      where: viewer ? {} : { isPrivate: false, isLiving: false },
      orderBy: { updatedAt: 'desc' },
      take: 6,
      select: {
        id: true,
        givenName: true,
        surname: true,
        sex: true,
        photoUrl: true,
        birthDate: true,
        deathDate: true,
        isLiving: true,
      },
    }),
    // Birthdays today (month/day match on the sortable YYYYMMDD key).
    db.$queryRaw<
      {
        id: string
        givenName: string
        surname: string
        sex: 'M' | 'F' | 'U'
        photoUrl: string | null
        birthSort: number
        isLiving: boolean
      }[]
    >`
      SELECT id, "givenName", surname, sex, "photoUrl", "birthSort", "isLiving" FROM "Person"
      WHERE "birthSort" IS NOT NULL AND "birthSort" % 10000 = ${mmdd}
        AND (${!!viewer} OR ("isPrivate" = false AND "isLiving" = false))
      ORDER BY "birthSort" ASC LIMIT 6`,
  ])

  const visibleToday = onThisDay
  const topSurname = surnames[0]?.surname

  return (
    <main>
      <section className="relative overflow-hidden border-b border-line">
        <div className="absolute inset-0 -z-10 opacity-60 [background-image:radial-gradient(var(--color-line)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <p className="text-sm font-medium uppercase tracking-[0.14em] text-gold">Our family history</p>
          <h1 className="mt-3 max-w-3xl font-display text-5xl leading-[1.05] text-ink sm:text-6xl">{SITE_NAME}</h1>
          <p className="mt-5 max-w-xl text-lg text-ink-soft">
            {plural(total, 'person', 'people')} across {plural(families, 'family', 'families')}
            {earliest?.birthDate && <>, reaching back to {formatYear(earliest.birthDate)}</>}. Find anyone in seconds
            and see exactly how you’re connected.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/tree" size="lg">
              <GitBranch className="size-5" /> Explore the tree
            </ButtonLink>
            <SearchButton />
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 py-10 sm:grid-cols-4 sm:px-6">
        <Stat label="People" value={total} />
        <Stat label="Families" value={families} />
        <Stat label="Surnames" value={surnames.length >= 12 ? '12+' : surnames.length} />
        <Stat label="Remembered ancestors" value={deceased} />
      </section>

      <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-20 sm:px-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-[0.1em] text-muted">Family names</h2>
          <div className="flex flex-wrap gap-2">
            {surnames.map(s => (
              <Link
                key={s.surname}
                href={`/people?surname=${encodeURIComponent(s.surname)}`}
                className="rounded-full border border-line bg-card px-4 py-2 text-sm shadow-card transition hover:border-brand hover:text-brand"
              >
                <span className="font-medium">{s.surname}</span>{' '}
                <span className="text-muted tabular">{s._count._all}</span>
              </Link>
            ))}
            <Link
              href="/people"
              className="flex items-center gap-1 rounded-full px-4 py-2 text-sm text-brand hover:underline"
            >
              Everyone <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {recent.length > 0 && (
            <>
              <h2 className="mb-4 mt-12 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
                Recently updated
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {recent.map(p => (
                  <li key={p.id}>
                    <Link
                      href={`/people/${p.id}`}
                      className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5 shadow-card transition hover:border-line-strong hover:shadow-lift"
                    >
                      <Avatar given={p.givenName} surname={p.surname} sex={p.sex} photo={p.photoUrl} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">
                          {p.givenName} {p.surname}
                        </span>
                        <span className="block text-xs text-muted tabular">
                          {p.isLiving
                            ? formatYear(p.birthDate)
                              ? `b. ${formatYear(p.birthDate)}`
                              : 'Living'
                            : `${formatYear(p.birthDate) || '?'} – ${formatYear(p.deathDate) || '?'}`}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <aside className="space-y-8">
          <div className="rounded-2xl border border-line bg-card p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
              <Cake className="size-4" /> Born on this day
            </h2>
            {visibleToday.length ? (
              <ul className="mt-4 space-y-3">
                {visibleToday.map(p => (
                  <li key={p.id}>
                    <Link href={`/people/${p.id}`} className="flex items-center gap-3 hover:text-brand">
                      <Avatar given={p.givenName} surname={p.surname} sex={p.sex} photo={p.photoUrl} size="sm" />
                      <span className="text-sm">
                        <span className="font-medium">
                          {p.givenName} {p.surname}
                        </span>
                        <span className="block text-xs text-muted">
                          {Math.floor(p.birthSort / 10000)}
                          {p.isLiving && ` · turns ${now.getFullYear() - Math.floor(p.birthSort / 10000)}`}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted">No recorded birthdays today.</p>
            )}
          </div>

          {topSurname && (
            <div className="rounded-2xl bg-brand p-5 text-white shadow-card">
              <h2 className="font-display text-xl">Find your place</h2>
              <p className="mt-1 text-sm text-white/80">
                Search for yourself or a relative, then open them in the tree to see every connection.
              </p>
              <ButtonLink href="/people" variant="secondary" size="sm" className="mt-4 border-transparent">
                <Users className="size-4" /> Browse people
              </ButtonLink>
            </div>
          )}
        </aside>
      </section>
    </main>
  )
}

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card px-5 py-4 shadow-card">
      <p className="font-display text-3xl text-ink tabular">
        {typeof value === 'number' ? value.toLocaleString() : value}
      </p>
      <p className="text-sm text-muted">
        {label}
        {hint && <span className="hidden lg:inline"> · {hint}</span>}
      </p>
    </div>
  )
}

function Welcome({ isAdmin, signedIn }: { isAdmin: boolean; signedIn: boolean }) {
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-3xl flex-col justify-center px-4 py-16 sm:px-6">
      <p className="text-sm font-medium uppercase tracking-[0.14em] text-gold">Welcome</p>
      <h1 className="mt-3 font-display text-5xl leading-tight text-ink">{SITE_NAME}</h1>
      <p className="mt-4 text-lg text-ink-soft">Bring your family tree over from MyHeritage in three steps:</p>
      <ol className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          ['Export', 'In MyHeritage open Family tree → Manage trees → Export to GEDCOM.'],
          ['Download', 'MyHeritage emails you a link to the .ged file. Download it.'],
          ['Import', 'Upload it here. You’ll see a preview before anything is saved.'],
        ].map(([title, text], i) => (
          <li key={title} className="rounded-2xl border border-line bg-card p-5 shadow-card">
            <span className="flex size-8 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">
              {i + 1}
            </span>
            <h2 className="mt-3 font-medium text-ink">{title}</h2>
            <p className="mt-1 text-sm text-muted">{text}</p>
          </li>
        ))}
      </ol>
      <div className="mt-8">
        {isAdmin ? (
          <ButtonLink href="/admin" size="lg">
            <Upload className="size-5" /> Import your tree
          </ButtonLink>
        ) : signedIn ? (
          <p className="text-muted">Ask an administrator to import the family tree.</p>
        ) : (
          <ButtonLink href="/signin" size="lg">
            Sign in to get started <ArrowRight className="size-4" />
          </ButtonLink>
        )}
      </div>
    </main>
  )
}
