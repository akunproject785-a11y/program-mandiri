import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAuth } from '@/lib/auth'
import { bacaTahunAjaran } from '../../_lib/ujian'

/**
 * Nilai Ujian per siswa — diisi SATU KALI selama tahun ajaran + semester aktif,
 * bukan form input berulang tiap ujian. Penyimpanan: satu Setting JSON per periode
 * (key "nilai_ujian:{ta}:{semester}" → { [siswaId]: nilai }). Setelah tersimpan,
 * nilai siswa terkunci (POST ulang untuk siswa sama ditolak 409).
 */

function kunciPeriode(ta: string, semester: number | null): string {
  return `nilai_ujian:${ta}:${semester ?? 'null'}`
}

/** Baca peta { siswaId: nilai } dari Setting; korup/kosong → {}. */
async function bacaMap(kunci: string): Promise<Record<string, number>> {
  const row = await db.setting.findUnique({ where: { key: kunci } })
  if (!row) return {}
  try {
    const parsed = JSON.parse(row.value) as Record<string, unknown>
    const out: Record<string, number> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

/** GET /api/ujian/nilai-ujian?semester=1|2 — peta Nilai Ujian periode aktif. */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif') {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mengakses nilai ujian' }, { status: 403 })
    }
    const ta = await bacaTahunAjaran()
    if (!ta) return NextResponse.json({ nilai: {} })
    const semParam = new URL(request.url).searchParams.get('semester')
    const semester = semParam === '1' || semParam === '2' ? Number(semParam) : null
    const nilai = await bacaMap(kunciPeriode(ta, semester))
    return NextResponse.json({ nilai })
  } catch (err) {
    console.error('GET /api/ujian/nilai-ujian', err)
    return NextResponse.json({ error: 'Gagal memuat nilai ujian' }, { status: 500 })
  }
}

/** POST /api/ujian/nilai-ujian { siswaId, nilai, semester } — sekali per TA+semester. */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif') {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mengisi nilai ujian' }, { status: 403 })
    }
    const ta = await bacaTahunAjaran()
    if (!ta) {
      return NextResponse.json({ error: 'Tahun ajaran belum diatur admin — hubungi admin' }, { status: 403 })
    }
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const siswaId = typeof body?.siswaId === 'string' ? body.siswaId : ''
    const semester = body?.semester === 1 || body?.semester === 2 ? body.semester : null
    const nilai = Number(body?.nilai)
    if (!siswaId) {
      return NextResponse.json({ error: 'siswaId wajib diisi' }, { status: 400 })
    }
    if (!Number.isInteger(nilai) || nilai < 0 || nilai > 100) {
      return NextResponse.json({ error: 'Nilai ujian harus angka bulat 0–100' }, { status: 400 })
    }
    const kunci = kunciPeriode(ta, semester)
    const map = await bacaMap(kunci)
    if (map[siswaId] !== undefined) {
      return NextResponse.json(
        { error: 'Nilai ujian siswa ini sudah diisi untuk semester ini dan terkunci', nilai: map },
        { status: 409 }
      )
    }
    map[siswaId] = nilai
    const value = JSON.stringify(map)
    await db.setting.upsert({ where: { key: kunci }, create: { key: kunci, value }, update: { value } })
    return NextResponse.json({ nilai: map })
  } catch (err) {
    console.error('POST /api/ujian/nilai-ujian', err)
    return NextResponse.json({ error: 'Gagal menyimpan nilai ujian' }, { status: 500 })
  }
}
