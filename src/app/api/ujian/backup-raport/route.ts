import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAdmin } from '@/lib/auth'
import { bacaTaAktif } from '../../_lib/ujian'
import type { BackupRaportHalaqoh, BackupRaportSiswa } from '@/lib/types'

const KOP_KEYS = {
  kota: 'raport_kota',
  kop1: 'raport_kop_1',
  kop2: 'raport_kop_2',
  kopProgram: 'raport_kop_program',
  kopAlamat: 'raport_kop_alamat',
} as const

const CATATAN_PREFIX = 'raport_catatan:'

function kunciNilaiUjian(ta: string, semester: number | null): string {
  return `nilai_ujian:${ta}:${semester ?? 'null'}`
}

/**
 * GET /api/ujian/backup-raport — khusus admin.
 * Mengambil seluruh data raport (nilai TP, Nilai Ujian, catatan ustadz/ah,
 * identitas siswa, halaqoh, dan musyrif) untuk semua halaqoh pada tahun ajaran
 * dan semester aktif agar admin dapat mengunduh cadangan raport massal.
 */
export async function GET() {
  try {
    const auth = await requireAdmin()
    if (auth.response) return auth.response

    const taAktif = await bacaTaAktif()
    const tahunAjaran = taAktif?.label ?? ''
    const semester = taAktif?.semester ?? null

    if (!tahunAjaran) {
      return NextResponse.json({
        tahunAjaran: '',
        semester: null,
        config: { kota: '', kop1: '', kop2: '', kopProgram: '', kopAlamat: '' },
        totalHalaqoh: 0,
        totalSiswa: 0,
        totalSiswaDinilai: 0,
        halaqoh: [],
      })
    }

    const nilaiUjianKey = kunciNilaiUjian(tahunAjaran, semester)

    const [halaqohRows, ujianRows, settingRows] = await Promise.all([
      db.halaqoh.findMany({
        orderBy: { nama: 'asc' },
        select: {
          id: true,
          kode: true,
          nama: true,
          program: { select: { nama: true } },
          musyrif: {
            select: {
              musyrif: { select: { id: true, namaLengkap: true, nik: true } },
            },
          },
          siswa: {
            orderBy: { nama: 'asc' },
            select: {
              id: true,
              nis: true,
              nama: true,
              kelas: true,
              program: { select: { nama: true } },
            },
          },
        },
      }),
      db.ujian.findMany({
        where: { tahunAjaran },
        orderBy: [{ tanggal: 'desc' }, { createdAt: 'desc' }],
        select: {
          siswaId: true,
          tanggal: true,
          nilai: true,
          musyrif: { select: { namaLengkap: true, nik: true } },
          siswa: {
            select: {
              id: true,
              nis: true,
              nama: true,
              kelas: true,
              halaqohId: true,
              program: { select: { nama: true } },
            },
          },
          nilaiTp: {
            orderBy: { tp: { urutan: 'asc' } },
            select: {
              tpId: true,
              nilai: true,
              tp: { select: { teks: true, urutan: true } },
            },
          },
        },
      }),
      db.setting.findMany({
        where: {
          OR: [
            { key: { in: [...Object.values(KOP_KEYS), nilaiUjianKey] } },
            { key: { startsWith: CATATAN_PREFIX } },
          ],
        },
      }),
    ])

    // Peta setting: kop, catatan per siswa (TA aktif), dan nilai ujian (TA + semester aktif)
    const settingMap = new Map(settingRows.map((r) => [r.key, r.value]))
    const catatanMap = new Map<string, string>()
    for (const r of settingRows) {
      if (!r.key.startsWith(CATATAN_PREFIX) || !r.value) continue
      const sisa = r.key.slice(CATATAN_PREFIX.length)
      const sep = sisa.lastIndexOf(':')
      if (sep < 0) continue
      const siswaId = sisa.slice(0, sep)
      const taCatatan = sisa.slice(sep + 1)
      if (taCatatan === tahunAjaran && siswaId) catatanMap.set(siswaId, r.value)
    }

    const nilaiUjianMap: Record<string, number> = {}
    const rawNilaiUjian = settingMap.get(nilaiUjianKey)
    if (rawNilaiUjian) {
      try {
        const parsed = JSON.parse(rawNilaiUjian) as Record<string, unknown>
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number' && Number.isFinite(v)) nilaiUjianMap[k] = v
        }
      } catch {
        // abaikan JSON korup
      }
    }

    // Agregasi nilai ujian & per TP untuk tiap siswa (sama persis dengan HasilUjianSection)
    type AggSiswa = {
      totalNilai: number
      jumlahUjian: number
      tanggalAkhir: string
      musyrifNama: string
      musyrifNik: string
      tpMap: Map<string, { teks: string; urutan: number; sum: number; count: number }>
    }
    const aggPerSiswa = new Map<string, AggSiswa>()
    const siswaTanpaHalaqohMap = new Map<
      string,
      { id: string; nis: string; nama: string; kelas: string; programNama: string }
    >()

    for (const u of ujianRows) {
      let agg = aggPerSiswa.get(u.siswaId)
      if (!agg) {
        agg = {
          totalNilai: 0,
          jumlahUjian: 0,
          tanggalAkhir: u.tanggal,
          musyrifNama: u.musyrif?.namaLengkap ?? '',
          musyrifNik: u.musyrif?.nik ?? '',
          tpMap: new Map(),
        }
        aggPerSiswa.set(u.siswaId, agg)
      }
      agg.totalNilai += u.nilai
      agg.jumlahUjian += 1
      if (u.tanggal > agg.tanggalAkhir) {
        agg.tanggalAkhir = u.tanggal
        if (u.musyrif?.namaLengkap) {
          agg.musyrifNama = u.musyrif.namaLengkap
          agg.musyrifNik = u.musyrif.nik ?? ''
        }
      }
      for (const n of u.nilaiTp) {
        const cur = agg.tpMap.get(n.tpId)
        if (cur) {
          cur.sum += n.nilai
          cur.count += 1
        } else {
          agg.tpMap.set(n.tpId, {
            teks: n.tp.teks,
            urutan: n.tp.urutan,
            sum: n.nilai,
            count: 1,
          })
        }
      }
      if (!u.siswa.halaqohId && !siswaTanpaHalaqohMap.has(u.siswa.id)) {
        siswaTanpaHalaqohMap.set(u.siswa.id, {
          id: u.siswa.id,
          nis: u.siswa.nis,
          nama: u.siswa.nama,
          kelas: u.siswa.kelas,
          programNama: u.siswa.program?.nama ?? '',
        })
      }
    }

    const bentukSiswa = (
      s: { id: string; nis: string; nama: string; kelas: string; programNama: string },
      halaqohNama: string,
      fallbackMusyrifNama: string,
      fallbackMusyrifNik: string
    ): BackupRaportSiswa => {
      const agg = aggPerSiswa.get(s.id)
      const rows = agg
        ? [...agg.tpMap.values()]
            .sort((a, b) => a.urutan - b.urutan)
            .map((t) => ({ kompetensi: t.teks, nilai: t.sum / t.count }))
        : []
      const rataTotal = agg && agg.jumlahUjian > 0 ? Math.round(agg.totalNilai / agg.jumlahUjian) : 0
      const nilaiUjian = Object.prototype.hasOwnProperty.call(nilaiUjianMap, s.id)
        ? nilaiUjianMap[s.id]
        : null
      const sudahDinilai = rows.length > 0 || nilaiUjian !== null

      return {
        siswaId: s.id,
        nis: s.nis,
        nama: s.nama,
        kelas: s.kelas,
        program: s.programNama,
        halaqohNama,
        musyrifNama: agg?.musyrifNama || fallbackMusyrifNama,
        musyrifNik: agg?.musyrifNik || fallbackMusyrifNik,
        rows,
        rataTotal,
        nilaiUjian,
        catatan: catatanMap.get(s.id) ?? '',
        tanggalUjianAkhir: agg?.tanggalAkhir ?? '',
        sudahDinilai,
      }
    }

    const halaqohList: BackupRaportHalaqoh[] = halaqohRows.map((h) => {
      const musyrifUtama = h.musyrif[0]?.musyrif
      const musyrifNama =
        h.musyrif
          .map((hm) => hm.musyrif.namaLengkap)
          .filter(Boolean)
          .join(', ') || '-'
      const musyrifNik = musyrifUtama?.nik ?? ''

      const siswa: BackupRaportSiswa[] = h.siswa.map((s) =>
        bentukSiswa(
          {
            id: s.id,
            nis: s.nis,
            nama: s.nama,
            kelas: s.kelas,
            programNama: s.program?.nama || h.program?.nama || '',
          },
          h.nama,
          musyrifUtama?.namaLengkap ?? '',
          musyrifNik
        )
      )

      const siswaDinilai = siswa.filter((s) => s.sudahDinilai).length

      return {
        id: h.id,
        kode: h.kode,
        nama: h.nama,
        programNama: h.program?.nama ?? '',
        musyrifNama,
        musyrifNik,
        totalSiswa: siswa.length,
        siswaDinilai,
        siswa,
      }
    })

    // Sertakan siswa yang punya nilai ujian tapi belum tergabung halaqoh agar tak ada yang terlewat
    if (siswaTanpaHalaqohMap.size > 0) {
      const siswaLepas = [...siswaTanpaHalaqohMap.values()]
        .sort((a, b) => a.nama.localeCompare(b.nama))
        .map((s) => bentukSiswa(s, 'Tanpa Halaqoh', '', ''))
      halaqohList.push({
        id: '__tanpa-halaqoh__',
        kode: '-',
        nama: 'Tanpa Halaqoh',
        programNama: '-',
        musyrifNama: '-',
        musyrifNik: '',
        totalSiswa: siswaLepas.length,
        siswaDinilai: siswaLepas.filter((s) => s.sudahDinilai).length,
        siswa: siswaLepas,
      })
    }

    const totalSiswa = halaqohList.reduce((acc, h) => acc + h.totalSiswa, 0)
    const totalSiswaDinilai = halaqohList.reduce((acc, h) => acc + h.siswaDinilai, 0)

    return NextResponse.json({
      tahunAjaran,
      semester,
      config: {
        kota: settingMap.get(KOP_KEYS.kota) ?? '',
        kop1: settingMap.get(KOP_KEYS.kop1) ?? '',
        kop2: settingMap.get(KOP_KEYS.kop2) ?? '',
        kopProgram: settingMap.get(KOP_KEYS.kopProgram) ?? '',
        kopAlamat: settingMap.get(KOP_KEYS.kopAlamat) ?? '',
      },
      totalHalaqoh: halaqohList.length,
      totalSiswa,
      totalSiswaDinilai,
      halaqoh: halaqohList,
    })
  } catch (e) {
    console.error('[ujian/backup-raport GET]', e)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}
