'use client'

/**
 * Tab Pararel Nilai (khusus admin di menu Ujian).
 * Mengurutkan peringkat nilai siswa mulai dari tertinggi secara PARAREL berdasarkan
 * Program Kelas (lintas seluruh halaqoh dalam program kelas tersebut, bukan per halaqoh),
 * lengkap dengan cetak daftar pararel dan export Excel.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Award,
  FileSpreadsheet,
  Medal,
  Printer,
  RotateCcw,
  Search,
  Trophy,
} from 'lucide-react'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { api } from '@/lib/client'
import { formatTanggalIndo, labelTahunAjaran } from '@/lib/format'
import {
  formatNilai2,
  htmlSertifikat,
  predikatDari,
  SERTIFIKAT_BG_ANABA_URL,
  SERTIFIKAT_BG_TAHFIDZ_ZIYADAH_URL,
  SERTIFIKAT_BG_TAHSIN_TILAWAH_URL,
  SERTIFIKAT_BG_URL,
  temaSertifikatDariProgram,
} from '@/lib/raport'
import type { BackupRaportData, BackupRaportSiswa } from '@/lib/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { EmptyState, LoadingBlock } from '@/components/dashboard/ui-helpers'

interface PararelRow {
  peringkat: number
  siswaId: string
  nis: string
  nama: string
  kelas: string
  program: string
  halaqohNama: string
  musyrifNama: string
  rataTp: number | null
  nilaiUjian: number | null
  nilaiAkhir: number
  predikat: string
}

const JUMLAH_SERTIFIKAT_PARAREL = 3

function bacaDataUri(url: string): Promise<string | null> {
  return fetch(url)
    .then((r) => (r.ok ? r.blob() : null))
    .then(
      (b) =>
        b &&
        new Promise<string | null>((res) => {
          const rd = new FileReader()
          rd.onload = () => res(typeof rd.result === 'string' ? rd.result : null)
          rd.onerror = () => res(null)
          rd.readAsDataURL(b)
        })
    )
    .catch(() => null)
}

function escHtml(t: string): string {
  return String(t ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-amber-100 px-1.5 text-xs font-bold text-amber-800 tabular-nums dark:bg-amber-950 dark:text-amber-300">
        1
      </span>
    )
  }
  if (rank === 2) {
    return (
      <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-slate-200 px-1.5 text-xs font-bold text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
        2
      </span>
    )
  }
  if (rank === 3) {
    return (
      <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-orange-100 px-1.5 text-xs font-bold text-orange-800 tabular-nums dark:bg-orange-950 dark:text-orange-300">
        3
      </span>
    )
  }
  return (
    <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-muted px-1.5 text-xs font-semibold text-muted-foreground tabular-nums">
      {rank}
    </span>
  )
}

function hitungPararelPerProgram(data: BackupRaportData | null): Map<string, PararelRow[]> {
  const hasil = new Map<string, PararelRow[]>()
  if (!data) return hasil

  // Deduplikasi siswa secara global agar setiap siswa hanya muncul 1× di program kelasnya
  const siswaUnik = new Map<string, BackupRaportSiswa>()
  for (const h of data.halaqoh) {
    for (const s of h.siswa) {
      if (!siswaUnik.has(s.siswaId)) {
        siswaUnik.set(s.siswaId, s)
      }
    }
  }

  const grup = new Map<string, Omit<PararelRow, 'peringkat'>[]>()

  for (const s of siswaUnik.values()) {
    const rataTp =
      s.rows.length > 0
        ? s.rows.reduce((sum, r) => sum + r.nilai, 0) / s.rows.length
        : null
    const adaTp = rataTp !== null
    const adaUjian = s.nilaiUjian !== null
    if (!adaTp && !adaUjian) continue

    const nilaiAkhir =
      adaTp && adaUjian
        ? (rataTp + (s.nilaiUjian as number)) / 2
        : adaTp
          ? rataTp
          : (s.nilaiUjian as number)

    const program = s.program || 'Tanpa Program'
    const list = grup.get(program) ?? []
    list.push({
      siswaId: s.siswaId,
      nis: s.nis,
      nama: s.nama,
      kelas: s.kelas,
      program,
      halaqohNama: s.halaqohNama,
      musyrifNama: s.musyrifNama,
      rataTp,
      nilaiUjian: s.nilaiUjian,
      nilaiAkhir,
      predikat: predikatDari(nilaiAkhir),
    })
    grup.set(program, list)
  }

  const programSorted = [...grup.keys()].sort((a, b) => a.localeCompare(b))
  for (const prog of programSorted) {
    const list = grup.get(prog) ?? []
    list.sort(
      (a, b) =>
        b.nilaiAkhir - a.nilaiAkhir ||
        (b.nilaiUjian ?? -1) - (a.nilaiUjian ?? -1) ||
        (b.rataTp ?? -1) - (a.rataTp ?? -1) ||
        a.nama.localeCompare(b.nama)
    )
    hasil.set(
      prog,
      list.map((item, idx) => ({
        ...item,
        peringkat: idx + 1,
      }))
    )
  }

  return hasil
}

function htmlCetakPararel(
  program: string,
  rows: PararelRow[],
  tahunAjaran: string,
  semester: number | null
): string {
  const tr = rows
    .map(
      (r) => `<tr>
      <td style="text-align:center;font-weight:bold">${r.peringkat}</td>
      <td style="text-align:center">${escHtml(r.nis || '-')}</td>
      <td>${escHtml(r.nama)}</td>
      <td style="text-align:center">${escHtml(r.kelas || '-')}</td>
      <td>${escHtml(r.halaqohNama || '-')}</td>
      <td>${escHtml(r.musyrifNama || '-')}</td>
      <td style="text-align:center">${r.rataTp !== null ? escHtml(formatNilai2(r.rataTp)) : '-'}</td>
      <td style="text-align:center">${r.nilaiUjian !== null ? escHtml(formatNilai2(r.nilaiUjian)) : '-'}</td>
      <td style="text-align:center;font-weight:bold">${escHtml(formatNilai2(r.nilaiAkhir))}</td>
      <td style="text-align:center">${escHtml(r.predikat)}</td>
    </tr>`
    )
    .join('')

  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">
<title>Pararel Nilai — ${escHtml(program)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Times New Roman', Georgia, serif; color: #111; padding: 8px; }
  h1 { text-align: center; font-size: 16px; margin-bottom: 4px; text-transform: uppercase; }
  p.sub { text-align: center; font-size: 13px; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
  th, td { border: 1px solid #333; padding: 5px 7px; vertical-align: middle; }
  th { background: #f3f4f6; text-align: center; font-weight: bold; }
</style>
</head><body>
  <h1>Daftar Pararel Nilai — Program ${escHtml(program)}</h1>
  <p class="sub">${escHtml(labelTahunAjaran(tahunAjaran))}${semester ? ` • Semester ${semester}` : ''} • Total ${rows.length} Siswa</p>
  <table>
    <thead>
      <tr>
        <th style="width:48px">Rank</th>
        <th style="width:82px">NIS</th>
        <th>Nama Siswa</th>
        <th style="width:60px">Kelas</th>
        <th>Halaqoh</th>
        <th>Musyrif / Musyrifah</th>
        <th style="width:74px">Rata TP</th>
        <th style="width:74px">Nilai Ujian</th>
        <th style="width:78px">Nilai Akhir</th>
        <th style="width:98px">Predikat</th>
      </tr>
    </thead>
    <tbody>${tr}</tbody>
  </table>
</body></html>`
}

export default function PararelNilaiSection({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<BackupRaportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [localRefresh, setLocalRefresh] = useState(0)

  const [programAktif, setProgramAktif] = useState<string>('')
  const [cari, setCari] = useState('')
  const [sertifikatBg, setSertifikatBg] = useState<string | null>(null)
  const [sertifikatBgAnaba, setSertifikatBgAnaba] = useState<string | null>(null)
  const [sertifikatBgTahsin, setSertifikatBgTahsin] = useState<string | null>(null)
  const [sertifikatBgZiyadah, setSertifikatBgZiyadah] = useState<string | null>(null)
  const [cetakHtml, setCetakHtml] = useState<{ judul: string; html: string } | null>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    let mounted = true
    Promise.all([
      bacaDataUri(SERTIFIKAT_BG_URL),
      bacaDataUri(SERTIFIKAT_BG_ANABA_URL),
      bacaDataUri(SERTIFIKAT_BG_TAHSIN_TILAWAH_URL),
      bacaDataUri(SERTIFIKAT_BG_TAHFIDZ_ZIYADAH_URL),
    ]).then(([bg, bgAnaba, bgTahsin, bgZiyadah]) => {
      if (mounted) {
        setSertifikatBg(bg)
        setSertifikatBgAnaba(bgAnaba)
        setSertifikatBgTahsin(bgTahsin)
        setSertifikatBgZiyadah(bgZiyadah)
      }
    })
    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    let mounted = true
    api<BackupRaportData>('/api/ujian/backup-raport')
      .then((res) => {
        if (mounted) {
          setData(res)
          setError(null)
        }
      })
      .catch((err: Error) => {
        if (mounted) setError(err.message)
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [refreshKey, localRefresh])

  const urlCetak = useMemo(
    () => (cetakHtml ? URL.createObjectURL(new Blob([cetakHtml.html], { type: 'text/html' })) : ''),
    [cetakHtml]
  )
  useEffect(() => () => { if (urlCetak) URL.revokeObjectURL(urlCetak) }, [urlCetak])

  const muatUlang = () => {
    setLoading(true)
    setError(null)
    setLocalRefresh((n) => n + 1)
  }

  const pararelMap = useMemo(() => hitungPararelPerProgram(data), [data])
  const daftarProgram = useMemo(() => [...pararelMap.keys()], [pararelMap])

  const programTerpilih =
    programAktif && pararelMap.has(programAktif) ? programAktif : (daftarProgram[0] ?? '')

  const rowsProgram = useMemo(
    () => (programTerpilih ? (pararelMap.get(programTerpilih) ?? []) : []),
    [pararelMap, programTerpilih]
  )

  const rowsTersaring = useMemo(() => {
    const q = cari.trim().toLowerCase()
    if (!q) return rowsProgram
    return rowsProgram.filter(
      (r) =>
        r.nama.toLowerCase().includes(q) ||
        r.nis.toLowerCase().includes(q) ||
        r.kelas.toLowerCase().includes(q) ||
        r.halaqohNama.toLowerCase().includes(q) ||
        r.musyrifNama.toLowerCase().includes(q)
    )
  }, [rowsProgram, cari])

  const exportExcelSemuaProgram = () => {
    if (!data || daftarProgram.length === 0) {
      toast.error('Belum ada data pararel nilai untuk diekspor')
      return
    }
    const wb = XLSX.utils.book_new()
    const usedNames = new Set<string>()
    const sheetNameUnik = (raw: string) => {
      const base = raw.replace(/[\\/?*[\]:]+/g, ' ').trim().slice(0, 28) || 'Program'
      let name = base
      let i = 2
      while (usedNames.has(name)) {
        name = `${base.slice(0, 25)} ${i}`
        i += 1
      }
      usedNames.add(name)
      return name
    }

    let totalSiswa = 0
    for (const prog of daftarProgram) {
      const rows = pararelMap.get(prog) ?? []
      if (rows.length === 0) continue
      totalSiswa += rows.length
      const sheetRows = rows.map((r) => ({
        'Peringkat Pararel': r.peringkat,
        NIS: r.nis || '-',
        'Nama Siswa': r.nama,
        Kelas: r.kelas || '-',
        'Program Kelas': r.program,
        Halaqoh: r.halaqohNama || '-',
        Musyrif: r.musyrifNama || '-',
        'Rata-rata TP': r.rataTp !== null ? Number(r.rataTp.toFixed(2)) : '-',
        'Nilai Ujian': r.nilaiUjian !== null ? r.nilaiUjian : '-',
        'Nilai Akhir': Number(r.nilaiAkhir.toFixed(2)),
        Predikat: r.predikat,
      }))
      const ws = XLSX.utils.json_to_sheet(sheetRows)
      XLSX.utils.book_append_sheet(wb, ws, sheetNameUnik(prog))
    }

    const taClean = data.tahunAjaran.replace(/[\\/:*?"<>|]+/g, '_')
    XLSX.writeFile(wb, `Pararel_Nilai_Per_Program_${taClean}.xlsx`)
    toast.success(`Pararel nilai ${daftarProgram.length} program (${totalSiswa} siswa) diekspor`)
  }

  const bukaCetakProgram = () => {
    if (!data || !programTerpilih || rowsProgram.length === 0) return
    setCetakHtml({
      judul: `Pararel Nilai — Program ${programTerpilih}`,
      html: htmlCetakPararel(programTerpilih, rowsProgram, data.tahunAjaran, data.semester),
    })
  }

  const bukaSertifikat = (r: PararelRow) => {
    if (r.peringkat > JUMLAH_SERTIFIKAT_PARAREL) return
    const hariIniIso = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const tanggalBulan = formatTanggalIndo(hariIniIso).replace(/\s+\d{4}$/, '')
    const tema = temaSertifikatDariProgram(r.program)
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const bgTemplate =
      tema === 'anaba'
        ? sertifikatBgAnaba || (origin ? `${origin}${SERTIFIKAT_BG_ANABA_URL}` : '')
        : tema === 'tahsin-tilawah'
          ? sertifikatBgTahsin || (origin ? `${origin}${SERTIFIKAT_BG_TAHSIN_TILAWAH_URL}` : '')
          : tema === 'tahfidz-ziyadah'
            ? sertifikatBgZiyadah ||
              (origin ? `${origin}${SERTIFIKAT_BG_TAHFIDZ_ZIYADAH_URL}` : '')
            : sertifikatBg || (origin ? `${origin}${SERTIFIKAT_BG_URL}` : '')
    setCetakHtml({
      judul: `Sertifikat — ${r.nama} (Pararel #${r.peringkat} ${r.program})`,
      html: htmlSertifikat({
        nama: r.nama,
        programKelas: r.program,
        predikat: r.predikat,
        tanggalBulan,
        bgTemplate,
      }),
    })
  }

  if (loading && !data) return <LoadingBlock label="Menghitung peringkat pararel per program kelas…" />

  if (error) {
    return (
      <Card>
        <CardContent className="p-4">
          <EmptyState icon={<Trophy />} title="Gagal memuat pararel nilai" description={error}>
            <Button variant="outline" size="sm" onClick={muatUlang}>
              Coba Lagi
            </Button>
          </EmptyState>
        </CardContent>
      </Card>
    )
  }

  if (!data?.tahunAjaran) {
    return (
      <Card>
        <CardContent className="p-4">
          <EmptyState
            icon={<Trophy />}
            title="Tahun ajaran ujian belum aktif"
            description="Tambahkan dan publikasikan tahun ajaran terlebih dahulu pada tab Rekap & Pengaturan agar pararel nilai tampil di sini."
          />
        </CardContent>
      </Card>
    )
  }

  if (daftarProgram.length === 0) {
    return (
      <Card>
        <CardContent className="p-4">
          <EmptyState
            icon={<Trophy />}
            title="Belum ada nilai siswa"
            description="Pararel nilai per program kelas akan muncul setelah musyrif menginput nilai TP atau Nilai Ujian siswa."
          />
        </CardContent>
      </Card>
    )
  }

  const top3 = rowsProgram.slice(0, 3)

  return (
    <div className="space-y-5">
      {/* Header & Pilih Program Kelas */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" aria-hidden />
              <CardTitle>Pararel Nilai per Program Kelas</CardTitle>
              <Badge variant="outline" className="font-normal">
                {labelTahunAjaran(data.tahunAjaran)}
                {data.semester ? ` • Semester ${data.semester}` : ''}
              </Badge>
            </div>
            <CardDescription className="mt-1">
              Peringkat nilai mulai dari tertinggi secara pararel lintas seluruh halaqoh dalam masing-masing Program Kelas.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={bukaCetakProgram}
              disabled={rowsProgram.length === 0}
            >
              <Printer className="h-4 w-4" aria-hidden />
              Cetak Pararel
            </Button>
            <Button variant="outline" size="sm" onClick={exportExcelSemuaProgram}>
              <FileSpreadsheet className="h-4 w-4" aria-hidden />
              Export Excel
            </Button>
            <Button variant="outline" size="sm" onClick={muatUlang} disabled={loading}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Muat ulang
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Pilihan Program Kelas */}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Pilih Program Kelas:</p>
            <div className="flex flex-wrap gap-2">
              {daftarProgram.map((prog) => {
                const jumlah = pararelMap.get(prog)?.length ?? 0
                const aktif = prog === programTerpilih
                return (
                  <Button
                    key={prog}
                    type="button"
                    size="sm"
                    variant={aktif ? 'default' : 'outline'}
                    onClick={() => setProgramAktif(prog)}
                    className="h-8 text-xs"
                  >
                    {prog}
                    <span
                      className={`ml-1.5 rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                        aktif ? 'bg-primary-foreground/20' : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {jumlah}
                    </span>
                  </Button>
                )
              })}
            </div>
          </div>

          {/* Highlight 3 Besar Pararel Program Terpilih */}
          {top3.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {top3.map((r) => (
                <div
                  key={r.siswaId}
                  className={`rounded-lg border p-3 ${
                    r.peringkat === 1
                      ? 'border-amber-300 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30'
                      : 'bg-muted/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <Medal
                        className={`h-4 w-4 ${
                          r.peringkat === 1
                            ? 'text-amber-500'
                            : r.peringkat === 2
                              ? 'text-slate-500'
                              : 'text-orange-500'
                        }`}
                        aria-hidden
                      />
                      Peringkat {r.peringkat}
                    </span>
                    <span className="text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatNilai2(r.nilaiAkhir)}
                    </span>
                  </div>
                  <p className="mt-1.5 truncate text-sm font-semibold">{r.nama}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    Kelas {r.kelas || '-'} • {r.halaqohNama}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {r.predikat} • Musyrif: {r.musyrifNama || '-'}
                  </p>
                  <div className="mt-2.5 flex justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => bukaSertifikat(r)}
                    >
                      <Award className="h-3.5 w-3.5" aria-hidden />
                      Sertifikat
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Tabel Peringkat Pararel Lengkap */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Peringkat Pararel — {programTerpilih} ({rowsProgram.length} Siswa)
            </CardTitle>
            <CardDescription>
              Diurutkan dari nilai akhir tertinggi ke terendah lintas semua halaqoh di program ini.
            </CardDescription>
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="Cari siswa, halaqoh, kelas…"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {rowsTersaring.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Tidak ada siswa yang cocok dengan pencarian.
            </p>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20 text-center">Pararel</TableHead>
                      <TableHead>Siswa</TableHead>
                      <TableHead>Halaqoh &amp; Musyrif</TableHead>
                      <TableHead className="text-center">Rata TP</TableHead>
                      <TableHead className="text-center">Nilai Ujian</TableHead>
                      <TableHead className="text-center">Nilai Akhir</TableHead>
                      <TableHead className="text-center">Predikat</TableHead>
                      <TableHead className="text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rowsTersaring.map((r) => (
                      <TableRow key={r.siswaId}>
                        <TableCell className="text-center">
                          <RankBadge rank={r.peringkat} />
                        </TableCell>
                        <TableCell>
                          <p className="text-sm font-medium">{r.nama}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            NIS {r.nis || '-'} • Kelas {r.kelas || '-'}
                          </p>
                        </TableCell>
                        <TableCell>
                          <p className="text-xs font-medium">{r.halaqohNama || '-'}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {r.musyrifNama || '-'}
                          </p>
                        </TableCell>
                        <TableCell className="text-center text-xs tabular-nums">
                          {r.rataTp !== null ? formatNilai2(r.rataTp) : '—'}
                        </TableCell>
                        <TableCell className="text-center text-xs tabular-nums">
                          {r.nilaiUjian !== null ? formatNilai2(r.nilaiUjian) : '—'}
                        </TableCell>
                        <TableCell className="text-center">
                          <span className="inline-flex rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800 tabular-nums dark:bg-emerald-950 dark:text-emerald-300">
                            {formatNilai2(r.nilaiAkhir)}
                          </span>
                        </TableCell>
                        <TableCell className="text-center text-xs font-medium">
                          {r.predikat}
                        </TableCell>
                        <TableCell className="text-right">
                          {r.peringkat <= JUMLAH_SERTIFIKAT_PARAREL ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => bukaSertifikat(r)}
                            >
                              <Award className="h-3.5 w-3.5" aria-hidden />
                              Sertifikat
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Kartu mobile */}
              <div className="grid gap-2.5 p-4 md:hidden">
                {rowsTersaring.map((r) => (
                  <div
                    key={r.siswaId}
                    className="flex flex-col gap-2 rounded-lg border p-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <RankBadge rank={r.peringkat} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{r.nama}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            Kelas {r.kelas || '-'} • {r.halaqohNama}
                          </p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            TP: {r.rataTp !== null ? formatNilai2(r.rataTp) : '—'} • Ujian:{' '}
                            {r.nilaiUjian !== null ? formatNilai2(r.nilaiUjian) : '—'}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatNilai2(r.nilaiAkhir)}
                        </p>
                        <p className="text-[10px] text-muted-foreground">{r.predikat}</p>
                      </div>
                    </div>
                    {r.peringkat <= JUMLAH_SERTIFIKAT_PARAREL ? (
                      <div className="flex justify-end border-t pt-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => bukaSertifikat(r)}
                        >
                          <Award className="h-3.5 w-3.5" aria-hidden />
                          Sertifikat
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Dialog Cetak Daftar Pararel */}
      <Dialog open={cetakHtml !== null} onOpenChange={(v) => !v && setCetakHtml(null)}>
        <DialogContent className="flex h-[85vh] max-w-4xl flex-col">
          <DialogHeader>
            <DialogTitle>{cetakHtml?.judul}</DialogTitle>
            <DialogDescription>
              Periksa tampilan dokumen, lalu tekan Cetak untuk mencetak atau menyimpan sebagai PDF.
            </DialogDescription>
          </DialogHeader>
          <iframe
            ref={iframeRef}
            title="Pratinjau cetak pararel nilai"
            src={urlCetak}
            className="min-h-0 w-full flex-1 rounded-md border bg-white"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCetakHtml(null)}>
              Tutup
            </Button>
            <Button onClick={() => iframeRef.current?.contentWindow?.print()}>
              <Printer className="h-4 w-4" aria-hidden />
              Cetak
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
