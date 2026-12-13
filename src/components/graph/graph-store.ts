'use client'

// One shared copy of the tree graph for the whole client app. Loaded lazily on
// first use, revalidated with ETags, refreshed after edits.

import { useSyncExternalStore, useEffect } from 'react'
import { FamilyGraph } from '@/lib/graph'
import type { GraphPayload } from '@/lib/graph-types'

interface State {
  graph: FamilyGraph | null
  data: GraphPayload | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  error?: string
}

let state: State = { graph: null, data: null, status: 'idle' }
const listeners = new Set<() => void>()
let inflight: Promise<void> | null = null

function set(next: Partial<State>) {
  state = { ...state, ...next }
  listeners.forEach(l => l())
}

export function loadGraph(force = false): Promise<void> {
  if (inflight) return inflight
  if (state.status === 'ready' && !force) return Promise.resolve()
  if (!state.data) set({ status: 'loading' })
  inflight = fetch('/api/graph', { cache: force ? 'no-cache' : 'default' })
    .then(async res => {
      if (!res.ok) throw new Error(`Could not load the tree (${res.status})`)
      const data = (await res.json()) as GraphPayload
      if (data.version !== state.data?.version || !state.graph)
        set({ data, graph: new FamilyGraph(data), status: 'ready', error: undefined })
      else set({ status: 'ready' })
    })
    .catch(e => set({ status: state.data ? 'ready' : 'error', error: String(e.message || e) }))
    .finally(() => {
      inflight = null
    })
  return inflight
}

/** Call after any edit so the tree and search reflect it. */
export function refreshGraph() {
  return loadGraph(true)
}

export function useGraph(): State {
  const snap = useSyncExternalStore(
    cb => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
    () => state,
  )
  useEffect(() => {
    void loadGraph()
  }, [])
  return snap
}
