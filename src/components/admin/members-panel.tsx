'use client'

import { useState, useTransition } from 'react'
import { Trash2, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Field, Select } from '@/components/ui/form'
import { Dialog } from '@/components/ui/dialog'
import { createUser, setUserRole, deleteUser } from '@/app/actions/users'

interface Member {
  id: string
  name: string | null
  email: string
  role: 'VIEWER' | 'EDITOR' | 'ADMIN'
  personName: string | null
}

const ROLE_HELP = {
  VIEWER: 'Can see everyone, including living relatives',
  EDITOR: 'Can also add and edit people, and export',
  ADMIN: 'Can also import trees and manage members',
}

export function MembersPanel({ members, meId }: { members: Member[]; meId: string }) {
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted">
          Visitors who aren’t signed in only see names of living relatives. Members see everything.
        </p>
        <Button
          size="sm"
          onClick={() => {
            setError(undefined)
            setAdding(true)
          }}
        >
          <UserPlus className="size-4" /> Add member
        </Button>
      </div>
      {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-card">
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-paper/60 text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2.5 font-medium">Member</th>
              <th className="px-4 py-2.5 font-medium">Access</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {members.map(m => (
              <tr key={m.id}>
                <td className="px-4 py-3">
                  <p className="font-medium text-ink">
                    {m.name || m.email}
                    {m.id === meId && <span className="ml-2 text-xs text-muted">(you)</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {m.email}
                    {m.personName && ` · in the tree as ${m.personName}`}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <Select
                    className="h-9 w-36"
                    defaultValue={m.role}
                    disabled={pending || m.id === meId}
                    onChange={e =>
                      start(async () => {
                        const res = await setUserRole(m.id, e.target.value as Member['role'])
                        if (!res.ok) setError(res.error)
                      })
                    }
                  >
                    <option value="VIEWER">Viewer</option>
                    <option value="EDITOR">Editor</option>
                    <option value="ADMIN">Admin</option>
                  </Select>
                </td>
                <td className="px-2">
                  {m.id !== meId && (
                    <button
                      aria-label={`Remove ${m.email}`}
                      className="rounded-lg p-2 text-muted hover:bg-danger-soft hover:text-danger"
                      onClick={() =>
                        confirm(`Remove ${m.email}? They will no longer be able to sign in.`) &&
                        start(async () => {
                          const res = await deleteUser(m.id)
                          if (!res.ok) setError(res.error)
                        })
                      }
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AddMemberDialog open={adding} onOpenChange={setAdding} />
    </div>
  )
}

function AddMemberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [error, setError] = useState<string>()
  const [role, setRole] = useState<keyof typeof ROLE_HELP>('VIEWER')
  const [pending, start] = useTransition()
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add a family member"
      description="They’ll sign in with this email and password. Share it with them privately."
    >
      <form
        className="space-y-4"
        action={fd =>
          start(async () => {
            const res = await createUser(fd)
            if (!res.ok) {
              setError(res.error)
              return
            }
            setError(undefined)
            onOpenChange(false)
          })
        }
      >
        <Field label="Name">
          <Input name="name" autoFocus />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" required />
        </Field>
        <Field label="Temporary password" hint="At least 8 characters">
          <Input name="password" type="text" minLength={8} required autoComplete="off" />
        </Field>
        <Field label="Access" hint={ROLE_HELP[role]}>
          <Select name="role" value={role} onChange={e => setRole(e.target.value as keyof typeof ROLE_HELP)}>
            <option value="VIEWER">Viewer</option>
            <option value="EDITOR">Editor</option>
            <option value="ADMIN">Admin</option>
          </Select>
        </Field>
        {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" loading={pending}>
            Add member
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
