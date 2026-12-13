/* eslint-disable @next/next/no-img-element -- media is hosted elsewhere (e.g. MyHeritage) */
import { toPartnerships, partnerTitle, isCoupleStatus, STATUS_LABEL } from '@/lib/relationship'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { MapPin, Heart, BookOpen, Image as ImageIcon, ExternalLink, Lock } from 'lucide-react'
import { getCurrentUser, hasRole } from '@/lib/auth'
import { getPersonDetail, type PersonRef, type TimelineItem } from '@/lib/person-server'
import { Avatar } from '@/components/ui/avatar'
import { ProfileActions, RelationToMe } from '@/components/person/profile-actions'
import { cn } from '@/lib/utils'

export async function generateMetadata(props: PageProps<'/people/[id]'>): Promise<Metadata> {
  const { id } = await props.params
  const p = await getPersonDetail(id, await getCurrentUser())
  return { title: p ? `${p.givenName} ${p.surname}`.trim() : 'Not found' }
}

export default async function PersonPage(props: PageProps<'/people/[id]'>) {
  const { id } = await props.params
  const viewer = await getCurrentUser()
  const p = await getPersonDetail(id, viewer)
  if (!p) notFound()

  const full = p.visibility === 'full'
  const canEdit = hasRole(viewer, 'EDITOR')
  const name = `${p.givenName} ${p.surname}`.trim() || 'Unknown'
  const years = p.isLiving
    ? p.birthDate
      ? `Born ${p.birthDate}`
      : 'Living'
    : [p.birthDate || '?', p.deathDate || '?'].join(' – ')

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      {/* Header */}
      <header className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <Avatar
          given={p.givenName}
          surname={p.surname}
          sex={p.sex}
          photo={p.photoUrl}
          size="xl"
          className="ring-4 ring-card shadow-lift"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            {p.prefix && <p className="text-sm font-medium uppercase tracking-[0.1em] text-gold">{p.prefix}</p>}
            <h1 className="font-display text-4xl leading-tight text-ink sm:text-5xl">
              {name}
              {p.suffix && <span className="text-ink-soft"> {p.suffix}</span>}
            </h1>
            <p className="mt-1 text-lg text-ink-soft tabular">{full ? years : p.isLiving ? 'Living' : ''}</p>
            <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted">
              {p.nickname && <span>Known as “{p.nickname}”</span>}
              {p.marriedName && <span>Married name {p.marriedName}</span>}
              {p.isPrivate && full && (
                <span className="flex items-center gap-1">
                  <Lock className="size-3" /> Private
                </span>
              )}
            </p>
          </div>
          {viewer?.personId && <RelationToMe myPersonId={viewer.personId} personId={p.id} />}
          <ProfileActions
            personId={p.id}
            canEdit={canEdit}
            signedIn={!!viewer}
            isMe={viewer?.personId === p.id}
            defaults={{
              givenName: p.givenName,
              surname: p.surname,
              nickname: p.nickname,
              prefix: p.prefix,
              suffix: p.suffix,
              marriedName: p.marriedName,
              sex: p.sex,
              isLiving: p.isLiving,
              isPrivate: p.isPrivate,
              birthDate: p.raw.birthDate,
              birthPlace: p.birthPlace,
              deathDate: p.raw.deathDate,
              deathPlace: p.deathPlace,
              photoUrl: p.photoUrl,
              notes: p.notes,
            }}
            partnerships={toPartnerships(p.families)}
          />
        </div>
      </header>

      {!full && (
        <p className="mt-8 rounded-xl border border-line bg-card px-5 py-4 text-sm text-ink-soft">
          <Lock className="mr-2 inline size-4 text-muted" />
          Details of living relatives are only shown to family members.{' '}
          <Link href={`/signin?callbackUrl=/people/${p.id}`} className="font-medium text-brand hover:underline">
            Sign in
          </Link>{' '}
          to see more.
        </p>
      )}

      <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-12">
          {full && p.timeline.length > 0 && (
            <Section title="Life events">
              <ol className="relative space-y-6 border-l-2 border-line pl-7">
                {p.timeline.map(t => (
                  <TimelineEntry key={t.key} item={t} />
                ))}
              </ol>
            </Section>
          )}

          {p.notes && (
            <Section title="Notes & biography" icon={<BookOpen className="size-4" />}>
              <div className="whitespace-pre-line rounded-2xl border border-line bg-card p-6 leading-relaxed text-ink-soft shadow-card">
                {p.notes}
              </div>
            </Section>
          )}

          {p.media.length > 0 && (
            <Section title={`Photos & documents (${p.media.length})`} icon={<ImageIcon className="size-4" />}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {p.media.map(m => (
                  <a
                    key={m.id}
                    href={m.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group relative aspect-square overflow-hidden rounded-xl border border-line bg-card shadow-card"
                  >
                    {m.isImage ? (
                      <img
                        src={m.url}
                        alt={m.title ?? ''}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="size-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <span className="flex size-full flex-col items-center justify-center gap-2 p-3 text-center text-xs text-muted">
                        <ExternalLink className="size-5" /> {m.title || 'Open document'}
                      </span>
                    )}
                    {m.title && m.isImage && (
                      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-ink/70 to-transparent px-3 pb-2 pt-6 text-xs text-white">
                        {m.title}
                      </span>
                    )}
                  </a>
                ))}
              </div>
            </Section>
          )}

          {full && !p.timeline.length && !p.notes && !p.media.length && (
            <p className="rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center text-sm text-muted">
              No life events recorded yet.{canEdit && ' Use Edit to add dates, places and notes.'}
            </p>
          )}
        </div>

        <aside className="space-y-10">
          {p.parentFamilies.map(f => (
            <Section key={f.id} title={f.pedigree && f.pedigree !== 'birth' ? `Parents (${f.pedigree})` : 'Parents'}>
              <PeopleList people={f.parents} />
              {f.siblings.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-xs font-medium text-muted">Siblings</h3>
                  <PeopleList people={f.siblings} compact />
                </div>
              )}
            </Section>
          ))}

          {p.families.map((f, i) => (
            <Section
              key={f.id}
              title={p.families.length > 1 ? `Family ${i + 1}` : 'Spouse & children'}
              icon={<Heart className="size-4" />}
            >
              {f.partner ? (
                <PeopleList people={[f.partner]} />
              ) : (
                <p className="text-sm text-muted">Other parent unknown</p>
              )}
              {(f.status || f.marriage || f.marriagePlace || f.divorce) && (
                <p className="mt-2 text-xs text-muted">
                  {[
                    f.partner && f.status ? partnerTitle(f.status, f.partner.sex) : '',
                    f.status && !['married', 'divorced'].includes(f.status) && isCoupleStatus(f.status)
                      ? STATUS_LABEL[f.status]
                      : '',
                    f.marriage || f.marriagePlace
                      ? `Married ${[f.marriage, f.marriagePlace].filter(Boolean).join(', ')}`
                      : '',
                    f.divorce
                      ? `${f.status === 'annulled' ? 'Annulled' : f.status === 'separated' ? 'Separated' : 'Divorced'} ${f.divorce}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              {f.children.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-xs font-medium text-muted">Children ({f.children.length})</h3>
                  <PeopleList people={f.children} compact />
                </div>
              )}
            </Section>
          ))}

          {!p.parentFamilies.length && !p.families.length && (
            <Section title="Family">
              <p className="text-sm text-muted">No relatives recorded yet.</p>
            </Section>
          )}
        </aside>
      </div>
    </main>
  )
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  )
}

function PeopleList({ people, compact }: { people: PersonRef[]; compact?: boolean }) {
  return (
    <ul className="space-y-1.5">
      {people.map(r => (
        <li key={r.id}>
          <Link
            href={`/people/${r.id}`}
            className={cn(
              'flex items-center gap-3 rounded-xl border border-line bg-card px-3 shadow-card transition hover:border-line-strong hover:shadow-lift',
              compact ? 'py-1.5' : 'py-2.5',
            )}
          >
            <Avatar given={r.given} surname={r.surname} sex={r.sex} photo={r.photo} size={compact ? 'sm' : 'md'} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{`${r.given} ${r.surname}`.trim()}</span>
              {r.years && <span className="block text-xs text-muted tabular">{r.years}</span>}
            </span>
            {r.pedigree && r.pedigree !== 'birth' && (
              <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted">
                {r.pedigree}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
}

const DOT: Record<string, string> = { BIRT: 'bg-brand', DEAT: 'bg-ink-soft', MARR: 'bg-gold' }

function TimelineEntry({ item: t }: { item: TimelineItem }) {
  return (
    <li className="relative">
      <span
        className={cn(
          'absolute -left-[35px] top-1.5 size-3 rounded-full ring-4 ring-paper',
          DOT[t.tag] ?? 'bg-line-strong',
        )}
      />
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="font-medium text-ink">{t.label}</h3>
        {t.date && <span className="text-sm text-ink-soft tabular">{t.date}</span>}
      </div>
      {t.value && <p className="mt-0.5 text-ink-soft">{t.value}</p>}
      {t.related && (
        <p className="mt-0.5 text-sm text-ink-soft">
          to{' '}
          <Link href={`/people/${t.related.id}`} className="font-medium text-brand hover:underline">
            {`${t.related.given} ${t.related.surname}`.trim()}
          </Link>
        </p>
      )}
      {t.place && (
        <p className="mt-0.5 flex items-center gap-1 text-sm text-muted">
          <MapPin className="size-3.5" />
          {t.place}
        </p>
      )}
      {t.notes && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{t.notes}</p>}
      {t.sources.length > 0 && (
        <details className="group mt-2" open={t.sources.length <= 2}>
          <summary className="cursor-pointer list-none text-xs font-medium text-muted hover:text-ink group-open:hidden">
            {t.sources.length} sources ▸
          </summary>
          <ul className="space-y-1">
            {t.sources.map((s, i) => (
              <li key={i} className="text-xs text-muted">
                <span className="mr-1">Source:</span>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                    {s.title}
                  </a>
                ) : (
                  s.title
                )}
                {s.page && <span>, {s.page}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  )
}
