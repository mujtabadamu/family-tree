'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/form'

export function SignInForm({
  callbackUrl,
  google,
  initialError,
}: {
  callbackUrl: string
  google: boolean
  initialError?: string
}) {
  const [error, setError] = useState(initialError ? 'Sign in failed. Please try again.' : undefined)
  const [loading, setLoading] = useState(false)

  return (
    <div className="space-y-5">
      <form
        className="space-y-4"
        onSubmit={async e => {
          e.preventDefault()
          setLoading(true)
          setError(undefined)
          const fd = new FormData(e.currentTarget)
          const res = await signIn('credentials', {
            email: fd.get('email'),
            password: fd.get('password'),
            redirect: false,
          })
          if (res?.ok) {
            window.location.assign(callbackUrl)
          } else {
            setError('That email and password don’t match.')
            setLoading(false)
          }
        }}
      >
        <Field label="Email">
          <Input name="email" type="email" autoComplete="email" required autoFocus />
        </Field>
        <Field label="Password">
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full" loading={loading}>
          Sign in
        </Button>
      </form>
      {google && (
        <>
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
          <Button variant="secondary" className="w-full" onClick={() => signIn('google', { callbackUrl })}>
            Continue with Google
          </Button>
        </>
      )}
    </div>
  )
}
