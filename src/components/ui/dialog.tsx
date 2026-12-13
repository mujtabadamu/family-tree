'use client'

import * as D from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  wide,
  aside,
  footer,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: React.ReactNode
  children: React.ReactNode
  className?: string
  wide?: boolean
  /** A side column on the left (e.g. the person's photo), MyHeritage-style. Makes the dialog compact. */
  aside?: React.ReactNode
  /** Pinned under the content, always visible. */
  footer?: React.ReactNode
}) {
  if (aside) {
    return (
      <D.Root open={open} onOpenChange={onOpenChange}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-ink/30 backdrop-blur-[2px] animate-fade-in" />
          <D.Content
            className={cn(
              'fixed left-1/2 top-1/2 z-50 flex max-h-[96dvh] w-[calc(100vw-1.5rem)] max-w-[820px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-line bg-card shadow-lift animate-pop-in',
              className,
            )}
          >
            <aside className="hidden w-44 shrink-0 flex-col items-center gap-2 border-r border-line bg-paper px-4 pt-8 text-center sm:flex">
              {aside}
            </aside>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-start justify-between gap-4 px-5 pb-1 pt-4">
                <D.Title className="text-lg font-semibold text-ink">{title}</D.Title>
                <D.Description className="sr-only">{description ?? title}</D.Description>
                <D.Close
                  className="-mr-2 -mt-1 rounded-lg p-2 text-muted hover:bg-ink/5 hover:text-ink"
                  aria-label="Close"
                >
                  <X className="size-4" />
                </D.Close>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3 pt-2 scrollbar-thin">{children}</div>
              {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>
    )
  }
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-ink/30 backdrop-blur-[2px] animate-fade-in" />
        <D.Content
          className={cn(
            'fixed left-1/2 top-[8vh] z-50 w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl border border-line bg-card shadow-lift animate-pop-in',
            'max-h-[84vh] overflow-y-auto scrollbar-thin',
            wide ? 'max-w-2xl' : 'max-w-lg',
            className,
          )}
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-card/95 px-6 py-4 backdrop-blur">
            <div>
              <D.Title className="font-display text-xl text-ink">{title}</D.Title>
              {description ? (
                <D.Description className="mt-0.5 text-sm text-muted">{description}</D.Description>
              ) : (
                <D.Description className="sr-only">{title}</D.Description>
              )}
            </div>
            <D.Close className="-mr-2 rounded-lg p-2 text-muted hover:bg-ink/5 hover:text-ink" aria-label="Close">
              <X className="size-4" />
            </D.Close>
          </div>
          <div className="px-6 py-5">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
