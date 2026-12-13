'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Minus,
  Plus,
  Maximize2,
  LocateFixed,
  Home,
  Upload,
  Users,
  ChevronUp,
  ChevronDown,
  Loader2,
  Network,
  GitFork,
  Fan,
  List,
} from 'lucide-react'
import { useGraph } from '@/components/graph/graph-store'
import { layoutTree, layoutPedigree, type Layout } from '@/lib/tree-layout'
import { layoutFan, type FanLayout } from '@/lib/fan-layout'
import { displayName } from '@/lib/graph'
import { usePanZoom } from './use-pan-zoom'
import { TreeCard } from './tree-card'
import { FanChart } from './fan-chart'
import { ListView } from './list-view'
import { PersonPanel } from './person-panel'
import { AddRelativeDialog } from '@/components/person/edit-dialogs'
import { ButtonLink } from '@/components/ui/button'
import type { Relation } from '@/lib/validation'
import { cn } from '@/lib/utils'

const OPTS_KEY = 'tree-options-v2'
// solid = birth / couple, dashed = adoptive·foster·step or not entered yet, dotted = divorced.
// Dash lengths as measured on MyHeritage's chart (their divorce line is 5 on, 2 off).
const DASH = { solid: undefined, dashed: '6 4', dotted: '5 2' } as const
export type TreeView = 'family' | 'pedigree' | 'fan' | 'list'
const VIEWS: { id: TreeView; label: string; icon: React.ReactNode }[] = [
  { id: 'family', label: 'Family', icon: <Network className="size-4" /> },
  { id: 'pedigree', label: 'Pedigree', icon: <GitFork className="size-4 rotate-90" /> },
  { id: 'fan', label: 'Fan', icon: <Fan className="size-4" /> },
  { id: 'list', label: 'List', icon: <List className="size-4" /> },
]
const DEFAULT_OPTS = {
  view: 'family' as TreeView,
  ancestors: 2,
  descendants: 2,
  siblings: true,
  pedigreeGens: 4,
  fanGens: 5,
}

type Scene =
  | { kind: 'cards'; layout: Layout; bounds: Layout['bounds']; shown: number }
  | { kind: 'fan'; fan: FanLayout; bounds: FanLayout['bounds']; shown: number }

export function TreeExplorer({
  initialFocus,
  initialView,
  canEdit,
  isAdmin,
  myPersonId,
}: {
  initialFocus?: string
  initialView?: TreeView
  canEdit: boolean
  isAdmin: boolean
  myPersonId: string | null
}) {
  const { graph, data, status, error } = useGraph()
  const [focusId, setFocusId] = useState<string | undefined>(initialFocus)
  const [panelId, setPanelId] = useState<string | undefined>(initialFocus)
  const [opts, setOpts] = useState(() => ({ ...DEFAULT_OPTS, view: initialView ?? DEFAULT_OPTS.view }))
  const [adding, setAdding] = useState<{ personId: string; relation?: Relation } | null>(null)
  const [editNonce, setEditNonce] = useState(0)
  // People with several sets of parents (birth, adoptive, step…): which set the chart shows.
  const [parentChoice, setParentChoice] = useState<Record<string, string>>({})
  const [showRelation, setShowRelation] = useState(false)
  const { viewport, viewportRef, world, dragged, centerOn, fit, zoomBy } = usePanZoom()
  const firstLayout = useRef(true)

  // Restore view options.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(OPTS_KEY) || 'null')
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from localStorage
      if (saved) setOpts(o => ({ ...DEFAULT_OPTS, ...saved, view: initialView ?? saved.view ?? o.view }))
    } catch {}
    // On phones the details sheet would cover the chart: start with it closed.
    if (window.innerWidth < 768) setPanelId(undefined)
  }, [initialView])
  useEffect(() => {
    localStorage.setItem(OPTS_KEY, JSON.stringify(opts))
  }, [opts])

  // Default focus once the graph arrives (or if the requested person doesn't exist).
  const effectiveFocus = focusId && graph?.get(focusId) ? focusId : data?.rootId

  const { view, ancestors, descendants, siblings, pedigreeGens, fanGens } = opts
  const scene = useMemo((): Scene | null => {
    if (!graph || !effectiveFocus || view === 'list') return null
    if (view === 'fan') {
      const fan = layoutFan(graph, effectiveFocus, fanGens, canEdit, parentChoice)
      return { kind: 'fan', fan, bounds: fan.bounds, shown: 1 + fan.slots.filter(s => s.id).length }
    }
    const layout =
      view === 'pedigree'
        ? layoutPedigree(graph, effectiveFocus, { generations: pedigreeGens, placeholders: canEdit, parentChoice })
        : layoutTree(graph, effectiveFocus, { ancestors, descendants, siblings, placeholders: canEdit, parentChoice })
    return {
      kind: 'cards',
      layout,
      bounds: layout.bounds,
      shown: new Set(layout.nodes.map(n => n.id).filter(Boolean)).size,
    }
  }, [graph, effectiveFocus, view, ancestors, descendants, siblings, pedigreeGens, fanGens, canEdit, parentChoice])

  // Keep the URL in sync without a navigation.
  useEffect(() => {
    if (!effectiveFocus) return
    const url = new URL(window.location.href)
    if (url.searchParams.get('focus') !== effectiveFocus || (url.searchParams.get('view') ?? 'family') !== view) {
      url.searchParams.set('focus', effectiveFocus)
      if (view === 'family') url.searchParams.delete('view')
      else url.searchParams.set('view', view)
      window.history.replaceState(window.history.state, '', url)
    }
  }, [effectiveFocus, view])

  // Centre on the focus whenever the chart changes (first time: no animation).
  useEffect(() => {
    if (!scene) {
      firstLayout.current = true
      return
    }
    const vp = viewport.current
    const h = vp?.getBoundingClientRect().height ?? 800
    const w = vp?.getBoundingClientRect().width ?? 1200
    const animate = !firstLayout.current
    firstLayout.current = false
    const b = scene.bounds
    if (scene.kind === 'fan') {
      fit(b, animate)
      return
    }
    if (scene.layout.orientation === 'h') {
      // Pedigree: focus on the left edge, as large as fits (but readable).
      const k = Math.min(1, Math.max(0.55, (h - 120) / (b.maxY - b.minY || 1), (w - 80) / (b.maxX - b.minX || 1)))
      centerOn(b.minX + (w / 2 - 40) / k, 0, k, animate)
      return
    }
    // Slightly above centre so descendants have more room.
    // Phones start a little zoomed out so a couple is visible side by side.
    const k = !animate && w < 640 ? 0.7 : undefined
    centerOn(0, Math.min(h * 0.12, 90), k, animate)
  }, [scene, centerOn, fit, viewport])

  const focusOn = useCallback((id: string) => {
    setFocusId(id)
    setPanelId(id)
  }, [])

  // The command palette asks us to focus someone.
  useEffect(() => {
    const onFocus = (e: Event) => focusOn((e as CustomEvent<string>).detail)
    window.addEventListener('tree-focus', onFocus)
    return () => window.removeEventListener('tree-focus', onFocus)
  }, [focusOn])

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '+' || e.key === '=') zoomBy(1.25)
      else if (e.key === '-') zoomBy(0.8)
      else if (e.key === '0' && scene) fit(scene.bounds)
      else if (e.key === 'Escape') setPanelId(undefined)
      else if (e.key === 'ArrowUp' && graph && effectiveFocus) {
        const { father, mother } = graph.parents(effectiveFocus)
        if (father || mother) focusOn((father || mother)!)
      } else if (e.key === 'ArrowDown' && graph && effectiveFocus) {
        const kid = graph.children(effectiveFocus)[0]
        if (kid) focusOn(kid)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoomBy, fit, scene, graph, effectiveFocus, focusOn])

  const onCanvasClick = (e: React.MouseEvent) => {
    if (dragged.current) return
    const t = e.target as HTMLElement
    // "+1": show this person's next set of parents (e.g. adoptive instead of biological).
    const other = t.closest<HTMLElement>('[data-parents]')?.dataset.parents
    if (other && graph) {
      const fams = graph.parentFamiliesOf(other)
      const current = graph.parentFamilyFor(other, parentChoice)
      const next = fams[(fams.indexOf(current!) + 1) % fams.length]
      setParentChoice(c => ({ ...c, [other]: next.id }))
      return
    }
    const expand = t.closest<HTMLElement>('[data-expand]')?.dataset.expand
    if (expand) {
      focusOn(expand)
      return
    }
    const edit = t.closest<HTMLElement>('[data-edit]')?.dataset.edit
    if (edit) {
      setPanelId(edit)
      setEditNonce(n => n + 1)
      return
    }
    const add = t.closest<HTMLElement>('[data-add]')?.dataset.add
    if (add) {
      setAdding({ personId: add })
      return
    }
    const ph = t.closest<HTMLElement>('[data-placeholder]')?.dataset.placeholder
    if (ph) {
      const [relation, childId] = ph.split(':')
      setAdding({ personId: childId, relation: relation as Relation })
      return
    }
    const id = t.closest<HTMLElement>('[data-person]')?.dataset.person
    if (id) {
      if (graph?.get(id)?.hidden) return
      setEditNonce(0)
      if (id === effectiveFocus) setPanelId(p => (p === id ? undefined : id))
      else focusOn(id)
    }
  }

  const relationTo = useCallback(
    (id: string) => {
      if (!showRelation || !myPersonId || !graph || id === myPersonId)
        return id === myPersonId && showRelation ? 'You' : undefined
      const r = graph.relationship(myPersonId, id)
      return r ? r.charAt(0).toUpperCase() + r.slice(1) : undefined
    },
    [showRelation, myPersonId, graph],
  )

  // ── Empty / loading states ──────────────────────────────────────────────
  if (status === 'error') {
    return (
      <Centered>
        <p className="text-danger">{error}</p>
      </Centered>
    )
  }
  if (!graph || status === 'loading' || status === 'idle') {
    return (
      <Centered>
        <Loader2 className="size-6 animate-spin text-brand" />
        <p className="mt-3 text-sm text-muted">Growing the tree…</p>
      </Centered>
    )
  }
  if (!graph.people.size) {
    return (
      <Centered>
        <div className="max-w-md text-center">
          <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Users className="size-7" />
          </span>
          <h1 className="font-display text-2xl">The tree is empty</h1>
          <p className="mt-2 text-muted">
            Import a GEDCOM file exported from MyHeritage (or any genealogy app) to bring everyone in at once.
          </p>
          {isAdmin && (
            <ButtonLink href="/admin" className="mt-6">
              <Upload className="size-4" /> Import a tree
            </ButtonLink>
          )}
        </div>
      </Centered>
    )
  }

  const focusPerson = effectiveFocus ? graph.get(effectiveFocus) : undefined
  const total = graph.people.size
  const setView = (v: TreeView) => setOpts(o => ({ ...o, view: v }))

  return (
    <div className="relative flex h-[calc(100dvh-3.5rem)] overflow-hidden">
      <div className="relative flex-1 overflow-hidden">
        {view === 'list' && (
          <div className="absolute inset-0 z-[5]">
            <ListView
              graph={graph}
              selectedId={panelId}
              onOpen={id => {
                setFocusId(id)
                setPanelId(id)
                setEditNonce(0)
              }}
            />
          </div>
        )}
        <div
          ref={viewportRef}
          onClick={onCanvasClick}
          className="relative h-full cursor-grab touch-none select-none overflow-hidden bg-paper [background-image:radial-gradient(var(--color-line)_1px,transparent_1px)] [background-size:22px_22px]"
        >
          <div ref={world} className="absolute left-0 top-0 origin-top-left will-change-transform">
            {scene?.kind === 'fan' && effectiveFocus && (
              <FanChart key={effectiveFocus} fan={scene.fan} graph={graph} focusId={effectiveFocus} canEdit={canEdit} />
            )}
            {scene?.kind === 'cards' && (
              <>
                <svg
                  className="pointer-events-none absolute overflow-visible"
                  style={{ left: 0, top: 0 }}
                  width="1"
                  height="1"
                >
                  {scene.layout.links.map(l => (
                    <path
                      key={l.key}
                      d={l.d}
                      fill="none"
                      stroke="#999"
                      strokeWidth={1}
                      strokeDasharray={DASH[l.style]}
                      strokeLinecap="butt"
                      strokeLinejoin="round"
                      className="animate-fade-in"
                    />
                  ))}
                </svg>
                {scene.layout.nodes.map(n => (
                  <TreeCard
                    key={n.key}
                    node={n}
                    person={n.id ? graph.get(n.id) : undefined}
                    selected={n.id === panelId && n.role !== 'focus'}
                    relation={n.id ? relationTo(n.id) : undefined}
                    canEdit={canEdit}
                    horizontal={scene.layout.orientation === 'h'}
                  />
                ))}
              </>
            )}
          </div>

          {/* Zoom controls */}
          <div
            className="absolute bottom-4 right-4 flex flex-col overflow-hidden rounded-xl border border-line bg-card/95 shadow-card backdrop-blur"
            onClick={e => e.stopPropagation()}
          >
            <ToolButton title="Zoom in (+)" onClick={() => zoomBy(1.25)}>
              <Plus className="size-4" />
            </ToolButton>
            <ToolButton title="Zoom out (−)" onClick={() => zoomBy(0.8)}>
              <Minus className="size-4" />
            </ToolButton>
            <ToolButton title="Fit everything (0)" onClick={() => scene && fit(scene.bounds)}>
              <Maximize2 className="size-4" />
            </ToolButton>
          </div>

          <div className="pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5 text-xs text-muted">
            {scene && (
              <span className="rounded-full border border-line bg-card/95 px-3 py-1.5 shadow-card tabular">
                <b className="font-semibold text-ink">{scene.shown.toLocaleString()}</b> of {total.toLocaleString()}{' '}
                people
              </span>
            )}
            <span className="hidden whitespace-nowrap xl:inline">
              Click a person to centre them · drag to move · scroll or pinch to zoom · ↑↓ parents/children
            </span>
          </div>
        </div>

        {/* Top toolbar */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-start justify-between gap-2 sm:inset-x-4 sm:top-4">
          <div
            className="pointer-events-auto flex min-w-0 items-center gap-1 rounded-xl border border-line bg-card/95 p-1 shadow-card backdrop-blur"
            onClick={e => e.stopPropagation()}
          >
            <span role="tablist" aria-label="Chart type" className="flex items-center gap-0.5">
              {VIEWS.map(v => (
                <button
                  key={v.id}
                  role="tab"
                  aria-selected={view === v.id}
                  title={`${v.label} view`}
                  onClick={() => setView(v.id)}
                  className={cn(
                    'flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition',
                    view === v.id ? 'bg-ink text-white' : 'text-ink-soft hover:bg-ink/5 hover:text-ink',
                  )}
                >
                  {v.icon}
                  <span className="hidden md:inline">{v.label}</span>
                </button>
              ))}
            </span>
            {view !== 'list' && (
              <>
                <span className="mx-1 h-5 w-px bg-line" />
                {data?.rootId && data.rootId !== effectiveFocus && (
                  <ToolButton title="Back to the start" onClick={() => focusOn(data.rootId!)}>
                    <Home className="size-4" />
                  </ToolButton>
                )}
                {myPersonId && myPersonId !== effectiveFocus && (
                  <ToolButton title="Go to me" onClick={() => focusOn(myPersonId)}>
                    <LocateFixed className="size-4" />
                  </ToolButton>
                )}
                <span className="max-w-[28vw] truncate px-2 text-sm font-semibold text-ink">
                  {displayName(focusPerson)}
                </span>
              </>
            )}
          </div>

          {view !== 'list' && (
            <div
              className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-xl border border-line bg-card/95 p-1 text-sm shadow-card backdrop-blur"
              onClick={e => e.stopPropagation()}
            >
              {view === 'family' && (
                <>
                  <Stepper
                    label="Generations up"
                    icon={<ChevronUp className="size-3.5" />}
                    value={ancestors}
                    min={0}
                    max={8}
                    onChange={v => setOpts(o => ({ ...o, ancestors: v }))}
                  />
                  <Stepper
                    label="Generations down"
                    icon={<ChevronDown className="size-3.5" />}
                    value={descendants}
                    min={0}
                    max={8}
                    onChange={v => setOpts(o => ({ ...o, descendants: v }))}
                  />
                  <Toggle on={siblings} onClick={() => setOpts(o => ({ ...o, siblings: !o.siblings }))}>
                    Siblings
                  </Toggle>
                </>
              )}
              {view === 'pedigree' && (
                <Stepper
                  label="Generations"
                  text="Generations"
                  value={pedigreeGens}
                  min={1}
                  max={8}
                  onChange={v => setOpts(o => ({ ...o, pedigreeGens: v }))}
                />
              )}
              {view === 'fan' && (
                <Stepper
                  label="Generations"
                  text="Generations"
                  value={fanGens}
                  min={2}
                  max={7}
                  onChange={v => setOpts(o => ({ ...o, fanGens: v }))}
                />
              )}
              {myPersonId && view !== 'fan' && (
                <Toggle on={showRelation} onClick={() => setShowRelation(s => !s)}>
                  Relation to me
                </Toggle>
              )}
            </div>
          )}
        </div>
      </div>

      {panelId && graph.get(panelId) && (
        <PersonPanel
          key={`${panelId}-${editNonce}`}
          id={panelId}
          canEdit={canEdit}
          myPersonId={myPersonId}
          startEditing={editNonce > 0}
          onClose={() => setPanelId(undefined)}
          onFocus={focusOn}
          onAdd={relation => setAdding({ personId: panelId, relation })}
        />
      )}

      {adding && (
        <AddRelativeDialog
          open
          personId={adding.personId}
          relation={adding.relation}
          onOpenChange={o => !o && setAdding(null)}
          onAdded={id => {
            if (adding.relation === 'father' || adding.relation === 'mother') return
            setPanelId(id)
          }}
        />
      )}
    </div>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-[calc(100dvh-3.5rem)] flex-col items-center justify-center p-6">{children}</div>
}

function ToolButton({ children, title, onClick }: { children: React.ReactNode; title: string; onClick: () => void }) {
  return (
    <button
      title={title}
      aria-label={title}
      onClick={onClick}
      className="flex size-9 items-center justify-center rounded-lg text-ink-soft transition hover:bg-ink/5 hover:text-ink"
    >
      {children}
    </button>
  )
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'h-8 rounded-lg px-3 text-[13px] font-medium transition',
        on ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-ink/5 hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}

function Stepper({
  label,
  icon,
  text,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  icon?: React.ReactNode
  text?: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
}) {
  return (
    <span className="flex items-center rounded-lg" title={label}>
      {text && <span className="pl-2 pr-1 text-[13px] text-muted">{text}</span>}
      <button
        aria-label={`Fewer ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-ink/5 disabled:opacity-30"
      >
        <Minus className="size-3.5" />
      </button>
      <span className="flex w-9 items-center justify-center gap-0.5 text-[13px] font-semibold text-ink tabular">
        {icon}
        {value}
      </span>
      <button
        aria-label={`More ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-ink/5 disabled:opacity-30"
      >
        <Plus className="size-3.5" />
      </button>
    </span>
  )
}
