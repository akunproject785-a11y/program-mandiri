import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAuth } from '@/lib/auth'
import { bacaTahunAjaran } from '../../../_lib/ujian'

/**
 * POST /api/ujian/tp/salin — gunakan (salin) TP milik musyrif lain yang
 * mengampu program dengan tipeInputan yang sama ke akun musyrif yang login.
 * Body: { dariMusyrifId: string }
 * Syarat: tahun ajaran aktif diatur admin, sumber punya TP di tahun ajaran
 * tersebut, ada irisan type program (validasi server-side), dan musyrif
 * yang login BELUM memiliki TP (agar TP tidak bercampur antar sumber).
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif' || !auth.user.musyrifId) {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mengelola TP' }, { status: 403 })
    }
    const saya = auth.user.musyrifId

    const tahunAjaran = await bacaTahunAjaran()
    if (!tahunAjaran) {
      return NextResponse.json(
        { error: 'Tahun ajaran belum diatur admin — hubungi admin' },
        { status: 403 }
      )
    }

    const body = (await request.json().catch(() => null)) as { dariMusyrifId?: unknown } | null
    const dari = typeof body?.dariMusyrifId === 'string' ? body.dariMusyrifId : ''
    if (!dari) {
      return NextResponse.json({ error: 'Sumber TP tidak valid' }, { status: 400 })
    }
    if (dari === saya) {
      return NextResponse.json({ error: 'Tidak dapat menyalin TP milik sendiri' }, { status: 400 })
    }

    const [sudahPunya, sumber, hmSaya, hmSumber] = await Promise.all([
      db.tpUjian.count({ where: { musyrifId: saya, tahunAjaran } }),
      db.tpUjian.findMany({
        where: { musyrifId: dari, tahunAjaran },
        orderBy: [{ urutan: 'asc' }, { createdAt: 'asc' }],
        select: { teks: true },
      }),
      db.halaqohMusyrif.findMany({
        where: { musyrifId: saya },
        select: { halaqoh: { select: { program: { select: { tipeInputan: true } } } } },
      }),
      db.halaqohMusyrif.findMany({
        where: { musyrifId: dari },
        select: { halaqoh: { select: { program: { select: { tipeInputan: true } } } } },
      }),
    ])

    if (sudahPunya > 0) {
      return NextResponse.json(
        { error: 'Anda sudah memiliki TP — gunakan TP sendiri atau hapus dulu sebelum menyalin' },
        { status: 409 }
      )
    }

    const tipeSaya = new Set(hmSaya.map((x) => x.halaqoh.program.tipeInputan))
    const tipeSumber = new Set(hmSumber.map((x) => x.halaqoh.program.tipeInputan))
    const irisan = [...tipeSaya].filter((t) => tipeSumber.has(t))
    if (irisan.length === 0) {
      return NextResponse.json(
        { error: 'Musyrif tersebut tidak mengampu program dengan type yang sama' },
        { status: 403 }
      )
    }

    if (sumber.length === 0) {
      return NextResponse.json({ error: 'TP sumber tidak ditemukan' }, { status: 404 })
    }
    if (sumber.length > 30) {
      return NextResponse.json({ error: 'TP sumber melebihi batas 30' }, { status: 400 })
    }

    await db.tpUjian.createMany({
      data: sumber.map((t, i) => ({ musyrifId: saya, teks: t.teks, urutan: i + 1, tahunAjaran })),
    })

    const tpRows = await db.tpUjian.findMany({
      where: { musyrifId: saya, tahunAjaran },
      orderBy: [{ urutan: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, teks: true, _count: { select: { nilaiTp: true } } },
    })
    return NextResponse.json(
      { tp: tpRows.map((t) => ({ id: t.id, teks: t.teks, dipakai: t._count.nilaiTp > 0 })) },
      { status: 201 }
    )
  } catch (e) {
    console.error('[ujian/tp/salin POST]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}
