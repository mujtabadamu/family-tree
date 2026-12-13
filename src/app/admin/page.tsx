import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Download, Upload, Users, History, ExternalLink } from 'lucide-react'
import { getCurrentUser, hasRole } from '@/lib/auth'
import { db } from '@/lib/db'
import { ImportPanel } from '@/components/admin/import-panel'
import { MembersPanel } from '@/components/admin/members-panel'
import { buttonClass } from '@/components/ui/button'
import { plural } from '@/lib/utils'

export const metadata: Metadata = { title: 'Manage' }

export default async function AdminPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/signin?callbackUrl=/admin')
  if (!hasRole(user, 'ADMIN')) redirect('/')

  const [personCount, familyCount, users, imports] = await Promise.all([
    db.person.count(),
    db.family.count(),
    db.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, email: true, role: true, personId: true },
    }),
    db.importJob.findMany({
      where: { status: { in: ['applied', 'failed'] } },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: {
        id: true,
        fileName: true,
        status: true,
        createdAt: true,
        appliedAt: true,
        summary: true,
        user: { select: { name: true, email: true } },
      },
    }),
  ])
  const linked = await db.person.findMany({
    where: { id: { in: users.map(u => u.personId).filter(Boolean) as string[] } },
    select: { id: true, givenName: true, surname: true },
  })
  const nameOf = new Map(linked.map(p => [p.id, `${p.givenName} ${p.surname}`.trim()]))

  return (
    <main className="mx-auto max-w-4xl space-y-12 px-4 py-10 sm:px-6">
      <header>
        <h1 className="font-display text-3xl text-ink">Manage the tree</h1>
        <p className="mt-1 text-muted">
          {plural(personCount, 'person', 'people')} · {plural(familyCount, 'family', 'families')}
        </p>
      </header>

      <section className="space-y-4">
        <SectionTitle icon={<Upload className="size-4" />} title="Import from MyHeritage" />
        <details className="group rounded-2xl border border-line bg-card px-5 py-4 text-sm shadow-card">
          <summary className="cursor-pointer select-none font-medium text-ink marker:text-muted">
            How to get your GEDCOM file from MyHeritage
          </summary>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-ink-soft">
            <li>
              Sign in at{' '}
              <a
                className="text-brand underline-offset-2 hover:underline"
                href="https://www.myheritage.com"
                target="_blank"
                rel="noreferrer"
              >
                myheritage.com <ExternalLink className="inline size-3" />
              </a>{' '}
              and open <b>Family tree → Manage trees</b>.
            </li>
            <li>
              Next to your tree choose <b>Export to GEDCOM</b>, and tick the option to include photos if offered.
            </li>
            <li>
              MyHeritage emails you a download link when the file is ready. Download the <code>.ged</code> (or{' '}
              <code>.zip</code>) file.
            </li>
            <li>Drop it below. You’ll see exactly what will change before anything is saved.</li>
          </ol>
          <p className="mt-3 text-xs text-muted">
            Re-importing later is safe: people are matched by MyHeritage’s IDs, so their pages and links stay the same.
          </p>
        </details>
        <ImportPanel hasTree={personCount > 0} />
      </section>

      <section className="space-y-4">
        <SectionTitle icon={<Download className="size-4" />} title="Export" />
        <div className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-card sm:flex-row sm:items-center">
          <p className="flex-1 text-sm text-ink-soft">
            Download the whole tree as a standard GEDCOM 5.5.1 file. It opens in MyHeritage, Ancestry, FamilySearch,
            Gramps and every other genealogy app.
          </p>
          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            <a href="/api/export" className={buttonClass('primary')}>
              <Download className="size-4" /> Download .ged
            </a>
            <a href="/api/export?living=private" className="text-xs text-muted hover:text-ink hover:underline">
              Without living people’s details
            </a>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle icon={<Users className="size-4" />} title="Members" />
        <MembersPanel
          meId={user.id}
          members={users.map(u => ({ ...u, personName: u.personId ? (nameOf.get(u.personId) ?? null) : null }))}
        />
      </section>

      {imports.length > 0 && (
        <section className="space-y-4">
          <SectionTitle icon={<History className="size-4" />} title="Import history" />
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card text-sm shadow-card">
            {imports.map(j => {
              const s = j.summary as { plan?: { totals?: { persons?: number } } }
              return (
                <li key={j.id} className="flex items-center gap-4 px-5 py-3">
                  <span
                    className={
                      j.status === 'applied' ? 'size-2 rounded-full bg-brand' : 'size-2 rounded-full bg-danger'
                    }
                  />
                  <span className="min-w-0 flex-1 truncate text-ink">{j.fileName}</span>
                  <span className="text-muted tabular">{s.plan?.totals?.persons?.toLocaleString() ?? '–'} people</span>
                  <span className="hidden text-muted sm:block">{j.user?.name || j.user?.email}</span>
                  <time className="text-muted tabular" dateTime={(j.appliedAt ?? j.createdAt).toISOString()}>
                    {(j.appliedAt ?? j.createdAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </time>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </main>
  )
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.08em] text-muted">
      {icon} {title}
    </h2>
  )
}
