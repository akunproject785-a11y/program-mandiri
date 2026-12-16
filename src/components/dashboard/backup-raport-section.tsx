'use client'

/**
 * Menu Backup Raport (khusus admin, berada di dalam menu Ujian).
 * Memungkinkan admin mengunduh cadangan raport seluruh halaqoh maupun per halaqoh:
 *  - Download ZIP: arsip terstruktur per folder halaqoh (berkas HTML offline per siswa
 *    + berkas gabungan siap cetak per halaqoh & semua halaqoh);
 *  - Cetak / Simpan PDF: pratinjau gabungan multi-siswa lalu cetak/simpan PDF;
 *  - Download Excel (.xlsx): cadangan rekap nilai TP, Nilai Ujian, rata-rata,
 *    predikat, dan catatan untuk semua halaqoh.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { api } from '@/lib/client'
import { labelTahunAjaran } from '@/lib/format'
import {
  htmlRaportBaru,
  htmlRaportBatch,
  predikatDari,
  type OpsiRaport,
} from '@/lib/raport'
import { buatZip, type ZipEntryInput } from '@/lib/zip'
import type { BackupRaportData, BackupRaportHalaqoh, BackupRaportSiswa } from '@/lib/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { EmptyState, LoadingBlock } from '@/components/dashboard/ui-helpers'

const KETUA_PROGRAM = { nama: 'M. Ridwan S., S.Pd., M.Pd., C.LQ., C.PQT.', nip: '1032200201' }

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

/** Bersihkan nama untuk dipakai sebagai nama folder/berkas aman lintas OS. */
function amanNamaBerkas(teks: string): string {
  return (
    String(teks ?? '')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 60) || 'Tanpa_Nama'
  )
}

function unduhBlob(blob: Blob, namaFile: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = namaFile
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

interface AsetRaport {
  logo: string | null
  watermark: string | null
  kopKemenag: string | null
  kopOemah: string | null
  coverLogo: string | null
  kopBanner: string | null
  ttdKetua: string | null
}

const ASET_KOSONG: AsetRaport = {
  logo: null,
  watermark: null,
  kopKemenag: null,
  kopOemah: null,
  coverLogo: null,
  kopBanner: null,
  ttdKetua: null,
}

export default function BackupRaportSection({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<BackupRaportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [localRefresh, setLocalRefresh] = useState(0)
  const [aset, setAset] = useState<AsetRaport>(ASET_KOSONG)
  const [asetSiap, setAsetSiap] = useState(false)

  const [hanyaDinilai, setHanyaDinilai] = useState(true)
  const [cari, setCari] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [sibuk, setSibuk] = useState<string | null>(null)

  const [pratinjau, setPratinjau] = useState<{ judul: string; deskripsi: string; html: string } | null>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)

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

  // Muat seluruh aset gambar raport sebagai data URI agar berkas backup HTML/ZIP
  // dapat dibuka & dicetak 100% offline tanpa ketergantungan server.
  useEffect(() => {
    let mounted = true
    Promise.all([
      bacaDataUri('/logo.png'),
      bacaDataUri('/images/watermark-raport.png'),
      bacaDataUri('/images/kop-kemenag.png'),
      bacaDataUri('/images/kop-oemah.png'),
      bacaDataUri('/images/cover-logo-gabungan.png'),
      bacaDataUri('/assets/aistudio/Screenshot_2026-12-10_081553_247ac3a2.png'),
      bacaDataUri('/assets/aistudio/ttd_f99eaa72.jpeg'),
    ]).then(([logo, watermark, kopKemenag, kopOemah, coverLogo, kopBanner, ttdKetua]) => {
      if (!mounted) return
      setAset({ logo, watermark, kopKemenag, kopOemah, coverLogo, kopBanner, ttdKetua })
      setAsetSiap(true)
    })
    return () => {
      mounted = false
    }
  }, [])

  const urlPratinjau = useMemo(
    () => (pratinjau ? URL.createObjectURL(new Blob([pratinjau.html], { type: 'text/html' })) : ''),
    [pratinjau]
  )
  useEffect(() => () => { if (urlPratinjau) URL.revokeObjectURL(urlPratinjau) }, [urlPratinjau])

  const muatUlang = () => {
    setLoading(true)
    setError(null)
    setLocalRefresh((n) => n + 1)
  }

  const tanggalHariIni = () =>
    new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)

  const buatOpsiRaport = (s: BackupRaportSiswa, d: BackupRaportData): OpsiRaport => {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    return {
      nis: s.nis,
      nama: s.nama,
      kelas: s.kelas,
      program: s.program,
      halaqoh: s.halaqohNama,
      musyrif: s.musyrifNama,
      musyrifNik: s.musyrifNik,
      ta: d.tahunAjaran,
      semesterTa: d.semester,
      tanggalCetak: tanggalHariIni(),
      tanggalUjianAkhir: s.tanggalUjianAkhir,
      rows: s.rows,
      rataTotal: s.rataTotal,
      nilaiUjian: s.nilaiUjian,
      catatan: s.catatan,
      kota: d.config.kota,
      ketuaNama: KETUA_PROGRAM.nama,
      ketuaNip: KETUA_PROGRAM.nip,
      kop1: d.config.kop1,
      kop2: d.config.kop2,
      kopProgram: d.config.kopProgram,
      kopAlamat: d.config.kopAlamat,
      logo: aset.logo,
      watermark: aset.watermark,
      logoKemenag: aset.kopKemenag,
      logoKanan: aset.kopOemah,
      logoCover: aset.coverLogo,
      kopBanner:
        aset.kopBanner ||
        (origin ? `${origin}/assets/aistudio/Screenshot_2026-12-10_081553_247ac3a2.png` : null),
      ttdKetua:
        aset.ttdKetua ||
        (origin ? `${origin}/assets/aistudio/ttd_f99eaa72.jpeg` : null),
    }
  }

  const ambilSiswa = (h: BackupRaportHalaqoh) =>
    hanyaDinilai ? h.siswa.filter((s) => s.sudahDinilai) : h.siswa

  const halaqohTersaring = useMemo(() => {
    if (!data) return []
    const q = cari.trim().toLowerCase()
    if (!q) return data.halaqoh
    return data.halaqoh.filter(
      (h) =>
        h.nama.toLowerCase().includes(q) ||
        h.musyrifNama.toLowerCase().includes(q) ||
        h.programNama.toLowerCase().includes(q) ||
        h.siswa.some((s) => s.nama.toLowerCase().includes(q))
    )
  }, [data, cari])

  const totalTerpilih = useMemo(() => {
    if (!data) return 0
    return data.halaqoh.reduce(
      (sum, h) => sum + (hanyaDinilai ? h.siswaDinilai : h.totalSiswa),
      0
    )
  }, [data, hanyaDinilai])

  const suffixPeriode = (d: BackupRaportData) =>
    `${amanNamaBerkas(d.tahunAjaran)}${d.semester ? `_Sem${d.semester}` : ''}`

  /** Unduh arsip ZIP semua halaqoh (terkelompok per folder halaqoh + file gabungan siap cetak). */
  const downloadZipSemua = () => {
    if (!data) return
    const entries: ZipEntryInput[] = []
    const semuaOpsi: OpsiRaport[] = []

    for (const h of data.halaqoh) {
      const daftar = ambilSiswa(h)
      if (daftar.length === 0) continue
      const folder = amanNamaBerkas(h.nama)
      const opsiHalaqoh: OpsiRaport[] = []

      daftar.forEach((s, idx) => {
        const opsi = buatOpsiRaport(s, data)
        opsiHalaqoh.push(opsi)
        semuaOpsi.push(opsi)
        const no = String(idx + 1).padStart(2, '0')
        const namaBerkas = `${no}_${amanNamaBerkas(s.nama)}_${amanNamaBerkas(s.nis || 'NIS')}.html`
        entries.push({
          name: `${folder}/${namaBerkas}`,
          content: htmlRaportBaru(opsi),
        })
      })

      entries.push({
        name: `${folder}/00_Gabungan_${folder}.html`,
        content: htmlRaportBatch(opsiHalaqoh, `Backup Raport ${h.nama}`),
      })
    }

    if (semuaOpsi.length === 0) {
      toast.error('Tidak ada data raport siswa yang siap di-backup')
      return
    }

    setSibuk('zip-semua')
    try {
      entries.unshift({
        name: `00_Gabungan_Semua_Halaqoh_${suffixPeriode(data)}.html`,
        content: htmlRaportBatch(
          semuaOpsi,
          `Backup Raport Semua Halaqoh — ${labelTahunAjaran(data.tahunAjaran)}`
        ),
      })
      const blob = buatZip(entries)
      unduhBlob(blob, `Backup_Raport_Semua_Halaqoh_${suffixPeriode(data)}.zip`)
      toast.success(`Backup ZIP berhasil diunduh (${semuaOpsi.length} raport siswa)`)
    } finally {
      setSibuk(null)
    }
  }

  /** Unduh arsip ZIP untuk satu halaqoh. */
  const downloadZipHalaqoh = (h: BackupRaportHalaqoh) => {
    if (!data) return
    const daftar = ambilSiswa(h)
    if (daftar.length === 0) {
      toast.error(`Belum ada siswa yang dapat di-backup pada ${h.nama}`)
      return
    }
    setSibuk(`zip-${h.id}`)
    try {
      const folder = amanNamaBerkas(h.nama)
      const opsiList = daftar.map((s) => buatOpsiRaport(s, data))
      const entries: ZipEntryInput[] = [
        {
          name: `00_Gabungan_${folder}.html`,
          content: htmlRaportBatch(opsiList, `Backup Raport ${h.nama}`),
        },
        ...daftar.map((s, idx) => ({
          name: `${String(idx + 1).padStart(2, '0')}_${amanNamaBerkas(s.nama)}_${amanNamaBerkas(s.nis || 'NIS')}.html`,
          content: htmlRaportBaru(opsiList[idx]),
        })),
      ]
      const blob = buatZip(entries)
      unduhBlob(blob, `Backup_Raport_${folder}_${suffixPeriode(data)}.zip`)
      toast.success(`Backup ZIP ${h.nama} diunduh (${daftar.length} siswa)`)
    } finally {
      setSibuk(null)
    }
  }

  /** Unduh 1 file HTML gabungan siap buka offline & cetak untuk satu halaqoh. */
  const downloadHtmlHalaqoh = (h: BackupRaportHalaqoh) => {
    if (!data) return
    const daftar = ambilSiswa(h)
    if (daftar.length === 0) {
      toast.error(`Belum ada siswa yang dapat di-backup pada ${h.nama}`)
      return
    }
    const opsiList = daftar.map((s) => buatOpsiRaport(s, data))
    const html = htmlRaportBatch(opsiList, `Raport ${h.nama} — ${labelTahunAjaran(data.tahunAjaran)}`)
    unduhBlob(
      new Blob([html], { type: 'text/html;charset=utf-8' }),
      `Raport_${amanNamaBerkas(h.nama)}_${suffixPeriode(data)}.html`
    )
    toast.success(`File raport ${h.nama} diunduh (${daftar.length} siswa)`)
  }

  /** Buka pratinjau cetak / simpan PDF untuk semua halaqoh. */
  const bukaCetakSemua = () => {
    if (!data) return
    const opsiList: OpsiRaport[] = []
    for (const h of data.halaqoh) {
      for (const s of ambilSiswa(h)) {
        opsiList.push(buatOpsiRaport(s, data))
      }
    }
    if (opsiList.length === 0) {
      toast.error('Tidak ada raport siswa untuk dicetak')
      return
    }
    setPratinjau({
      judul: `Backup Raport Semua Halaqoh (${opsiList.length} Siswa)`,
      deskripsi: `${labelTahunAjaran(data.tahunAjaran)}${data.semester ? ` • Semester ${data.semester}` : ''} — Tekan Cetak lalu pilih "Save as PDF" untuk menyimpan seluruh raport sebagai 1 berkas PDF.`,
      html: htmlRaportBatch(
        opsiList,
        `Backup Raport Semua Halaqoh — ${labelTahunAjaran(data.tahunAjaran)}`
      ),
    })
  }

  /** Buka pratinjau cetak / simpan PDF untuk satu halaqoh. */
  const bukaCetakHalaqoh = (h: BackupRaportHalaqoh) => {
    if (!data) return
    const daftar = ambilSiswa(h)
    if (daftar.length === 0) {
      toast.error(`Belum ada raport siswa pada ${h.nama}`)
      return
    }
    const opsiList = daftar.map((s) => buatOpsiRaport(s, data))
    setPratinjau({
      judul: `Raport ${h.nama} (${daftar.length} Siswa)`,
      deskripsi: `Musyrif: ${h.musyrifNama} — Tekan Cetak lalu pilih "Save as PDF" untuk menyimpan raport halaqoh ini.`,
      html: htmlRaportBatch(opsiList, `Raport ${h.nama}`),
    })
  }

  /** Buka pratinjau cetak untuk satu siswa. */
  const bukaCetakSiswa = (s: BackupRaportSiswa) => {
    if (!data) return
    setPratinjau({
      judul: `Raport — ${s.nama}`,
      deskripsi: `${s.halaqohNama} • Kelas ${s.kelas || '-'} • NIS ${s.nis || '-'}`,
      html: htmlRaportBaru(buatOpsiRaport(s, data)),
    })
  }

  /** Unduh cadangan rekap nilai semua halaqoh dalam format Excel (.xlsx). */
  const downloadExcelSemua = () => {
    if (!data) return
    const wb = XLSX.utils.book_new()
    const ringkasanRows: Record<string, string | number>[] = []
    const usedSheetNames = new Set<string>(['Ringkasan'])

    const namaSheetUnik = (raw: string): string => {
      const base = raw.replace(/[\\/?*[\]:]+/g, ' ').trim().slice(0, 28) || 'Halaqoh'
      let candidate = base
      let i = 2
      while (usedSheetNames.has(candidate)) {
        candidate = `${base.slice(0, 25)} ${i}`
        i += 1
      }
      usedSheetNames.add(candidate)
      return candidate
    }

    for (const h of data.halaqoh) {
      const daftar = ambilSiswa(h)
      if (daftar.length === 0) continue

      const sheetRows = daftar.map((s, idx) => {
        const nilaiAkhir =
          s.nilaiUjian === null ? s.rataTotal : Number(((s.rataTotal + s.nilaiUjian) / 2).toFixed(2))
        const row: Record<string, string | number> = {
          No: idx + 1,
          Halaqoh: h.nama,
          Musyrif: s.musyrifNama || h.musyrifNama,
          NIS: s.nis,
          Nama: s.nama,
          Kelas: s.kelas,
          Program: s.program,
          'Rata-rata TP': s.rows.length > 0 ? s.rataTotal : '-',
          'Nilai Ujian': s.nilaiUjian === null ? '-' : s.nilaiUjian,
          'Nilai Akhir': s.sudahDinilai ? nilaiAkhir : '-',
          Predikat: s.sudahDinilai ? predikatDari(nilaiAkhir) : '-',
          'Catatan Ustadz/ah': s.catatan,
        }
        ringkasanRows.push(row)
        return row
      })

      const ws = XLSX.utils.json_to_sheet(sheetRows)
      XLSX.utils.book_append_sheet(wb, ws, namaSheetUnik(h.nama))
    }

    if (ringkasanRows.length === 0) {
      toast.error('Tidak ada data raport siswa untuk diekspor ke Excel')
      return
    }

    const wsRingkasan = XLSX.utils.json_to_sheet(ringkasanRows)
    // Tempatkan sheet Ringkasan di paling depan
    wb.SheetNames.unshift('Ringkasan')
    wb.Sheets['Ringkasan'] = wsRingkasan

    XLSX.writeFile(wb, `Backup_Rekap_Raport_${suffixPeriode(data)}.xlsx`)
    toast.success(`Backup Excel berhasil diunduh (${ringkasanRows.length} siswa)`)
  }

  return (
    <div className="space-y-5">
      {loading && !data ? (
        <LoadingBlock label="Memuat data backup raport semua halaqoh…" />
      ) : error ? (
        <Card>
          <CardContent className="p-4">
            <EmptyState
              icon={<FolderArchive />}
              title="Gagal memuat data backup raport"
              description={error}
            >
              <Button variant="outline" size="sm" onClick={muatUlang}>
                Coba Lagi
              </Button>
            </EmptyState>
          </CardContent>
        </Card>
      ) : !data?.tahunAjaran ? (
        <Card>
          <CardContent className="p-4">
            <EmptyState
              icon={<FolderArchive />}
              title="Tahun ajaran ujian belum aktif"
              description="Tambahkan dan publikasikan tahun ajaran terlebih dahulu pada tab Rekap & Pengaturan agar backup raport dapat diunduh."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Kartu aksi utama Backup Semua Halaqoh */}
          <Card className="border-primary/20">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <FolderArchive className="h-5 w-5 text-primary" aria-hidden />
                  <CardTitle>Backup Raport Semua Halaqoh</CardTitle>
                  <Badge variant="outline" className="font-normal">
                    {labelTahunAjaran(data.tahunAjaran)}
                    {data.semester ? ` • Semester ${data.semester}` : ''}
                  </Badge>
                </div>
                <CardDescription className="mt-1">
                  Unduh cadangan raport seluruh halaqoh dalam bentuk arsip ZIP offline (terkelompok per folder halaqoh), PDF siap cetak, atau rekap Excel.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={muatUlang}
                disabled={loading}
                className="w-fit shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                Muat ulang
              </Button>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Ringkasan cepat */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xl font-bold tabular-nums">{data.totalHalaqoh}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Total Halaqoh</p>
                </div>
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {data.totalSiswaDinilai}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Siswa Sudah Dinilai</p>
                </div>
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xl font-bold tabular-nums">{data.totalSiswa}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Total Siswa</p>
                </div>
              </div>

              {/* Opsi filter siswa */}
              <div className="flex items-center gap-2 rounded-lg border bg-muted/20 px-3 py-2.5">
                <Checkbox
                  id="backup-hanya-dinilai"
                  checked={hanyaDinilai}
                  onCheckedChange={(v) => setHanyaDinilai(v === true)}
                />
                <label
                  htmlFor="backup-hanya-dinilai"
                  className="cursor-pointer text-sm leading-snug"
                >
                  Hanya sertakan siswa yang sudah memiliki nilai ({data.totalSiswaDinilai} siswa)
                  <span className="block text-xs text-muted-foreground">
                    Nonaktifkan bila ingin mengunduh raport seluruh {data.totalSiswa} siswa termasuk yang nilainya masih kosong.
                  </span>
                </label>
              </div>

              {/* Tombol download semua halaqoh */}
              <div className="flex flex-wrap gap-2.5">
                <Button
                  onClick={downloadZipSemua}
                  disabled={!asetSiap || totalTerpilih === 0 || sibuk !== null}
                >
                  <Archive className="h-4 w-4" aria-hidden />
                  {sibuk === 'zip-semua'
                    ? 'Menyiapkan ZIP…'
                    : `Download ZIP Semua Halaqoh (${totalTerpilih} Raport)`}
                </Button>
                <Button
                  variant="outline"
                  onClick={bukaCetakSemua}
                  disabled={!asetSiap || totalTerpilih === 0 || sibuk !== null}
                >
                  <Printer className="h-4 w-4" aria-hidden />
                  Cetak / Simpan PDF Semua
                </Button>
                <Button
                  variant="outline"
                  onClick={downloadExcelSemua}
                  disabled={totalTerpilih === 0 || sibuk !== null}
                >
                  <FileSpreadsheet className="h-4 w-4" aria-hidden />
                  Download Rekap Excel (.xlsx)
                </Button>
              </div>
              {!asetSiap ? (
                <p className="text-xs text-muted-foreground">
                  Memuat kop, logo, watermark, dan tanda tangan raport untuk arsip offline…
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* Daftar Backup per Halaqoh */}
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Backup per Halaqoh</CardTitle>
                <CardDescription>
                  Unduh atau cetak raport khusus satu halaqoh, atau klik halaqoh untuk melihat daftar siswanya.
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
                  placeholder="Cari halaqoh, musyrif, siswa…"
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </CardHeader>

            <CardContent>
              {halaqohTersaring.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Tidak ada halaqoh yang cocok dengan pencarian.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {halaqohTersaring.map((h) => {
                    const jumlahTarget = hanyaDinilai ? h.siswaDinilai : h.totalSiswa
                    const expanded = expandedId === h.id
                    const siswaList = ambilSiswa(h)

                    return (
                      <div key={h.id} className="rounded-lg border bg-card">
                        <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                          <button
                            type="button"
                            onClick={() => setExpandedId(expanded ? null : h.id)}
                            aria-expanded={expanded}
                            className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
                          >
                            <span className="mt-0.5 text-muted-foreground">
                              {expanded ? (
                                <ChevronUp className="h-4 w-4" aria-hidden />
                              ) : (
                                <ChevronDown className="h-4 w-4" aria-hidden />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-sm font-semibold">{h.nama}</p>
                                {h.programNama ? (
                                  <Badge variant="secondary" className="text-[11px] font-normal">
                                    {h.programNama}
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                Musyrif: {h.musyrifNama} •{' '}
                                <span className="tabular-nums font-medium text-foreground">
                                  {h.siswaDinilai}/{h.totalSiswa}
                                </span>{' '}
                                siswa dinilai
                              </p>
                            </div>
                          </button>

                          <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              onClick={() => bukaCetakHalaqoh(h)}
                              disabled={!asetSiap || jumlahTarget === 0}
                            >
                              <Printer className="h-3.5 w-3.5" aria-hidden />
                              Cetak / PDF
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              onClick={() => downloadHtmlHalaqoh(h)}
                              disabled={!asetSiap || jumlahTarget === 0}
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden />
                              HTML
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              onClick={() => downloadZipHalaqoh(h)}
                              disabled={!asetSiap || jumlahTarget === 0 || sibuk !== null}
                            >
                              <Archive className="h-3.5 w-3.5" aria-hidden />
                              {sibuk === `zip-${h.id}` ? '…' : 'ZIP'}
                            </Button>
                          </div>
                        </div>

                        {expanded ? (
                          <div className="border-t bg-muted/20 px-3.5 py-3">
                            {siswaList.length === 0 ? (
                              <p className="text-xs text-muted-foreground">
                                Belum ada siswa yang memenuhi filter pada halaqoh ini.
                              </p>
                            ) : (
                              <div className="grid gap-1.5 sm:grid-cols-2">
                                {siswaList.map((s) => {
                                  const nilaiAkhir =
                                    s.nilaiUjian === null
                                      ? s.rataTotal
                                      : Math.round(((s.rataTotal + s.nilaiUjian) / 2) * 100) / 100
                                  return (
                                    <div
                                      key={s.siswaId}
                                      className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-1.5 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <p className="truncate font-medium">{s.nama}</p>
                                        <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                                          NIS {s.nis || '-'} • Kelas {s.kelas || '-'}
                                          {s.sudahDinilai
                                            ? ` • Nilai ${nilaiAkhir} (${predikatDari(nilaiAkhir)})`
                                            : ' • Belum dinilai'}
                                        </p>
                                      </div>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 shrink-0 px-2 text-xs"
                                        onClick={() => bukaCetakSiswa(s)}
                                        disabled={!asetSiap}
                                      >
                                        <FileText className="h-3.5 w-3.5" aria-hidden />
                                        Raport
                                      </Button>
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Dialog Pratinjau Cetak / Simpan PDF */}
      <Dialog open={pratinjau !== null} onOpenChange={(v) => !v && setPratinjau(null)}>
        <DialogContent className="flex h-[90vh] max-w-4xl flex-col">
          <DialogHeader>
            <DialogTitle>{pratinjau?.judul}</DialogTitle>
            <DialogDescription>{pratinjau?.deskripsi}</DialogDescription>
          </DialogHeader>
          <iframe
            ref={iframeRef}
            title="Pratinjau backup raport"
            src={urlPratinjau}
            className="min-h-0 w-full flex-1 rounded-md border bg-white"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPratinjau(null)}>
              Tutup
            </Button>
            <Button onClick={() => iframeRef.current?.contentWindow?.print()}>
              <Printer className="h-4 w-4" aria-hidden />
              Cetak / Simpan PDF
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
