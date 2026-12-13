'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { GitBranch, Pencil, UserPlus, UserCheck } from 'lucide-react'
import { Button, ButtonLink } from '@/components/ui/button'
import { EditPersonDialog, AddRelativeDialog } from './edit-dialogs'
import type { PersonDefaults } from './person-fields'
import type { PartnershipDefaults } from '@/lib/relationship'
import { setMyPerson } from '@/app/actions/people'
import { refreshGraph, useGraph } from '@/components/graph/graph-store'

export function ProfileActions({
  personId,
  canEdit,
  signedIn,
  isMe,
  defaults,
  partnerships,
}: {
  personId: string
  canEdit: boolean
  signedIn: boolean
  isMe: boolean
  defaults: PersonDefaults
  partnerships?: PartnershipDefaults[]
}) {
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [pending, start] = useTransition()
  const router = useRouter()

  return (
    <div className="flex flex-wrap gap-2">
      <ButtonLink href={`/tree?focus=${personId}`} variant="primary">
        <GitBranch className="size-4" /> View in tree
      </ButtonLink>
      {canEdit && (
        <Button variant="secondary" onClick={() => setEditing(true)}>
          <Pencil className="size-4" /> Edit
        </Button>
      )}
      {canEdit && (
        <Button variant="secondary" onClick={() => setAdding(true)}>
          <UserPlus className="size-4" /> Add relative
        </Button>
      )}
      {signedIn && !isMe && (
        <Button
          variant="ghost"
          loading={pending}
          onClick={() =>
            start(async () => {
              await setMyPerson(personId)
              await refreshGraph()
              router.refresh()
            })
          }
        >
          <UserCheck className="size-4" /> This is me
        </Button>
      )}
      {editing && (
        <EditPersonDialog
          open
          onOpenChange={setEditing}
          personId={personId}
          defaults={defaults}
          partnerships={partnerships}
        />
      )}
      {adding && (
        <AddRelativeDialog
          open
          onOpenChange={setAdding}
          personId={personId}
          onAdded={id => router.push(`/people/${id}`)}
        />
      )}
    </div>
  )
}

/** "Your great-grandfather" badge, computed in the browser from the shared graph. */
export function RelationToMe({ myPersonId, personId }: { myPersonId: string; personId: string }) {
  const { graph } = useGraph()
  if (!graph) return null
  if (myPersonId === personId) return <Badge>This is you</Badge>
  const rel = graph.relationship(myPersonId, personId)
  if (!rel) return null
  return <Badge>Your {rel}</Badge>
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex rounded-full bg-gold-soft px-3 py-1 text-xs font-medium capitalize text-gold animate-fade-in">
      {children}
    </span>
  )
}
