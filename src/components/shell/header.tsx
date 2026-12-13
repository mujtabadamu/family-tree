'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { signOut } from 'next-auth/react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { Search, GitBranch, Users, Settings2, LogOut, UserRound, ChevronDown, TreePine } from 'lucide-react'
import { openCommandPalette } from '@/components/search/command-palette'
import { buttonClass } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Role } from '@prisma/client'

export interface HeaderUser {
  name?: string | null
  email?: string | null
  role: Role
  personId: string | null
}

export function Header({ user, siteName }: { user: HeaderUser | null; siteName: string }) {
  const pathname = usePathname()
  const nav = [
    { href: '/tree', label: 'Tree', icon: GitBranch },
    { href: '/people', label: 'People', icon: Users },
    ...(user?.role === 'ADMIN' ? [{ href: '/admin', label: 'Manage', icon: Settings2 }] : []),
  ]

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-line bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1600px] items-center gap-2 px-3 sm:gap-4 sm:px-5">
        <Link href="/" className="flex items-center gap-2 rounded-lg pr-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand text-white">
            <TreePine className="size-4.5" />
          </span>
          <span className="hidden font-display text-[17px] font-semibold tracking-tight text-ink md:block">
            {siteName}
          </span>
        </Link>

        <nav className="flex items-center gap-0.5">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(href + '/')
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors',
                  active ? 'bg-ink/[0.06] text-ink' : 'text-ink-soft hover:bg-ink/[0.04] hover:text-ink',
                )}
              >
                <Icon className="size-4" />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            )
          })}
        </nav>

        <button
          onClick={openCommandPalette}
          className="ml-auto flex h-9 w-full max-w-72 items-center gap-2 rounded-lg border border-line bg-card px-3 text-sm text-muted shadow-card transition hover:border-line-strong"
        >
          <Search className="size-4" />
          <span className="flex-1 text-left">Find a person…</span>
          <kbd className="hidden rounded border border-line px-1.5 text-[11px] sm:block">⌘K</kbd>
        </button>

        {user ? (
          <Menu.Root>
            <Menu.Trigger className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-ink-soft hover:bg-ink/[0.05]">
              <span className="flex size-7 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand">
                {(user.name || user.email || '?')[0].toUpperCase()}
              </span>
              <ChevronDown className="size-3.5" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content
                align="end"
                sideOffset={6}
                className="z-50 min-w-56 rounded-xl border border-line bg-card p-1.5 shadow-lift animate-pop-in"
              >
                <div className="px-3 py-2">
                  <p className="truncate text-sm font-medium text-ink">{user.name || user.email}</p>
                  <p className="text-xs text-muted">
                    {user.role === 'ADMIN' ? 'Administrator' : user.role === 'EDITOR' ? 'Editor' : 'Viewer'}
                  </p>
                </div>
                <Menu.Separator className="my-1 h-px bg-line" />
                {user.personId && (
                  <Menu.Item asChild>
                    <Link
                      href={`/people/${user.personId}`}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink outline-none data-[highlighted]:bg-ink/5"
                    >
                      <UserRound className="size-4" /> My profile
                    </Link>
                  </Menu.Item>
                )}
                <Menu.Item
                  onSelect={() => signOut({ callbackUrl: '/' })}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink outline-none data-[highlighted]:bg-ink/5"
                >
                  <LogOut className="size-4" /> Sign out
                </Menu.Item>
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
        ) : (
          <Link href={`/signin?callbackUrl=${encodeURIComponent(pathname)}`} className={buttonClass('secondary', 'sm')}>
            Sign in
          </Link>
        )}
      </div>
    </header>
  )
}
