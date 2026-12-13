import type { Metadata, Viewport } from 'next'
import { Playfair_Display, DM_Sans } from 'next/font/google'
import { Header } from '@/components/shell/header'
import { CommandPalette } from '@/components/search/command-palette'
import { getCurrentUser } from '@/lib/auth'
import { SITE_NAME } from '@/lib/utils'
import './globals.css'

const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-playfair', display: 'swap' })
const dmSans = DM_Sans({ subsets: ['latin'], variable: '--font-dm-sans', display: 'swap' })

export const metadata: Metadata = {
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: 'Our family history: explore the tree, find relatives and see how everyone is connected.',
}

export const viewport: Viewport = { themeColor: '#f8f6f1' }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  return (
    <html lang="en" className={`${playfair.variable} ${dmSans.variable}`}>
      <body className="min-h-dvh">
        <Header user={user} siteName={SITE_NAME} />
        {children}
        <CommandPalette />
      </body>
    </html>
  )
}
