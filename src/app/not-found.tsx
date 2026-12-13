import { ButtonLink } from '@/components/ui/button'

export default function NotFound() {
  return (
    <main className="flex min-h-[calc(100dvh-3.5rem)] flex-col items-center justify-center px-4 text-center">
      <p className="font-display text-6xl text-line-strong">404</p>
      <h1 className="mt-4 font-display text-2xl text-ink">We couldn’t find that page</h1>
      <p className="mt-2 text-muted">The person may have been removed, or you may need to sign in to see them.</p>
      <div className="mt-6 flex gap-2">
        <ButtonLink href="/tree">Go to the tree</ButtonLink>
        <ButtonLink href="/people" variant="secondary">
          Browse people
        </ButtonLink>
      </div>
    </main>
  )
}
