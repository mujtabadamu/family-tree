'use client'

import { useDeferredValue, useMemo, useState } from 'react'
import { Search, ArrowDownUp } from 'lucide-react'
import { Silhouette } from '@/components/ui/avatar'
import { displayName, normalize, type FamilyGraph } from '@/lib/graph'
import type { GPerson } from '@/lib/graph-types'
import { cn } from '@/lib/utils'

const ROW_H = 56
type SortKey = 'name' | 'born' | 'died'

const yearOf = (s?: string) => {
  const m = s && /\d{3,4}/.exec(s)
  return m ? +m[0] : undefined
}

/** Every person in the tree as a sortable, filterable table (virtualised for big trees). */
export function ListView({
  graph,
  selectedId,
  onOpen,
}: {
  graph: FamilyGraph
  selectedId?: string
  onOpen: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('name')
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(800)
  const q = useDeferredValue(query)

  const all = useMemo(() => [...graph.people.values()], [graph])
  const index = useMemo(
    () => new Map(all.map(p => [p.id, normalize(`${p.given} ${p.surname} ${p.nick ?? ''} ${p.birthPlace ?? ''}`)])),
    [all],
  )
  const rows = useMemo(() => {
    const terms = normalize(q).split(' ').filter(Boolean)
    const list = terms.length ? all.filter(p => terms.every(t => index.get(p.id)!.includes(t))) : all.slice()
    const byName = (a: GPerson, b: GPerson) =>
      (a.surname || '￿').localeCompare(b.surname || '￿') || (a.given || '').localeCompare(b.given || '')
    const byYear = (k: 'born' | 'died') => (a: GPerson, b: GPerson) =>
      (yearOf(a[k]) ?? 99999) - (yearOf(b[k]) ?? 99999) || byName(a, b)
    list.sort(sort === 'name' ? byName : byYear(sort))
    return list
  }, [all, index, q, sort])

  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - 8)
  const last = Math.min(rows.length, Math.ceil((scrollTop + height) / ROW_H) + 8)

  return (
    <div className="flex h-full flex-col bg-paper pt-[4.25rem]">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col overflow-hidden px-3 pb-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <label className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filter by name or place…"
              className="h-10 w-full rounded-xl border border-line bg-card pl-9 pr-3 text-sm shadow-card outline-none focus:border-brand"
            />
          </label>
          <span className="flex items-center gap-1 rounded-xl border border-line bg-card p-1 text-[13px] shadow-card">
            <ArrowDownUp className="mx-1.5 size-3.5 text-muted" />
            {(['name', 'born', 'died'] as const).map(k => (
              <button
                key={k}
                onClick={() => setSort(k)}
                aria-pressed={sort === k}
                className={cn(
                  'h-8 rounded-lg px-3 font-medium capitalize transition',
                  sort === k ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-ink/5',
                )}
              >
                {k === 'name' ? 'Surname' : k}
              </button>
            ))}
          </span>
          <span className="ml-auto text-[13px] text-muted tabular">
            <b className="font-semibold text-ink">{rows.length.toLocaleString()}</b> of {all.length.toLocaleString()}{' '}
            people
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-card">
          <div className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)] gap-3 border-b border-line bg-paper/60 px-4 py-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted max-sm:grid-cols-[minmax(0,1fr)_5rem]">
            <span>Name</span>
            <span>Born</span>
            <span className="max-sm:hidden">Birth place</span>
            <span className="max-sm:hidden">Died</span>
          </div>
          <div
            className="scrollbar-thin relative flex-1 overflow-y-auto"
            onScroll={e => setScrollTop(e.currentTarget.scrollTop)}
            ref={el => {
              if (!el) return
              const ro = new ResizeObserver(() => setHeight(el.clientHeight))
              ro.observe(el)
              return () => ro.disconnect()
            }}
          >
            {rows.length === 0 && <p className="p-10 text-center text-sm text-muted">No one matches “{query}”.</p>}
            <div style={{ height: rows.length * ROW_H }} className="relative">
              {rows.slice(first, last).map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => onOpen(p.id)}
                  style={{ top: (first + i) * ROW_H, height: ROW_H }}
                  className={cn(
                    'absolute inset-x-0 grid grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)] items-center gap-3 border-b border-line/70 px-4 text-left text-sm transition hover:bg-brand-soft/50 max-sm:grid-cols-[minmax(0,1fr)_5rem]',
                    p.id === selectedId && 'bg-gold-soft/60',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        'rounded-md border-2',
                        p.sex === 'M' ? 'border-male' : p.sex === 'F' ? 'border-female' : 'border-line-strong',
                      )}
                    >
                      <Silhouette sex={p.sex} className="size-8 rounded-[4px]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{displayName(p)}</span>
                      {!p.born && !p.died && !p.living && !p.hidden && (
                        <span className="block text-xs text-muted">Deceased</span>
                      )}
                      {p.living && <span className="block text-xs text-muted">Living</span>}
                    </span>
                  </span>
                  <span className="truncate text-ink-soft tabular">{p.born ?? '—'}</span>
                  <span className="truncate text-ink-soft max-sm:hidden">{p.birthPlace ?? ''}</span>
                  <span className="truncate text-ink-soft tabular max-sm:hidden">{p.died ?? ''}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
