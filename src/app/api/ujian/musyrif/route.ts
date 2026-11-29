import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAuth } from '@/lib/auth'
import { getHalaqohIdsForMusyrif } from '../../_lib/shared'
import { bacaUjianAktif, bacaTahunAjaran } from '../../_lib/ujian'
import { isTanggalValid } from '../../absensi/_lib'
import { TIPE_LABEL, type TipeInputan } from '@/lib/types'
import type { Prisma } from '@prisma/client'

/** Include data relasi untuk pemetaan UjianItem (dengan breakdown nilai per TP). */
const ujianInclude = {
  siswa: { select: { nama: true, halaqoh: { select: { nama: true } } } },
  musyrif: { select: { namaLengkap: true } },
  nilaiTp: { orderBy: { tp: { urutan: 'asc' } }, select: { tpId: true, nilai: true, tp: { select: { teks: true } } } },
} satisfies Prisma.UjianInclude

type UjianWithRelasi = Prisma.UjianGetPayload<{ include: typeof ujianInclude }>

function mapUjian(u: UjianWithRelasi) {
  return {
    id: u.id,
    musyrifId: u.musyrifId,
    musyrifNama: u.musyrif?.namaLengkap ?? '',
    siswaId: u.siswaId,
    siswaNama: u.siswa?.nama ?? '',
    halaqohNama: u.siswa?.halaqoh?.nama ?? null,
    tanggal: u.tanggal,
    jenis: u.jenis,
    bab: u.bab,
    nilai: u.nilai,
    catatan: u.catatan,
    nilaiTp: u.nilaiTp.map((n) => ({ tpId: n.tpId, teks: n.tp.teks, nilai: n.nilai })),
  }
}

/** Minimal TP tersimpan sebelum musyrif boleh mencatat ujian siswa. */
export const MIN_TP_UJIAN = 2

/**
 * GET /api/ujian/musyrif — daftar ujian milik musyrif (dengan breakdown per TP)
 * + daftar TP miliknya + roster siswa halaqoh binaan.
 * Data (ujian & TP) difilter per tahun ajaran aktif yang diatur admin.
 */
export async function GET() {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif' || !auth.user.musyrifId) {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mengakses menu Ujian' }, { status: 403 })
    }
    const musyrifId = auth.user.musyrifId
    const scopeIds = await getHalaqohIdsForMusyrif(musyrifId)
    const tahunAjaran = await bacaTahunAjaran()

    const [aktif, items, siswaRows, tpRows] = await Promise.all([
      bacaUjianAktif(),
      db.ujian.findMany({
        where: { musyrifId, tahunAjaran },
        orderBy: [{ tanggal: 'desc' }, { createdAt: 'desc' }],
        take: 200,
        include: ujianInclude,
      }),
      db.siswa.findMany({
        where: { halaqohId: { in: scopeIds } },
        orderBy: { nama: 'asc' },
        select: { id: true, nama: true, kelas: true, halaqoh: { select: { nama: true } } },
      }),
      db.tpUjian.findMany({
        where: { musyrifId, tahunAjaran },
        orderBy: [{ urutan: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, teks: true, _count: { select: { nilaiTp: true } } },
      }),
    ])

    // ---- Notif: TP dari musyrif lain pada program type yang sama ----
    // Bila musyrif belum punya TP di tahun ajaran aktif, cari musyrif lain yang
    // mengampu program dengan tipeInputan yang sama (via halaqoh binaan) dan
    // sudah mengisi TP — supaya TP yang sama bisa langsung digunakan (disalin).
    let tpTipeSama: {
      sumberId: string
      sumberNama: string
      tipe: string
      jumlahTp: number
      tp: string[]
    }[] = []
    if (tahunAjaran && tpRows.length === 0) {
      const hmSaya = await db.halaqohMusyrif.findMany({
        where: { musyrifId },
        select: { halaqoh: { select: { program: { select: { tipeInputan: true } } } } },
      })
      const tipeSaya = [...new Set(hmSaya.map((x) => x.halaqoh.program.tipeInputan))]
      if (tipeSaya.length > 0) {
        const tpLain = await db.tpUjian.findMany({
          where: { tahunAjaran, musyrifId: { not: musyrifId } },
          orderBy: [{ urutan: 'asc' }, { createdAt: 'asc' }],
          select: { musyrifId: true, teks: true },
        })
        if (tpLain.length > 0) {
          const idLain = [...new Set(tpLain.map((t) => t.musyrifId))]
          const [musyrifLain, hmLain] = await Promise.all([
            db.musyrif.findMany({
              where: { id: { in: idLain } },
              select: { id: true, namaLengkap: true },
            }),
            db.halaqohMusyrif.findMany({
              where: { musyrifId: { in: idLain } },
              select: {
                musyrifId: true,
                halaqoh: { select: { program: { select: { tipeInputan: true } } } },
              },
            }),
          ])
          const namaMap = new Map(musyrifLain.map((m) => [m.id, m.namaLengkap]))
          const tipeMap = new Map<string, Set<string>>()
          for (const x of hmLain) {
            const set = tipeMap.get(x.musyrifId) ?? new Set<string>()
            set.add(x.halaqoh.program.tipeInputan)
            tipeMap.set(x.musyrifId, set)
          }
          tpTipeSama = idLain
            .map((id) => {
              const irisan = [...(tipeMap.get(id) ?? [])].filter((t) => tipeSaya.includes(t))
              if (irisan.length === 0) return null
              const tpList = tpLain.filter((t) => t.musyrifId === id)
              return {
                sumberId: id,
                sumberNama: namaMap.get(id) ?? 'Musyrif',
                tipe: irisan.map((t) => TIPE_LABEL[t as TipeInputan] ?? t).join(', '),
                jumlahTp: tpList.length,
                tp: tpList.map((t) => t.teks),
              }
            })
            .filter((x): x is NonNullable<typeof x> => x !== null)
            .sort((a, b) => b.jumlahTp - a.jumlahTp)
            .slice(0, 3)
        }
      }
    }

    return NextResponse.json({
      aktif,
      tahunAjaran,
      items: items.map(mapUjian),
      siswa: siswaRows.map((s) => ({
        id: s.id,
        nama: s.nama,
        kelas: s.kelas,
        halaqohNama: s.halaqoh?.nama ?? '',
      })),
      tp: tpRows.map((t) => ({ id: t.id, teks: t.teks, dipakai: t._count.nilaiTp > 0 })),
      tpTipeSama,
    })
  } catch (e) {
    console.error('[ujian/musyrif GET]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}

/**
 * POST /api/ujian/musyrif — catat hasil ujian siswa berdasarkan TP milik musyrif.
 * Body: { siswaId, tanggal, jenis, bab?, catatan?, nilaiTp: { tpId, nilai }[] }
 * Syarat: menu Ujian aktif, siswa halaqoh binaan, minimal 2 TP tersimpan, dan
 * SEMUA TP milik musyrif wajib punya nilai 0–100 (set tpId === set TP musyrif).
 * Ujian.nilai disimpan sebagai rata-rata (dibulatkan) dari nilai per TP.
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
      return NextResponse.json(
        { error: 'Menu Ujian sedang dinonaktifkan admin' },
        { status: 403 }
      )
    }

    // Data ujian selalu memakai tahun ajaran aktif; bila admin belum mengaturnya,
    // pencatatan ditolak agar tidak ada data di luar tahun ajaran.
    const tahunAjaran = await bacaTahunAjaran()
    if (!tahunAjaran) {
      return NextResponse.json(
        { error: 'Tahun ajaran belum diatur admin — hubungi admin' },
        { status: 403 }
      )
    }

    const body = (await request.json().catch(() => null)) as {
      siswaId?: string
      tanggal?: string
      jenis?: string
      bab?: string
      catatan?: string
      nilaiTp?: { tpId?: string; nilai?: number | string }[]
    } | null

    if (!body || !body.siswaId || !isTanggalValid(body.tanggal) || !body.jenis?.trim()) {
      return NextResponse.json(
        { error: 'Siswa, tanggal, dan jenis ujian wajib diisi' },
        { status: 400 }
      )
    }

    // TP milik musyrif pada tahun ajaran aktif — minimal 2 dan semua wajib dinilai.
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
    const nilaiMasuk = Array.isArray(body.nilaiTp) ? body.nilaiTp : []
    if (nilaiMasuk.length !== tpRows.length) {
      return NextResponse.json(
        { error: 'Semua TP wajib memiliki nilai sebelum ujian disimpan' },
        { status: 400 }
      )
    }
    const nilaiPerTp = new Map<string, number>()
    for (const n of nilaiMasuk) {
      const nilai = Number(n?.nilai)
      if (!n?.tpId || !tpIds.has(n.tpId) || nilaiPerTp.has(n.tpId)) {
        return NextResponse.json({ error: 'Daftar nilai TP tidak valid' }, { status: 400 })
      }
      if (!Number.isInteger(nilai) || nilai < 0 || nilai > 100) {
        return NextResponse.json({ error: 'Nilai TP harus angka bulat 0–100' }, { status: 400 })
      }
      nilaiPerTp.set(n.tpId, nilai)
    }
    const rata = Math.round([...nilaiPerTp.values()].reduce((a, b) => a + b, 0) / nilaiPerTp.size)

    // Siswa harus berada di salah satu halaqoh binaan musyrif.
    const scopeIds = await getHalaqohIdsForMusyrif(musyrifId)
    const siswa = await db.siswa.findUnique({
      where: { id: body.siswaId },
      select: { id: true, halaqohId: true, nama: true },
    })
    if (!siswa || !siswa.halaqohId || !scopeIds.includes(siswa.halaqohId)) {
      return NextResponse.json(
        { error: 'Siswa bukan anggota halaqoh binaan Anda' },
        { status: 403 }
      )
    }

    const created = await db.$transaction(async (tx) => {
      const ujian = await tx.ujian.create({
        data: {
          musyrifId,
          siswaId: siswa.id,
          tanggal: body.tanggal,
          jenis: body.jenis.trim().slice(0, 100),
          bab: body.bab?.trim() ? body.bab.trim().slice(0, 200) : null,
          nilai: rata,
          catatan: body.catatan?.trim() ? body.catatan.trim().slice(0, 300) : null,
          tahunAjaran,
        },
        include: ujianInclude,
      })
      await tx.nilaiTp.createMany({
        data: [...nilaiPerTp.entries()].map(([tpId, nilai]) => ({ ujianId: ujian.id, tpId, nilai })),
      })
      return ujian
    })

    return NextResponse.json({ ujian: mapUjian(created) }, { status: 201 })
  } catch (e) {
    console.error('[ujian/musyrif POST]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}
