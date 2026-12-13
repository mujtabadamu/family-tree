import type { Metadata } from 'next'
import { getCurrentUser, hasRole } from '@/lib/auth'
import { TreeExplorer, type TreeView } from '@/components/tree/tree-explorer'

const VIEWS: TreeView[] = ['family', 'pedigree', 'fan', 'list']

export const metadata: Metadata = { title: 'Family tree' }

export default async function TreePage(props: PageProps<'/tree'>) {
  const { focus, view } = await props.searchParams
  const user = await getCurrentUser()
  return (
    <TreeExplorer
      initialFocus={typeof focus === 'string' ? focus : undefined}
      initialView={VIEWS.find(v => v === view)}
      canEdit={hasRole(user, 'EDITOR')}
      isAdmin={hasRole(user, 'ADMIN')}
      myPersonId={user?.personId ?? null}
    />
  )
}
