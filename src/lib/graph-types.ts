// Compact, client-safe shape of the whole tree, used by the tree view and search.

export interface GPerson {
  id: string
  given: string
  surname: string
  nick?: string
  prefix?: string
  sex: 'M' | 'F' | 'U'
  living: boolean
  /** Display years, e.g. "c.1880" (empty when hidden or unknown). */
  born?: string
  died?: string
  birthPlace?: string
  photo?: string
  /** Names hidden for privacy. */
  hidden?: boolean
}

export interface GFamily {
  id: string
  p1?: string
  p2?: string
  status?: string
  married?: string
  children: { id: string; pedigree?: string }[]
}

export interface GraphPayload {
  people: GPerson[]
  families: GFamily[]
  version: string
  rootId?: string
}
