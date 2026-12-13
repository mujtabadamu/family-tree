// Creates (or updates) the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD.
// The family tree itself comes from a GEDCOM import in the app.
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const db = new PrismaClient()

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD
  if (!email || !password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env first')
  if (password.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters')
  const hash = await bcrypt.hash(password, 12)
  await db.user.upsert({
    where: { email },
    update: { password: hash, role: 'ADMIN' },
    create: { email, name: 'Administrator', password: hash, role: 'ADMIN' },
  })
  console.log(`Admin ready: ${email}`)
}

main()
  .catch(e => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
