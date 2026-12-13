'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { UploadCloud, FileText, CheckCircle2, AlertTriangle, ArrowRight, Loader2, RotateCcw } from 'lucide-react'
import { Button, ButtonLink } from '@/components/ui/button'
import { refreshGraph } from '@/components/graph/graph-store'
import type { ImportPlan } from '@/lib/tree-io'
import { cn, plural } from '@/lib/utils'

interface Preview {
  id: string
  fileName: string
  source?: string
  plan: ImportPlan
  warnings: string[]
  warningCount: number
}

type Stage =
  | { kind: 'idle' }
  | { kind: 'uploading'; fileName: string }
  | { kind: 'preview'; preview: Preview }
  | { kind: 'applying'; preview: Preview }
  | { kind: 'done'; plan: ImportPlan; durationMs: number }

export function ImportPanel({ hasTree }: { hasTree: boolean }) {
  const [stage, setStage] = useState<Stage>({ kind: 'idle' })
  const [error, setError] = useState<string>()
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const router = useRouter()

  async function upload(file: File) {
    setError(undefined)
    setStage({ kind: 'uploading', fileName: file.name })
    const fd = new FormData()
    fd.append('file', file)
    try {
      const res = await fetch('/api/import', { method: 'POST', body: fd })
      if (res.status === 413)
        throw new Error(
          'This file is too big for the server to accept (hosted sites usually allow about 4.5 MB). Zip the .ged file and upload the .zip instead — it shrinks to roughly a tenth.',
        )
      const body = await res.json().catch(() => ({ error: `Upload failed (${res.status})` }))
      if (!res.ok) throw new Error(body.error || 'Upload failed')
      setStage({ kind: 'preview', preview: body })
    } catch (e) {
      setError((e as Error).message)
      setStage({ kind: 'idle' })
    }
  }

  async function apply(preview: Preview) {
    setError(undefined)
    setStage({ kind: 'applying', preview })
    try {
      const res = await fetch(`/api/import/${preview.id}`, { method: 'POST' })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || 'Import failed')
      await refreshGraph()
      router.refresh()
      setStage({ kind: 'done', plan: body.plan, durationMs: body.durationMs })
    } catch (e) {
      setError((e as Error).message)
      setStage({ kind: 'preview', preview })
    }
  }

  async function discard(preview: Preview) {
    await fetch(`/api/import/${preview.id}`, { method: 'DELETE' }).catch(() => {})
    setStage({ kind: 'idle' })
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
        </div>
      )}

      {(stage.kind === 'idle' || stage.kind === 'uploading') && (
        <div
          onDragOver={e => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => {
            e.preventDefault()
            setDragging(false)
            const f = e.dataTransfer.files[0]
            if (f) void upload(f)
          }}
          onClick={() => stage.kind === 'idle' && input.current?.click()}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition',
            dragging
              ? 'border-brand bg-brand-soft'
              : 'border-line-strong bg-card hover:border-brand/60 hover:bg-brand-soft/40',
          )}
        >
          <input
            ref={input}
            type="file"
            accept=".ged,.gedcom,.zip,text/plain"
            hidden
            onChange={e => {
              const f = e.target.files?.[0]
              if (f) void upload(f)
              e.target.value = ''
            }}
          />
          {stage.kind === 'uploading' ? (
            <>
              <Loader2 className="size-9 animate-spin text-brand" />
              <p className="mt-4 font-medium text-ink">Reading {stage.fileName}…</p>
              <p className="mt-1 text-sm text-muted">Large trees take a few seconds.</p>
            </>
          ) : (
            <>
              <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <UploadCloud className="size-7" />
              </span>
              <p className="mt-4 font-medium text-ink">Drop your GEDCOM file here, or click to choose</p>
              <p className="mt-1 text-sm text-muted">
                .ged or .zip, exported from MyHeritage, Ancestry, FamilySearch, Gramps…
              </p>
              <p className="mt-4 text-xs text-muted">You’ll see a preview before anything changes.</p>
            </>
          )}
        </div>
      )}

      {(stage.kind === 'preview' || stage.kind === 'applying') && (
        <PreviewCard
          preview={stage.preview}
          hasTree={hasTree}
          applying={stage.kind === 'applying'}
          onApply={() => apply(stage.preview)}
          onCancel={() => discard(stage.preview)}
        />
      )}

      {stage.kind === 'done' && (
        <div className="rounded-2xl border border-brand/20 bg-brand-soft p-6">
          <div className="flex items-start gap-4">
            <CheckCircle2 className="size-7 shrink-0 text-brand" />
            <div className="flex-1">
              <h3 className="font-display text-xl text-ink">Import complete</h3>
              <p className="mt-1 text-sm text-ink-soft">
                {plural(stage.plan.totals.persons, 'person', 'people')} and{' '}
                {plural(stage.plan.totals.families, 'family', 'families')} are in the tree (took{' '}
                {(stage.durationMs / 1000).toFixed(1)}s).
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <ButtonLink href="/tree">
                  Explore the tree <ArrowRight className="size-4" />
                </ButtonLink>
                <Button variant="secondary" onClick={() => setStage({ kind: 'idle' })}>
                  <RotateCcw className="size-4" /> Import another file
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PreviewCard({
  preview,
  hasTree,
  applying,
  onApply,
  onCancel,
}: {
  preview: Preview
  hasTree: boolean
  applying: boolean
  onApply: () => void
  onCancel: () => void
}) {
  const { plan } = preview
  const [showWarnings, setShowWarnings] = useState(false)
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-card animate-pop-in">
      <div className="flex items-center gap-3 border-b border-line px-6 py-4">
        <FileText className="size-5 text-brand" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{preview.fileName}</p>
          <p className="text-xs text-muted">
            {preview.source
              ? `Exported from ${preview.source === 'MYHERITAGE' ? 'MyHeritage' : preview.source}`
              : 'GEDCOM file'}
            {plan.dateRange.from && ` · births ${plan.dateRange.from}–${plan.dateRange.to}`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
        {[
          ['People', plan.totals.persons],
          ['Families', plan.totals.families],
          ['Events', plan.totals.events],
          ['Photos & media', plan.totals.media],
        ].map(([label, n]) => (
          <div key={label} className="bg-card px-6 py-4">
            <p className="font-display text-2xl text-ink tabular">{Number(n).toLocaleString()}</p>
            <p className="text-xs text-muted">{label}</p>
          </div>
        ))}
      </div>

      <div className="space-y-4 px-6 py-5 text-sm">
        {hasTree ? (
          <div className="space-y-1.5">
            <p className="font-medium text-ink">What will happen</p>
            <ul className="space-y-1 text-ink-soft">
              <li>
                <b className="text-brand tabular">{plan.updated.toLocaleString()}</b> people already here will be
                updated (their links keep working)
              </li>
              <li>
                <b className="text-brand tabular">{plan.created.toLocaleString()}</b> new people will be added
              </li>
              {plan.removed > 0 && (
                <li className="text-danger">
                  <b className="tabular">{plan.removed.toLocaleString()}</b> people not in this file will be removed
                  {plan.removedSample.length > 0 && (
                    <span className="text-muted"> (e.g. {plan.removedSample.slice(0, 5).join(', ')})</span>
                  )}
                </li>
              )}
            </ul>
            <p className="text-xs text-muted">
              The file becomes the source of truth: edits made here since the last import are replaced.
            </p>
          </div>
        ) : (
          <p className="text-ink-soft">
            This will create your tree with {plural(plan.totals.persons, 'person', 'people')},{' '}
            {plural(plan.livingCount, 'of them', 'of them')} living.
          </p>
        )}

        {plan.surnames.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {plan.surnames.map(s => (
              <span key={s.name} className="rounded-full bg-paper px-2.5 py-1 text-xs text-ink-soft">
                {s.name} <span className="text-muted tabular">{s.count}</span>
              </span>
            ))}
          </div>
        )}

        {preview.warningCount > 0 && (
          <div className="rounded-xl bg-gold-soft px-4 py-3 text-xs text-ink-soft">
            <button onClick={() => setShowWarnings(s => !s)} className="flex items-center gap-2 font-medium text-gold">
              <AlertTriangle className="size-3.5" /> {plural(preview.warningCount, 'small issue')} found. These are
              skipped, the rest imports fine.
            </button>
            {showWarnings && (
              <ul className="mt-2 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 scrollbar-thin">
                {preview.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line bg-paper/60 px-6 py-4">
        <Button variant="ghost" onClick={onCancel} disabled={applying}>
          Cancel
        </Button>
        <Button onClick={onApply} loading={applying}>
          {applying ? 'Importing…' : `Import ${plural(plan.totals.persons, 'person', 'people')}`}
        </Button>
      </div>
    </div>
  )
}
