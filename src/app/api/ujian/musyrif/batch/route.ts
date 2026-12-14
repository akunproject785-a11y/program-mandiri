import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAuth } from '@/lib/auth'
import { getHalaqohIdsForMusyrif } from '../../../_lib/shared'
import { bacaUjianAktif, bacaTahunAjaran } from '../../../_lib/ujian'
import { isTanggalValid } from '../../../absensi/_lib'
import type { Prisma } from '@prisma/client'
import { mapUjian, MIN_TP_UJIAN, ujianInclude } from '../../../_lib/ujian'

type RowMasuk = { siswaId?: string; catatan?: string; nilaiTp?: { tpId?: string; nilai?: number | string }[] }

/**
 * POST /api/ujian/musyrif/batch — catat ujian SEKALIGUS untuk banyak siswa
 * halaqoh binaan (input nilai TP dalam bentuk list seluruh siswa).
 * Body: { tanggal, jenis, bab?, rows: { siswaId, nilaiTp: { tpId, nilai }[], catatan? }[] }
 * Ketentuan sama dengan POST /api/ujian/musyrif per siswa: menu aktif, tahun
 * ajaran teratur, minimal 2 TP milik musyrif, SEMUA TP wajib bernilai 0–100,
 * siswa halaqoh binaan. Baris dianggap diisi bila minimal satu TP diberi nilai.
 * Satu siswa punya SATU record ujian per tahun ajaran — menyimpan ulang
 * MEMPERBARUI nilai yang sama (bisa diedit), bukan menambah record baru.
 * Semua record ditulis dalam SATU transaksi — gagal satu baris, batal semuanya.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif' || !auth.user.musyrifId) {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mencatat ujian' }, { status: 403 })
    }
    const musyrifId = auth.user.musyrifId

    if (!(await bacaUjianAktif())) {
      return NextResponse.json({ error: 'Menu Ujian sedang dinonaktifkan admin' }, { status: 403 })
    }
    const tahunAjaran = await bacaTahunAjaran()
    if (!tahunAjaran) {
      return NextResponse.json({ error: 'Tahun ajaran belum diatur admin — hubungi admin' }, { status: 403 })
    }

    const body = (await request.json().catch(() => null)) as {
      tanggal?: string
      jenis?: string
      bab?: string
      rows?: RowMasuk[]
    } | null

    if (!body || !isTanggalValid(body.tanggal) || !body.jenis?.trim()) {
      return NextResponse.json({ error: 'Tanggal dan jenis ujian wajib diisi' }, { status: 400 })
    }
    const rows = Array.isArray(body.rows) ? body.rows : []
    if (rows.length === 0) {
      return NextResponse.json({ error: 'Tidak ada nilai siswa yang dikirim' }, { status: 400 })
    }

    // TP milik musyrif pada tahun ajaran aktif — minimal 2, semua wajib dinilai per baris.
    const tpRows = await db.tpUjian.findMany({
      where: { musyrifId, tahunAjaran },
      orderBy: [{ urutan: 'asc' }, { createdAt: 'asc' }],
      select: { id: true },
    })
    if (tpRows.length < MIN_TP_UJIAN) {
      return NextResponse.json(
        { error: `Input minimal ${MIN_TP_UJIAN} Tujuan Pembelajaran (TP) sebelum mencatat ujian` },
        { status: 400 }
      )
    }
    const tpIds = new Set(tpRows.map((t) => t.id))

    // ---- Validasi seluruh baris sebelum menulis apa pun ke database ----
    const scopeIds = await getHalaqohIdsForMusyrif(musyrifId)
    const idDiminta = [...new Set(rows.map((r) => r?.siswaId).filter((x): x is string => Boolean(x)))]
    const siswaRows = await db.siswa.findMany({
      where: { id: { in: idDiminta } },
      select: { id: true, nama: true, halaqohId: true },
    })
    const siswaMap = new Map(siswaRows.map((s) => [s.id, s]))

    const bersih: { siswaId: string; nama: string; nilaiPerTp: Map<string, number>; rata: number; catatan: string | null }[] = []
    for (const r of rows) {
      const siswa = r?.siswaId ? siswaMap.get(r.siswaId) : undefined
      if (!siswa) return NextResponse.json({ error: 'Ada baris siswa yang tidak dikenal' }, { status: 400 })
      if (!siswa.halaqohId || !scopeIds.includes(siswa.halaqohId)) {
        return NextResponse.json({ error: `${siswa.nama} bukan anggota halaqoh binaan Anda` }, { status: 403 })
      }

      const nilaiMasuk = Array.isArray(r.nilaiTp) ? r.nilaiTp : []
      const nilaiPerTp = new Map<string, number>()
      for (const n of nilaiMasuk) {
        const nilai = Number(n?.nilai)
        if (!n?.tpId || !tpIds.has(n.tpId) || nilaiPerTp.has(n.tpId)) {
          return NextResponse.json({ error: `Daftar nilai TP ${siswa.nama} tidak valid` }, { status: 400 })
        }
        if (!Number.isInteger(nilai) || nilai < 0 || nilai > 100) {
          return NextResponse.json({ error: `Nilai TP ${siswa.nama} harus angka bulat 0–100` }, { status: 400 })
        }
        nilaiPerTp.set(n.tpId, nilai)
      }
      // Baris dilewati bila tidak ada TP yang diisi sama sekali (siswa absen / belum diujikan).
      if (nilaiPerTp.size === 0) continue
      if (nilaiPerTp.size !== tpRows.length) {
        return NextResponse.json(
          { error: `Nilai TP ${siswa.nama} belum lengkap — semua TP wajib terisi (atau kosongkan seluruh baris)` },
          { status: 400 }
        )
      }
      const rata = Math.round([...nilaiPerTp.values()].reduce((a, b) => a + b, 0) / nilaiPerTp.size)
      bersih.push({
        siswaId: siswa.id,
        nama: siswa.nama,
        nilaiPerTp,
        rata,
        catatan: r.catatan?.trim() ? r.catatan.trim().slice(0, 300) : null,
      })
    }
    if (bersih.length === 0) {
      return NextResponse.json({ error: 'Isi nilai minimal satu siswa sebelum menyimpan' }, { status: 400 })
    }
    if (bersih.length > 100) {
      return NextResponse.json({ error: 'Maksimal 100 siswa per pengiriman' }, { status: 400 })
    }

    const written = await db.$transaction(async (tx) => {
      const hasil: Prisma.UjianGetPayload<{ include: typeof ujianInclude }>[] = []
      for (const b of bersih) {
        // Satu record ujian per siswa per tahun ajaran — simpan ulang = perbarui.
        const existing = await tx.ujian.findFirst({
          where: { musyrifId, siswaId: b.siswaId, tahunAjaran },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        })
        const data = {
          tanggal: body.tanggal!,
          jenis: body.jenis!.trim().slice(0, 100),
          bab: body.bab?.trim() ? body.bab.trim().slice(0, 200) : null,
          nilai: b.rata,
          catatan: b.catatan,
        }
        let ujianId: string
        if (existing) {
          await tx.nilaiTp.deleteMany({ where: { ujianId: existing.id } })
          await tx.ujian.update({ where: { id: existing.id }, data })
          ujianId = existing.id
        } else {
          const ujian = await tx.ujian.create({
            data: { musyrifId, siswaId: b.siswaId, tahunAjaran, ...data },
            select: { id: true },
          })
          ujianId = ujian.id
        }
        await tx.nilaiTp.createMany({
          data: [...b.nilaiPerTp.entries()].map(([tpId, nilai]) => ({ ujianId, tpId, nilai })),
        })
        const penuh = await tx.ujian.findUniqueOrThrow({ where: { id: ujianId }, include: ujianInclude })
        hasil.push(penuh)
      }
      return hasil
    })

    return NextResponse.json({ ujian: written.map(mapUjian), jumlah: written.length }, { status: 201 })
  } catch (e) {
    console.error('[ujian/musyrif/batch POST]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}
