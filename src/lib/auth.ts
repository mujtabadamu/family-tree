import 'server-only'
import { getServerSession, type NextAuthOptions } from 'next-auth'
import { PrismaAdapter } from '@auth/prisma-adapter'
import CredentialsProvider from 'next-auth/providers/credentials'
import GoogleProvider from 'next-auth/providers/google'
import bcrypt from 'bcryptjs'
import type { Role } from '@prisma/client'
import { db } from './db'

const googleEnabled = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)

export const authOptions: NextAuthOptions = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adapter: PrismaAdapter(db) as any,
  session: { strategy: 'jwt' },
  pages: { signIn: '/signin' },
  providers: [
    ...(googleEnabled
      ? [GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! })]
      : []),
    CredentialsProvider({
      name: 'Email',
      credentials: { email: { label: 'Email', type: 'email' }, password: { label: 'Password', type: 'password' } },
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase()
        if (!email || !credentials?.password) return null
        const user = await db.user.findUnique({ where: { email } })
        if (!user?.password) return null
        if (!(await bcrypt.compare(credentials.password, user.password))) return null
        return { id: user.id, email: user.email, name: user.name, role: user.role }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) token.id = user.id
      // Re-read role on every token refresh so role changes apply without re-login.
      if (token.id) {
        const u = await db.user.findUnique({
          where: { id: token.id as string },
          select: { role: true, personId: true },
        })
        token.role = u?.role ?? 'VIEWER'
        token.personId = u?.personId ?? null
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string
        session.user.role = (token.role as Role) ?? 'VIEWER'
        session.user.personId = (token.personId as string | null) ?? null
      }
      return session
    },
  },
}

export const isGoogleEnabled = () => googleEnabled

export interface CurrentUser {
  id: string
  name?: string | null
  email?: string | null
  role: Role
  personId: string | null
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return null
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: session.user.role,
    personId: session.user.personId,
  }
}

const RANK: Record<Role, number> = { VIEWER: 0, EDITOR: 1, ADMIN: 2 }

export function hasRole(user: CurrentUser | null, role: Role): boolean {
  return !!user && RANK[user.role] >= RANK[role]
}

export class AuthError extends Error {
  constructor(public status: 401 | 403) {
    super(status === 401 ? 'Please sign in' : 'You do not have permission to do that')
  }
}

export async function requireRole(role: Role): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user) throw new AuthError(401)
  if (!hasRole(user, role)) throw new AuthError(403)
  return user
}
