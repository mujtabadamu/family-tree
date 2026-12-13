import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Prisma's engine must not be bundled.
  serverExternalPackages: ['@prisma/client', 'bcryptjs'],
}

export default nextConfig
