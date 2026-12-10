import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAuth } from '@/lib/auth'
import { bacaTahunAjaran } from '../../_lib/ujian'

/** Key Setting untuk pengaturan kop instansi & tanda tangan raport. */
const KOP_KEYS = {
  kota: 'raport_kota',
  ketuaNama: 'raport_ketua_nama',
  ketuaNip: 'raport_ketua_nip',
  kop1: 'raport_kop_1',
  kop2: 'raport_kop_2',
  kopProgram: 'raport_kop_program',
  kopAlamat: 'raport_kop_alamat',
} as const

/** Prefix key catatan ustadz/ah per siswa: raport_catatan:{siswaId}:{tahunAjaran}. */
const CATATAN_PREFIX = 'raport_catatan:'

/**
 * GET /api/ujian/raport-config — pengaturan cetak raport milik musyrif:
 * catatan ustadz/ah per siswa (tahun ajaran aktif) + kop instansi +
 * tanda tangan (kota, ketua program, NIP). Disimpan di tabel Setting.
 */
export async function GET() {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif') {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mengakses pengaturan raport' }, { status: 403 })
    }
    const ta = await bacaTahunAjaran()
    const rows = await db.setting.findMany({
      where: {
        OR: [{ key: { in: Object.values(KOP_KEYS) } }, { key: { startsWith: CATATAN_PREFIX } }],
      },
    })

    const nilai = new Map(rows.map((r) => [r.key, r.value]))
    const catatan: Record<string, string> = {}
    for (const r of rows) {
      if (!r.key.startsWith(CATATAN_PREFIX) || !r.value) continue
      const sisa = r.key.slice(CATATAN_PREFIX.length)
      // Format: {siswaId}:{tahunAjaran} — ambil yang cocok dengan TA aktif.
      const pemisahTerakhir = sisa.lastIndexOf(':')
      if (pemisahTerakhir < 0) continue
      const siswaId = sisa.slice(0, pemisahTerakhir)
      const taCatatan = sisa.slice(pemisahTerakhir + 1)
      if (taCatatan === ta && siswaId) catatan[siswaId] = r.value
    }

    return NextResponse.json({
      catatan,
      kota: nilai.get(KOP_KEYS.kota) ?? '',
      ketuaNama: nilai.get(KOP_KEYS.ketuaNama) ?? '',
      ketuaNip: nilai.get(KOP_KEYS.ketuaNip) ?? '',
      kop1: nilai.get(KOP_KEYS.kop1) ?? '',
      kop2: nilai.get(KOP_KEYS.kop2) ?? '',
      kopProgram: nilai.get(KOP_KEYS.kopProgram) ?? '',
      kopAlamat: nilai.get(KOP_KEYS.kopAlamat) ?? '',
    })
  } catch (e) {
    console.error('[ujian/raport-config GET]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}

/**
 * POST /api/ujian/raport-config — simpan bagian pengaturan raport.
 * Body: { siswaId?, catatan?, kota?, ketuaNama?, ketuaNip?, kop1?, kop2?,
 *         kopProgram?, kopAlamat? }
 * catatan disimpan per siswa pada tahun ajaran aktif; sisanya global.
 * Field kosong tetap disimpan (menghapus isi) — kecuali catatan tanpa siswaId.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif') {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mengatur raport' }, { status: 403 })
    }
    const ta = await bacaTahunAjaran()
    if (!ta) {
      return NextResponse.json({ error: 'Tahun ajaran belum diatur admin — hubungi admin' }, { status: 403 })
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const baca = (k: string): string | undefined => {
      const v = body?.[k]
      return typeof v === 'string' ? v : undefined
    }

    const upserts: Promise<unknown>[] = []
    const catatan = baca('catatan')
    const siswaId = baca('siswaId')
    if (catatan !== undefined) {
      if (!siswaId) {
        return NextResponse.json({ error: 'Siswa tidak valid' }, { status: 400 })
      }
      const key = `${CATATAN_PREFIX}${siswaId}:${ta}`
      upserts.push(
        db.setting.upsert({
          where: { key },
          update: { value: catatan },
          create: { key, value: catatan },
        })
      )
    }
    for (const [field, key] of Object.entries(KOP_KEYS)) {
      const v = baca(field)
      if (v === undefined) continue
      upserts.push(
        db.setting.upsert({
          where: { key },
          update: { value: v },
          create: { key, value: v },
        })
      )
    }
    await Promise.all(upserts)

    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[ujian/raport-config POST]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}
