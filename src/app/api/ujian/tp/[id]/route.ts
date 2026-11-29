import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAuth } from '@/lib/auth'

type RouteParams = { params: Promise<{ id: string }> }

/** Batas panjang teks TP (sama dengan POST /api/ujian/tp). */
const MAX_PANJANG_TEKS = 200

/**
 * PATCH /api/ujian/tp/:id — musyrif mengubah deskripsi TP miliknya sendiri.
 * TP yang sudah dipakai pada nilai ujian tetap boleh diedit: yang berubah
 * hanya teks label, breakdown nilai per TP tetap utuh.
 */
export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif' || !auth.user.musyrifId) {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mengelola TP' }, { status: 403 })
    }
    const { id } = await params

    const body = (await request.json().catch(() => null)) as { teks?: unknown } | null
    const teks = typeof body?.teks === 'string' ? body.teks.trim().slice(0, MAX_PANJANG_TEKS) : ''
    if (!teks) {
      return NextResponse.json({ error: 'Deskripsi TP tidak boleh kosong' }, { status: 400 })
    }

    const existing = await db.tpUjian.findUnique({
      where: { id },
      select: { id: true, musyrifId: true },
    })
    if (!existing) {
      return NextResponse.json({ error: 'TP tidak ditemukan' }, { status: 404 })
    }
    if (existing.musyrifId !== auth.user.musyrifId) {
      return NextResponse.json({ error: 'Anda hanya dapat mengubah TP milik Anda' }, { status: 403 })
    }

    const t = await db.tpUjian.update({
      where: { id },
      data: { teks },
      select: { id: true, teks: true, _count: { select: { nilaiTp: true } } },
    })
    return NextResponse.json({ tp: { id: t.id, teks: t.teks, dipakai: t._count.nilaiTp > 0 } })
  } catch (e) {
    console.error('[ujian/tp/:id PATCH]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}

/**
 * DELETE /api/ujian/tp/:id — musyrif menghapus TP miliknya sendiri.
 * TP yang sudah dipakai pada nilai ujian tidak boleh dihapus (409)
 * agar riwayat breakdown nilai tetap utuh.
 */
export async function DELETE(_request: Request, { params }: RouteParams) {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif' || !auth.user.musyrifId) {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mengelola TP' }, { status: 403 })
    }
    const { id } = await params

    const existing = await db.tpUjian.findUnique({
      where: { id },
      select: { id: true, musyrifId: true, _count: { select: { nilaiTp: true } } },
    })
    if (!existing) {
      return NextResponse.json({ error: 'TP tidak ditemukan' }, { status: 404 })
    }
    if (existing.musyrifId !== auth.user.musyrifId) {
      return NextResponse.json({ error: 'Anda hanya dapat menghapus TP milik Anda' }, { status: 403 })
    }
    if (existing._count.nilaiTp > 0) {
      return NextResponse.json(
        { error: 'TP sudah dipakai pada nilai ujian dan tidak dapat dihapus' },
        { status: 409 }
      )
    }

    await db.tpUjian.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[ujian/tp/:id DELETE]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}
