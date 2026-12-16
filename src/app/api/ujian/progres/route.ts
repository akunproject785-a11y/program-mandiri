import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAdmin } from '@/lib/auth'
import { bacaTaAktif, bacaUjianAktif } from '../../_lib/ujian'
import type { ProgresInputStatus, ProgresMusyrifItem, ProgresSiswaItem } from '@/lib/types'

function kunciNilaiUjian(ta: string, semester: number | null): string {
  return `nilai_ujian:${ta}:${semester ?? 'null'}`
}

async function bacaNilaiUjianMap(ta: string, semester: number | null): Promise<Record<string, number>> {
  const row = await db.setting.findUnique({ where: { key: kunciNilaiUjian(ta, semester) } })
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

const URUT_STATUS: Record<ProgresInputStatus, number> = {
  belum: 0,
  sebagian: 1,
  selesai: 2,
  'tanpa-siswa': 3,
}

/**
 * GET /api/ujian/progres — khusus admin.
 * Mengembalikan visualisasi progres input nilai (Nilai TP & Nilai Ujian) per musyrif
 * beserta daftar siswa yang sudah maupun belum diinput pada tahun ajaran & semester aktif.
 */
export async function GET() {
  try {
    const auth = await requireAdmin()
    if (auth.response) return auth.response

    const [aktif, taAktif] = await Promise.all([bacaUjianAktif(), bacaTaAktif()])
    const tahunAjaran = taAktif?.label ?? ''
    const semester = taAktif?.semester ?? null

    if (!tahunAjaran) {
      return NextResponse.json({
        aktif,
        tahunAjaran: '',
        semester: null,
        ringkasan: {
          totalMusyrif: 0,
          musyrifSelesai: 0,
          musyrifSebagian: 0,
          musyrifBelum: 0,
          totalSiswa: 0,
          siswaTp: 0,
          siswaUjian: 0,
          siswaLengkap: 0,
          siswaSebagian: 0,
          siswaBelum: 0,
          persenTotal: 0,
        },
        musyrif: [],
      })
    }

    const [musyrifRows, ujianRows, tpGrouped, nilaiUjianMap] = await Promise.all([
      db.musyrif.findMany({
        orderBy: { namaLengkap: 'asc' },
        select: {
          id: true,
          namaLengkap: true,
          halaqoh: {
            select: {
              halaqoh: {
                select: {
                  id: true,
                  nama: true,
                  siswa: {
                    orderBy: { nama: 'asc' },
                    select: { id: true, nama: true, kelas: true },
                  },
                },
              },
            },
          },
        },
      }),
      db.ujian.findMany({
        where: { tahunAjaran },
        select: { musyrifId: true, siswaId: true, tanggal: true },
      }),
      db.tpUjian.groupBy({
        by: ['musyrifId'],
        where: { tahunAjaran },
        _count: { _all: true },
      }),
      bacaNilaiUjianMap(tahunAjaran, semester),
    ])

    const tpSiswaSet = new Set<string>()
    const terakhirPerMusyrif = new Map<string, string>()
    for (const u of ujianRows) {
      tpSiswaSet.add(u.siswaId)
      const prev = terakhirPerMusyrif.get(u.musyrifId)
      if (!prev || u.tanggal > prev) terakhirPerMusyrif.set(u.musyrifId, u.tanggal)
    }

    const jumlahTpMap = new Map<string, number>()
    for (const g of tpGrouped) {
      jumlahTpMap.set(g.musyrifId, g._count._all)
    }

    // Lacak siswa unik secara global agar total ringkasan tidak terhitung ganda
    // bila satu halaqoh dibina oleh lebih dari satu musyrif.
    const globalSiswa = new Map<string, { sudahTp: boolean; sudahUjian: boolean }>()

    const musyrifList: ProgresMusyrifItem[] = musyrifRows.map((m) => {
      const halaqohNamaSet = new Set<string>()
      const siswaMap = new Map<string, ProgresSiswaItem>()

      for (const hm of m.halaqoh) {
        const h = hm.halaqoh
        halaqohNamaSet.add(h.nama)
        for (const s of h.siswa) {
          if (siswaMap.has(s.id)) continue
          const sudahTp = tpSiswaSet.has(s.id)
          const sudahUjian = Object.prototype.hasOwnProperty.call(nilaiUjianMap, s.id)
          siswaMap.set(s.id, {
            id: s.id,
            nama: s.nama,
            kelas: s.kelas,
            halaqohNama: h.nama,
            sudahTp,
            sudahUjian,
          })
          globalSiswa.set(s.id, { sudahTp, sudahUjian })
        }
      }

      const siswa = [...siswaMap.values()].sort((a, b) => {
        const scoreA = (a.sudahTp ? 1 : 0) + (a.sudahUjian ? 1 : 0)
        const scoreB = (b.sudahTp ? 1 : 0) + (b.sudahUjian ? 1 : 0)
        return scoreA - scoreB || a.nama.localeCompare(b.nama)
      })

      const totalSiswa = siswa.length
      let sudahTp = 0
      let sudahUjian = 0
      let sudahLengkap = 0
      let belumInput = 0

      for (const s of siswa) {
        if (s.sudahTp) sudahTp += 1
        if (s.sudahUjian) sudahUjian += 1
        if (s.sudahTp && s.sudahUjian) sudahLengkap += 1
        else if (!s.sudahTp && !s.sudahUjian) belumInput += 1
      }

      const persen =
        totalSiswa > 0 ? Math.round(((sudahTp + sudahUjian) / (totalSiswa * 2)) * 100) : 0

      let status: ProgresInputStatus
      if (totalSiswa === 0) {
        status = 'tanpa-siswa'
      } else if (sudahLengkap === totalSiswa) {
        status = 'selesai'
      } else if (sudahTp === 0 && sudahUjian === 0) {
        status = 'belum'
      } else {
        status = 'sebagian'
      }

      return {
        musyrifId: m.id,
        musyrifNama: m.namaLengkap,
        halaqohList: [...halaqohNamaSet].sort((a, b) => a.localeCompare(b)),
        jumlahTp: jumlahTpMap.get(m.id) ?? 0,
        totalSiswa,
        sudahTp,
        sudahUjian,
        sudahLengkap,
        belumInput,
        persen,
        status,
        terakhirInput: terakhirPerMusyrif.get(m.id) ?? null,
        siswa,
      }
    })

    // Urutkan: Belum Input teratas, lalu Sebagian (persen terendah dulu), lalu Selesai, lalu Tanpa Siswa.
    musyrifList.sort(
      (a, b) =>
        URUT_STATUS[a.status] - URUT_STATUS[b.status] ||
        a.persen - b.persen ||
        a.musyrifNama.localeCompare(b.musyrifNama)
    )

    let musyrifSelesai = 0
    let musyrifSebagian = 0
    let musyrifBelum = 0
    for (const m of musyrifList) {
      if (m.status === 'selesai') musyrifSelesai += 1
      else if (m.status === 'sebagian') musyrifSebagian += 1
      else if (m.status === 'belum') musyrifBelum += 1
    }

    const totalSiswa = globalSiswa.size
    let siswaTp = 0
    let siswaUjian = 0
    let siswaLengkap = 0
    let siswaSebagian = 0
    let siswaBelum = 0

    for (const s of globalSiswa.values()) {
      if (s.sudahTp) siswaTp += 1
      if (s.sudahUjian) siswaUjian += 1
      if (s.sudahTp && s.sudahUjian) siswaLengkap += 1
      else if (!s.sudahTp && !s.sudahUjian) siswaBelum += 1
      else siswaSebagian += 1
    }

    const persenTotal =
      totalSiswa > 0 ? Math.round(((siswaTp + siswaUjian) / (totalSiswa * 2)) * 100) : 0

    return NextResponse.json({
      aktif,
      tahunAjaran,
      semester,
      ringkasan: {
        totalMusyrif: musyrifSelesai + musyrifSebagian + musyrifBelum,
        musyrifSelesai,
        musyrifSebagian,
        musyrifBelum,
        totalSiswa,
        siswaTp,
        siswaUjian,
        siswaLengkap,
        siswaSebagian,
        siswaBelum,
        persenTotal,
      },
      musyrif: musyrifList,
    })
  } catch (e) {
    console.error('[ujian/progres GET]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}
