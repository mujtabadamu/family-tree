'use client'

import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openCommandPalette } from './command-palette'

export function SearchButton() {
  return (
    <Button variant="secondary" size="lg" onClick={openCommandPalette}>
      <Search className="size-5" /> Find a person
      <kbd className="ml-2 rounded border border-line px-1.5 text-[11px] text-muted">⌘K</kbd>
    </Button>
  )
}
