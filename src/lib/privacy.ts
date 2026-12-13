// Who may see what. Anonymous visitors see deceased relatives in full; living
// relatives only by name; people marked private not at all.

import type { CurrentUser } from './auth'

export type Visibility = 'full' | 'name-only' | 'hidden'

export function visibilityFor(p: { isLiving: boolean; isPrivate: boolean }, viewer: CurrentUser | null): Visibility {
  if (viewer) return 'full'
  if (p.isPrivate) return 'hidden'
  if (p.isLiving) return 'name-only'
  return 'full'
}

export const PRIVATE_NAME = 'Private'
