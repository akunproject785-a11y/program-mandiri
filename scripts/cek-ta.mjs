import { PrismaClient } from '@prisma/client'
const db = new PrismaClient()
const kolom = await db.$queryRawUnsafe(
  "SELECT column_name FROM information_schema.columns WHERE table_name='TahunAjaran' ORDER BY ordinal_position"
)
console.log('kolom TahunAjaran:', kolom.map((k) => k.column_name).join(', '))
const rows = await db.tahunAjaran.findMany({ select: { label: true, aktif: true, semester: true } })
console.log('data:', JSON.stringify(rows))
await db.$disconnect()
