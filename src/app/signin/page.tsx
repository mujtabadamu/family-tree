import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getCurrentUser, isGoogleEnabled } from '@/lib/auth'
import { SignInForm } from './signin-form'
import { SITE_NAME } from '@/lib/utils'

export const metadata: Metadata = { title: 'Sign in' }

export default async function SignInPage(props: PageProps<'/signin'>) {
  const { callbackUrl, error } = await props.searchParams
  const target = typeof callbackUrl === 'string' && callbackUrl.startsWith('/') ? callbackUrl : '/'
  if (await getCurrentUser()) redirect(target)
  return (
    <main className="flex min-h-[calc(100dvh-3.5rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <h1 className="text-center font-display text-3xl text-ink">Welcome back</h1>
        <p className="mt-2 text-center text-sm text-muted">Sign in to see everyone in the {SITE_NAME}.</p>
        <div className="mt-8 rounded-2xl border border-line bg-card p-6 shadow-card">
          <SignInForm
            callbackUrl={target}
            google={isGoogleEnabled()}
            initialError={typeof error === 'string' ? error : undefined}
          />
        </div>
        <p className="mt-6 text-center text-xs text-muted">No account? Ask a family administrator to add you.</p>
      </div>
    </main>
  )
}
