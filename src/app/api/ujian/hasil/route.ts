import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAuth } from '@/lib/auth'
import { bacaTaAktif, bacaUjianAktif } from '../../_lib/ujian'
import type { Prisma } from '@prisma/client'

/** Include data relasi untuk pemetaan detail ujian (sama dengan /api/ujian/musyrif). */
const ujianInclude = {
  siswa: {
    select: {
      nama: true,
      nis: true,
      kelas: true,
      /** Program kelas siswa (utama) + program halaqoh (fallback). */
      program: { select: { nama: true } },
      halaqoh: { select: { nama: true, program: { select: { nama: true } } } },
    },
  },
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
    nis: u.siswa?.nis ?? '',
    kelas: u.siswa?.kelas ?? '',
    program: u.siswa?.program?.nama ?? u.siswa?.halaqoh?.program?.nama ?? '',
    tanggal: u.tanggal,
    jenis: u.jenis,
    bab: u.bab,
    nilai: u.nilai,
    catatan: u.catatan,
    nilaiTp: u.nilaiTp.map((n) => ({ tpId: n.tpId, teks: n.tp.teks, nilai: n.nilai })),
  }
}

/**
 * GET /api/ujian/hasil — rekap nilai ujian seluruh siswa binaan musyrif untuk
 * menu "Hasil Ujian" (dashboard musyrif), dikelompokkan per siswa dan DIURUT
 * dari nilai tertinggi. Setiap baris membawa detail seluruh ujian siswa
 * (dengan breakdown nilai per TP) sebagai bahan cetak raport; status layak
 * cetak sertifikat dihitung dari 3 teratas PARAREL per Program Kelas (lintas
 * seluruh halaqoh), bukan 3 teratas per halaqoh.
 * Data hanya milik tahun ajaran aktif; menu kosong bila Ujian nonaktif.
 */
export async function GET() {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif' || !auth.user.musyrifId) {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat mengakses Hasil Ujian' }, { status: 403 })
    }
    const musyrifId = auth.user.musyrifId
    const [aktif, taAktif, musyrif] = await Promise.all([
      bacaUjianAktif(),
      bacaTaAktif(),
      db.musyrif.findUnique({ where: { id: musyrifId }, select: { namaLengkap: true, nik: true } }),
    ])
    const tahunAjaran = taAktif?.label ?? ''
    const semester = taAktif?.semester ?? null
    if (!aktif || !tahunAjaran) {
      return NextResponse.json({
        aktif,
        tahunAjaran,
        semester,
        musyrifNama: musyrif?.namaLengkap ?? '',
        musyrifNik: musyrif?.nik ?? '',
        items: [],
      })
    }

    const nilaiUjianKey = `nilai_ujian:${tahunAjaran}:${semester ?? 'null'}`

    const [rows, semuaUjian, settingNilaiUjian] = await Promise.all([
      db.ujian.findMany({
        where: { musyrifId, tahunAjaran },
        orderBy: [{ tanggal: 'desc' }, { createdAt: 'desc' }],
        take: 500,
        include: ujianInclude,
      }),
      db.ujian.findMany({
        where: { tahunAjaran },
        select: {
          siswaId: true,
          nilai: true,
          siswa: {
            select: {
              nama: true,
              program: { select: { nama: true } },
              halaqoh: { select: { program: { select: { nama: true } } } },
            },
          },
          nilaiTp: { select: { tpId: true, nilai: true } },
        },
      }),
      db.setting.findUnique({ where: { key: nilaiUjianKey } }),
    ])

    // Baca peta Nilai Ujian semester aktif dari Setting (konsisten dengan Pararel Nilai).
    const nilaiUjianMap: Record<string, number> = {}
    if (settingNilaiUjian?.value) {
      try {
        const parsed = JSON.parse(settingNilaiUjian.value) as Record<string, unknown>
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number' && Number.isFinite(v)) nilaiUjianMap[k] = v
        }
      } catch {
        // abaikan JSON rusak
      }
    }

    // Hitung peringkat pararel lintas seluruh halaqoh per Program Kelas.
    type AggGlobal = {
      nama: string
      program: string
      totalNilai: number
      jumlahUjian: number
      tpMap: Map<string, { sum: number; count: number }>
    }
    const aggGlobal = new Map<string, AggGlobal>()
    for (const u of semuaUjian) {
      let cur = aggGlobal.get(u.siswaId)
      if (!cur) {
        cur = {
          nama: u.siswa?.nama ?? '',
          program: u.siswa?.program?.nama || u.siswa?.halaqoh?.program?.nama || 'Tanpa Program',
          totalNilai: 0,
          jumlahUjian: 0,
          tpMap: new Map(),
        }
        aggGlobal.set(u.siswaId, cur)
      }
      cur.totalNilai += u.nilai
      cur.jumlahUjian += 1
      for (const n of u.nilaiTp) {
        const t = cur.tpMap.get(n.tpId)
        if (t) {
          t.sum += n.nilai
          t.count += 1
        } else {
          cur.tpMap.set(n.tpId, { sum: n.nilai, count: 1 })
        }
      }
    }

    // Sertakan siswa yang baru memiliki Nilai Ujian (belum ada baris Ujian/TP) agar pararel 100% sinkron.
    const extraSiswaIds = Object.keys(nilaiUjianMap).filter((id) => !aggGlobal.has(id))
    if (extraSiswaIds.length > 0) {
      const extraSiswa = await db.siswa.findMany({
        where: { id: { in: extraSiswaIds } },
        select: {
          id: true,
          nama: true,
          program: { select: { nama: true } },
          halaqoh: { select: { program: { select: { nama: true } } } },
        },
      })
      for (const s of extraSiswa) {
        aggGlobal.set(s.id, {
          nama: s.nama,
          program: s.program?.nama || s.halaqoh?.program?.nama || 'Tanpa Program',
          totalNilai: 0,
          jumlahUjian: 0,
          tpMap: new Map(),
        })
      }
    }

    type PararelEntry = {
      siswaId: string
      nama: string
      rataTp: number | null
      nilaiUjian: number | null
      nilaiAkhir: number
    }
    const grupProgram = new Map<string, PararelEntry[]>()
    for (const [siswaId, agg] of aggGlobal.entries()) {
      let rataTp: number | null = null
      if (agg.tpMap.size > 0) {
        let sumTp = 0
        for (const t of agg.tpMap.values()) sumTp += t.sum / t.count
        rataTp = sumTp / agg.tpMap.size
      } else if (agg.jumlahUjian > 0) {
        rataTp = agg.totalNilai / agg.jumlahUjian
      }
      const nilaiUjian = Object.prototype.hasOwnProperty.call(nilaiUjianMap, siswaId)
        ? nilaiUjianMap[siswaId]
        : null
      if (rataTp === null && nilaiUjian === null) continue

      const nilaiAkhir =
        rataTp !== null && nilaiUjian !== null
          ? (rataTp + nilaiUjian) / 2
          : rataTp !== null
            ? rataTp
            : (nilaiUjian as number)

      const list = grupProgram.get(agg.program) ?? []
      list.push({ siswaId, nama: agg.nama, rataTp, nilaiUjian, nilaiAkhir })
      grupProgram.set(agg.program, list)
    }

    const pararelRankBySiswa = new Map<string, number>()
    for (const list of grupProgram.values()) {
      list.sort(
        (a, b) =>
          b.nilaiAkhir - a.nilaiAkhir ||
          (b.nilaiUjian ?? -1) - (a.nilaiUjian ?? -1) ||
          (b.rataTp ?? -1) - (a.rataTp ?? -1) ||
          a.nama.localeCompare(b.nama)
      )
      list.forEach((entry, idx) => {
        pararelRankBySiswa.set(entry.siswaId, idx + 1)
      })
    }

    // Kelompokkan per siswa binaan musyrif: jumlah ujian, total nilai, dan detail lengkap.
    const perSiswa = new Map<
      string,
      {
        siswaNama: string
        halaqohNama: string
        nis: string
        kelas: string
        program: string
        total: number
        detail: ReturnType<typeof mapUjian>[]
      }
    >()
    for (const u of rows) {
      const sekarang = perSiswa.get(u.siswaId)
      const item = mapUjian(u)
      if (sekarang) {
        sekarang.total += u.nilai
        sekarang.detail.push(item)
      } else {
        perSiswa.set(u.siswaId, {
          siswaNama: item.siswaNama,
          halaqohNama: item.halaqohNama ?? '',
          nis: item.nis,
          kelas: item.kelas,
          program: item.program,
          total: u.nilai,
          detail: [item],
        })
      }
    }

    const items = [...perSiswa.entries()]
      .map(([siswaId, s]) => {
        const peringkatPararel = pararelRankBySiswa.get(siswaId) ?? null
        return {
          siswaId,
          siswaNama: s.siswaNama,
          halaqohNama: s.halaqohNama,
          nis: s.nis,
          kelas: s.kelas,
          program: s.program,
          jumlahUjian: s.detail.length,
          rataNilai: Math.round(s.total / s.detail.length),
          peringkatPararel,
          layakSertifikat: peringkatPararel !== null && peringkatPararel <= 3,
          detail: s.detail,
        }
      })
      .sort((a, b) => b.rataNilai - a.rataNilai || a.siswaNama.localeCompare(b.siswaNama))

    return NextResponse.json({
      aktif,
      tahunAjaran,
      semester,
      musyrifNama: musyrif?.namaLengkap ?? '',
      musyrifNik: musyrif?.nik ?? '',
      items,
    })
  } catch (e) {
    console.error('[ujian/hasil GET]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}

/**
 * DELETE /api/ujian/hasil?siswaId=... — hapus seluruh nilai TP (Ujian + NilaiTp)
 * dan Nilai Ujian milik satu siswa pada tahun ajaran & semester aktif, sehingga
 * form input nilai di menu Ujian kembali kosong seperti belum diinput.
 */
export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth()
    if (auth.response) return auth.response
    if (auth.user.role !== 'musyrif' || !auth.user.musyrifId) {
      return NextResponse.json({ error: 'Hanya musyrif yang dapat menghapus hasil ujian' }, { status: 403 })
    }
    const musyrifId = auth.user.musyrifId

    const url = new URL(request.url)
    let siswaId = url.searchParams.get('siswaId')?.trim() ?? ''
    if (!siswaId) {
      const body = (await request.json().catch(() => null)) as { siswaId?: unknown } | null
      if (typeof body?.siswaId === 'string') siswaId = body.siswaId.trim()
    }
    if (!siswaId) {
      return NextResponse.json({ error: 'siswaId wajib diisi' }, { status: 400 })
    }

    const [aktif, taAktif] = await Promise.all([bacaUjianAktif(), bacaTaAktif()])
    const tahunAjaran = taAktif?.label ?? ''
    if (!aktif || !tahunAjaran) {
      return NextResponse.json({ error: 'Menu Ujian tidak aktif atau tahun ajaran belum diatur' }, { status: 403 })
    }

    // Pastikan siswa memang memiliki ujian milik musyrif ini atau berada di halaqoh binaan.
    const [ujianCount, siswaRow, halaqohRows] = await Promise.all([
      db.ujian.count({ where: { musyrifId, siswaId, tahunAjaran } }),
      db.siswa.findUnique({ where: { id: siswaId }, select: { halaqohId: true } }),
      db.halaqohMusyrif.findMany({ where: { musyrifId }, select: { halaqohId: true } }),
    ])
    const binaanIds = new Set(halaqohRows.map((h) => h.halaqohId))
    const diBinaan = Boolean(siswaRow?.halaqohId && binaanIds.has(siswaRow.halaqohId))
    if (ujianCount === 0 && !diBinaan) {
      return NextResponse.json({ error: 'Siswa bukan bagian dari hasil ujian Anda' }, { status: 403 })
    }

    const sem = taAktif?.semester ?? null
    const kunciList = [`nilai_ujian:${tahunAjaran}:${sem ?? 'null'}`]
    if (sem !== null) kunciList.push(`nilai_ujian:${tahunAjaran}:null`)

    await db.$transaction(async (tx) => {
      await tx.ujian.deleteMany({
        where: { musyrifId, siswaId, tahunAjaran },
      })
      for (const key of kunciList) {
        const row = await tx.setting.findUnique({ where: { key } })
        if (!row) continue
        try {
          const parsed = JSON.parse(row.value) as Record<string, unknown>
          if (Object.prototype.hasOwnProperty.call(parsed, siswaId)) {
            delete parsed[siswaId]
            await tx.setting.update({
              where: { key },
              data: { value: JSON.stringify(parsed) },
            })
          }
        } catch {
          // Abaikan bila format JSON Setting rusak
        }
      }
    })

    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[ujian/hasil DELETE]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}
