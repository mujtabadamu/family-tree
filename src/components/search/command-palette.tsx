'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import * as D from '@radix-ui/react-dialog'
import { Search, CornerDownLeft, GitBranch, User } from 'lucide-react'
import { useGraph } from '@/components/graph/graph-store'
import { Avatar } from '@/components/ui/avatar'
import { displayName, lifespan } from '@/lib/graph'
import { cn } from '@/lib/utils'

const OPEN_EVENT = 'open-command-palette'

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault()
        setOpen(o => !o)
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_EVENT, onOpen)
    }
  }, [])

  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-ink/25 backdrop-blur-[2px] animate-fade-in" />
        <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-card shadow-lift animate-pop-in">
          <D.Title className="sr-only">Search people</D.Title>
          <D.Description className="sr-only">Type a name to find someone in the family tree</D.Description>
          {open && <PaletteBody onDone={() => setOpen(false)} />}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

function PaletteBody({ onDone }: { onDone: () => void }) {
  const { graph, status } = useGraph()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const router = useRouter()
  const pathname = usePathname()
  const listRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => (graph && q.trim() ? graph.search(q, 30) : []), [graph, q])

  const go = useCallback(
    (id: string, toProfile: boolean) => {
      onDone()
      if (toProfile) router.push(`/people/${id}`)
      else if (pathname === '/tree') window.dispatchEvent(new CustomEvent('tree-focus', { detail: id }))
      else router.push(`/tree?focus=${id}`)
    },
    [onDone, router, pathname],
  )

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <div
      onKeyDown={e => {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setActive(a => Math.min(a + 1, results.length - 1))
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setActive(a => Math.max(a - 1, 0))
        }
        if (e.key === 'Enter' && results[active]) {
          e.preventDefault()
          go(results[active].id, e.metaKey || e.ctrlKey)
        }
      }}
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-5 text-muted" />
        <input
          autoFocus
          value={q}
          onChange={e => {
            setQ(e.target.value)
            setActive(0)
          }}
          placeholder="Search by name or nickname…"
          className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted/70"
        />
        <kbd className="hidden rounded border border-line px-1.5 py-0.5 text-[11px] text-muted sm:block">esc</kbd>
      </div>

      <div ref={listRef} className="max-h-[52vh] overflow-y-auto scrollbar-thin p-2">
        {status === 'loading' && <p className="px-3 py-8 text-center text-sm text-muted">Loading the family…</p>}
        {status === 'ready' && !q.trim() && (
          <p className="px-3 py-8 text-center text-sm text-muted">
            Search {graph?.people.size.toLocaleString()} people. Accents and spelling of apostrophes don’t matter.
          </p>
        )}
        {status === 'ready' && q.trim() && !results.length && (
          <p className="px-3 py-8 text-center text-sm text-muted">No one matches “{q}”.</p>
        )}
        {results.map((p, i) => {
          const parents = graph!.parents(p.id)
          const parentNames = [parents.father, parents.mother]
            .map(id => id && graph!.get(id)?.given)
            .filter(Boolean)
            .join(' & ')
          return (
            <button
              key={p.id}
              data-index={i}
              onMouseMove={() => setActive(i)}
              onClick={e => go(p.id, e.metaKey || e.ctrlKey)}
              className={cn(
                'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left',
                i === active && 'bg-brand-soft',
              )}
            >
              <Avatar given={p.given} surname={p.surname} sex={p.sex} photo={p.photo} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">
                  {displayName(p)}
                  {p.nick && <span className="font-normal text-muted"> “{p.nick}”</span>}
                </span>
                <span className="block truncate text-xs text-muted">
                  {[lifespan(p), parentNames && `child of ${parentNames}`].filter(Boolean).join(' · ') || ' '}
                </span>
              </span>
              {i === active && (
                <span className="hidden items-center gap-1 text-[11px] text-brand sm:flex">
                  <GitBranch className="size-3.5" /> Open in tree <CornerDownLeft className="size-3" />
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className="flex items-center justify-between border-t border-line bg-paper/60 px-4 py-2 text-[11px] text-muted">
        <span>↑↓ to move · ↵ open in tree</span>
        <span className="flex items-center gap-1">
          <User className="size-3" /> ⌘↵ open profile
        </span>
      </div>
    </div>
  )
}
