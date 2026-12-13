'use client'

// Pan / zoom for the tree canvas, applied straight to the DOM for 60fps.
// - drag (mouse, pen, one finger) pans; pinch zooms
// - trackpad two-finger scroll pans, pinch (ctrl+wheel) zooms
// - a mouse wheel zooms around the cursor

import { useCallback, useEffect, useRef, useState } from 'react'

export interface Camera {
  x: number
  y: number
  k: number
}

const MIN_K = 0.15
const MAX_K = 2

export function usePanZoom() {
  const viewport = useRef<HTMLDivElement>(null)
  // The canvas element itself, as state: it appears only once the tree has loaded, and the
  // listeners below must be attached then (a plain ref would never re-run the effect).
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null)
  const viewportRef = useCallback((el: HTMLDivElement | null) => {
    viewport.current = el
    setViewportEl(el)
  }, [])
  const world = useRef<HTMLDivElement>(null)
  const cam = useRef<Camera>({ x: 0, y: 0, k: 1 })
  const dragged = useRef(false)

  const apply = useCallback(
    (animate = false) => {
      const el = world.current
      if (!el) return
      el.style.transition = animate ? 'transform 450ms cubic-bezier(.2,.8,.2,1)' : 'none'
      const { x, y, k } = cam.current
      el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${k})`
      el.style.setProperty('--zoom', String(k))
    },
    [world],
  )

  const zoomAt = useCallback(
    (factor: number, px: number, py: number, animate = false) => {
      const c = cam.current
      const k = Math.min(MAX_K, Math.max(MIN_K, c.k * factor))
      const f = k / c.k
      cam.current = { k, x: px - (px - c.x) * f, y: py - (py - c.y) * f }
      apply(animate)
    },
    [apply],
  )

  /** Centre a world point in the viewport (optionally at a new zoom). */
  const centerOn = useCallback(
    (wx: number, wy: number, k = cam.current.k, animate = true) => {
      const vp = viewport.current
      if (!vp) return
      const { width, height } = vp.getBoundingClientRect()
      cam.current = { k, x: width / 2 - wx * k, y: height / 2 - wy * k }
      apply(animate)
    },
    [apply, viewport],
  )

  const fit = useCallback(
    (b: { minX: number; maxX: number; minY: number; maxY: number }, animate = true) => {
      const vp = viewport.current
      if (!vp) return
      const { width, height } = vp.getBoundingClientRect()
      const pad = 80
      // Never shrink so far that names become unreadable.
      const k = Math.min(
        1.1,
        Math.max(0.3, Math.min((width - pad) / (b.maxX - b.minX || 1), (height - pad) / (b.maxY - b.minY || 1))),
      )
      centerOn((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, k, animate)
    },
    [centerOn, viewport],
  )

  const zoomBy = useCallback(
    (factor: number) => {
      const vp = viewport.current
      if (!vp) return
      const { width, height } = vp.getBoundingClientRect()
      zoomAt(factor, width / 2, height / 2, true)
    },
    [viewport, zoomAt],
  )

  useEffect(() => {
    const vp = viewportEl
    if (!vp) return
    const pointers = new Map<number, { x: number; y: number }>()
    let start: { x: number; y: number; cx: number; cy: number } | null = null
    let pinch: { dist: number; k: number; cx: number; cy: number; mx: number; my: number } | null = null

    const local = (e: { clientX: number; clientY: number }) => {
      const r = vp.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      pointers.set(e.pointerId, local(e))
      dragged.current = false
      if (pointers.size === 1) {
        const p = local(e)
        start = { x: p.x, y: p.y, cx: cam.current.x, cy: cam.current.y }
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        pinch = {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          k: cam.current.k,
          cx: cam.current.x,
          cy: cam.current.y,
          mx: (a.x + b.x) / 2,
          my: (a.y + b.y) / 2,
        }
        start = null
      }
    }
    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      const p = local(e)
      pointers.set(e.pointerId, p)
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        const k = Math.min(MAX_K, Math.max(MIN_K, pinch.k * (dist / pinch.dist)))
        const mx = (a.x + b.x) / 2,
          my = (a.y + b.y) / 2
        const f = k / pinch.k
        cam.current = { k, x: mx - (pinch.mx - pinch.cx) * f, y: my - (pinch.my - pinch.cy) * f }
        dragged.current = true
        apply()
      } else if (start) {
        const dx = p.x - start.x,
          dy = p.y - start.y
        if (!dragged.current && Math.hypot(dx, dy) < 5) return
        if (!dragged.current) vp.setPointerCapture(e.pointerId)
        dragged.current = true
        vp.style.cursor = 'grabbing'
        cam.current = { ...cam.current, x: start.cx + dx, y: start.cy + dy }
        apply()
      }
    }
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      if (pointers.size < 2) pinch = null
      if (pointers.size === 0) {
        start = null
        vp.style.cursor = ''
      } else if (pointers.size === 1) {
        const [p] = [...pointers.values()]
        start = { x: p.x, y: p.y, cx: cam.current.x, cy: cam.current.y }
      }
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = local(e)
      // Pinch-zoom on trackpads arrives as ctrl+wheel; a classic mouse wheel has
      // large, line-based, vertical-only deltas.
      const mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY))
      if (e.ctrlKey || e.metaKey || mouseWheel) {
        const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
        zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0018)), p.x, p.y)
      } else {
        cam.current = { ...cam.current, x: cam.current.x - e.deltaX, y: cam.current.y - e.deltaY }
        apply()
      }
    }

    vp.addEventListener('pointerdown', onDown)
    vp.addEventListener('pointermove', onMove)
    vp.addEventListener('pointerup', onUp)
    vp.addEventListener('pointercancel', onUp)
    vp.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      vp.removeEventListener('pointerdown', onDown)
      vp.removeEventListener('pointermove', onMove)
      vp.removeEventListener('pointerup', onUp)
      vp.removeEventListener('pointercancel', onUp)
      vp.removeEventListener('wheel', onWheel)
    }
  }, [apply, viewportEl, zoomAt])

  return { viewport, viewportRef, world, cam, dragged, centerOn, fit, zoomBy, apply }
}
