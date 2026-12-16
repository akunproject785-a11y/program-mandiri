'use client'

/**
 * Tab Cek Nilai (khusus admin di menu Ujian).
 * Memungkinkan admin mengecek setiap nilai TP maupun Nilai Ujian seluruh siswa
 * berdasarkan filter Program Kelas maupun Halaqoh, lengkap dengan rincian TP & export Excel.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  FileSpreadsheet,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { api } from '@/lib/client'
import { labelTahunAjaran } from '@/lib/format'
import { formatNilai2, predikatDari } from '@/lib/raport'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { EmptyState, LoadingBlock } from '@/components/dashboard/ui-helpers'

type StatusFilter = 'semua' | 'lengkap' | 'sebagian' | 'belum'

interface SiswaNilaiRow extends BackupRaportSiswa {
  halaqohId: string
  rataTp: number | null
  nilaiAkhir: number | null
  statusLengkap: 'lengkap' | 'sebagian' | 'belum'
}

function hitungNilaiSiswa(s: BackupRaportSiswa, halaqohId: string): SiswaNilaiRow {
  const rataTp =
    s.rows.length > 0
      ? s.rows.reduce((sum, r) => sum + r.nilai, 0) / s.rows.length
      : null
  const adaTp = rataTp !== null
  const adaUjian = s.nilaiUjian !== null

  let nilaiAkhir: number | null = null
  if (adaTp && adaUjian) {
    nilaiAkhir = (rataTp + (s.nilaiUjian as number)) / 2
  } else if (adaTp) {
    nilaiAkhir = rataTp
  } else if (adaUjian) {
    nilaiAkhir = s.nilaiUjian
  }

  const statusLengkap: 'lengkap' | 'sebagian' | 'belum' =
    adaTp && adaUjian ? 'lengkap' : adaTp || adaUjian ? 'sebagian' : 'belum'

  return {
    ...s,
    halaqohId,
    rataTp,
    nilaiAkhir,
    statusLengkap,
  }
}

function NilaiChip({ nilai }: { nilai: number }) {
  const cls =
    nilai >= 80
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
      : nilai >= 60
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
        : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${cls}`}>
      {formatNilai2(nilai)}
    </span>
  )
}

export default function CekNilaiSection({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<BackupRaportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [localRefresh, setLocalRefresh] = useState(0)

  const [programFilter, setProgramFilter] = useState<string>('ALL')
  const [halaqohFilter, setHalaqohFilter] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua')
  const [cari, setCari] = useState('')
  const [detailSiswa, setDetailSiswa] = useState<SiswaNilaiRow | null>(null)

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

  const muatUlang = () => {
    setLoading(true)
    setError(null)
    setLocalRefresh((n) => n + 1)
  }

  // Daftar semua siswa datar dengan perhitungan rata TP & nilai akhir
  const semuaSiswa = useMemo<SiswaNilaiRow[]>(() => {
    if (!data) return []
    const rows: SiswaNilaiRow[] = []
    for (const h of data.halaqoh) {
      for (const s of h.siswa) {
        rows.push(hitungNilaiSiswa(s, h.id))
      }
    }
    return rows.sort(
      (a, b) =>
        a.program.localeCompare(b.program) ||
        a.halaqohNama.localeCompare(b.halaqohNama) ||
        a.nama.localeCompare(b.nama)
    )
  }, [data])

  // Daftar Program Kelas unik untuk dropdown filter
  const daftarProgram = useMemo(() => {
    const set = new Set<string>()
    for (const s of semuaSiswa) {
      if (s.program) set.add(s.program)
    }
    if (data) {
      for (const h of data.halaqoh) {
        if (h.programNama && h.programNama !== '-') set.add(h.programNama)
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [semuaSiswa, data])

  // Daftar Halaqoh untuk dropdown (ikut tersaring jika Program dipilih)
  const daftarHalaqoh = useMemo(() => {
    if (!data) return []
    return data.halaqoh.filter((h) => {
      if (programFilter === 'ALL') return true
      return (
        h.programNama === programFilter ||
        h.siswa.some((s) => s.program === programFilter)
      )
    })
  }, [data, programFilter])

  const handleUbahProgram = (val: string) => {
    setProgramFilter(val)
    if (val !== 'ALL' && halaqohFilter !== 'ALL' && data) {
      const target = data.halaqoh.find((h) => h.id === halaqohFilter)
      const cocok =
        target &&
        (target.programNama === val || target.siswa.some((s) => s.program === val))
      if (!cocok) setHalaqohFilter('ALL')
    }
  }

  const siswaTersaring = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return semuaSiswa.filter((s) => {
      if (programFilter !== 'ALL' && s.program !== programFilter) return false
      if (halaqohFilter !== 'ALL' && s.halaqohId !== halaqohFilter) return false
      if (statusFilter !== 'semua' && s.statusLengkap !== statusFilter) return false
      if (!q) return true
      return (
        s.nama.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q) ||
        s.halaqohNama.toLowerCase().includes(q) ||
        s.musyrifNama.toLowerCase().includes(q) ||
        s.program.toLowerCase().includes(q)
      )
    })
  }, [semuaSiswa, programFilter, halaqohFilter, statusFilter, cari])

  const statistik = useMemo(() => {
    const total = siswaTersaring.length
    let sudahTp = 0
    let sudahUjian = 0
    let lengkap = 0
    let sumAkhir = 0
    let countAkhir = 0

    for (const s of siswaTersaring) {
      if (s.rataTp !== null) sudahTp += 1
      if (s.nilaiUjian !== null) sudahUjian += 1
      if (s.statusLengkap === 'lengkap') lengkap += 1
      if (s.nilaiAkhir !== null) {
        sumAkhir += s.nilaiAkhir
        countAkhir += 1
      }
    }

    return {
      total,
      sudahTp,
      sudahUjian,
      lengkap,
      rataAkhir: countAkhir > 0 ? sumAkhir / countAkhir : null,
    }
  }, [siswaTersaring])

  const exportExcel = () => {
    if (!data || siswaTersaring.length === 0) {
      toast.error('Tidak ada data nilai untuk diekspor')
      return
    }
    const maxTp = siswaTersaring.reduce((m, s) => Math.max(m, s.rows.length), 0)
    const sheetRows = siswaTersaring.map((s, idx) => {
      const row: Record<string, string | number> = {
        No: idx + 1,
        NIS: s.nis || '-',
        Nama: s.nama,
        Kelas: s.kelas || '-',
        'Program Kelas': s.program || '-',
        Halaqoh: s.halaqohNama || '-',
        Musyrif: s.musyrifNama || '-',
      }
      for (let i = 0; i < maxTp; i++) {
        row[`TP${i + 1}`] = s.rows[i] ? Number(s.rows[i].nilai.toFixed(2)) : '-'
      }
      row['Rata-rata TP'] = s.rataTp !== null ? Number(s.rataTp.toFixed(2)) : '-'
      row['Nilai Ujian'] = s.nilaiUjian !== null ? s.nilaiUjian : '-'
      row['Nilai Akhir'] = s.nilaiAkhir !== null ? Number(s.nilaiAkhir.toFixed(2)) : '-'
      row['Predikat'] = s.nilaiAkhir !== null ? predikatDari(s.nilaiAkhir) : '-'
      return row
    })

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.json_to_sheet(sheetRows)
    XLSX.utils.book_append_sheet(wb, ws, 'Cek Nilai')
    const taClean = data.tahunAjaran.replace(/[\\/:*?"<>|]+/g, '_')
    XLSX.writeFile(wb, `Cek_Nilai_${taClean}.xlsx`)
    toast.success(`Data cek nilai diekspor (${siswaTersaring.length} siswa)`)
  }

  if (loading && !data) return <LoadingBlock label="Memuat data nilai TP & ujian siswa…" />

  if (error) {
    return (
      <Card>
        <CardContent className="p-4">
          <EmptyState icon={<ClipboardList />} title="Gagal memuat cek nilai" description={error}>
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
            icon={<ClipboardList />}
            title="Tahun ajaran ujian belum aktif"
            description="Tambahkan dan publikasikan tahun ajaran terlebih dahulu pada tab Rekap & Pengaturan agar admin bisa mengecek nilai TP dan ujian siswa."
          />
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-5">
      {/* Header & Filter */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ClipboardList className="h-5 w-5 text-primary" aria-hidden />
              <CardTitle>Cek Nilai TP &amp; Ujian Siswa</CardTitle>
              <Badge variant="outline" className="font-normal">
                {labelTahunAjaran(data.tahunAjaran)}
                {data.semester ? ` • Semester ${data.semester}` : ''}
              </Badge>
            </div>
            <CardDescription className="mt-1">
              Periksa nilai setiap TP maupun Nilai Ujian siswa berdasarkan Program Kelas atau Halaqoh.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={exportExcel}
              disabled={siswaTersaring.length === 0}
            >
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
          {/* Baris Filter */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Program Kelas</p>
              <Select value={programFilter} onValueChange={handleUbahProgram}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Semua Program Kelas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Program Kelas</SelectItem>
                  {daftarProgram.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Halaqoh</p>
              <Select value={halaqohFilter} onValueChange={setHalaqohFilter}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Semua Halaqoh" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Halaqoh</SelectItem>
                  {daftarHalaqoh.map((h) => (
                    <SelectItem key={h.id} value={h.id}>
                      {h.nama} ({h.siswaDinilai}/{h.totalSiswa})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Status Input</p>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as StatusFilter)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="semua">Semua Status</SelectItem>
                  <SelectItem value="lengkap">Lengkap (TP &amp; Ujian)</SelectItem>
                  <SelectItem value="sebagian">Sebagian (Baru TP / Ujian)</SelectItem>
                  <SelectItem value="belum">Belum Dinilai</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Cari Siswa / Musyrif</p>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Nama, NIS, kelas, musyrif…"
                  className="h-9 pl-8 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Statistik ringkas hasil filter */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xl font-bold tabular-nums">{statistik.total}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Siswa Tampil</p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xl font-bold tabular-nums">
                {statistik.sudahTp}
                <span className="text-sm font-normal text-muted-foreground">/{statistik.total}</span>
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Sudah Nilai TP</p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xl font-bold tabular-nums">
                {statistik.sudahUjian}
                <span className="text-sm font-normal text-muted-foreground">/{statistik.total}</span>
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Sudah Nilai Ujian</p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {statistik.rataAkhir !== null ? formatNilai2(statistik.rataAkhir) : '—'}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Rata-rata Nilai Akhir</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabel Cek Nilai */}
      {siswaTersaring.length === 0 ? (
        <Card>
          <CardContent className="p-4">
            <EmptyState
              icon={<ClipboardList />}
              title="Tidak ada data siswa"
              description="Ubah filter Program Kelas, Halaqoh, atau kata kunci pencarian."
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12 text-center">No</TableHead>
                    <TableHead>Siswa</TableHead>
                    <TableHead>Program &amp; Halaqoh</TableHead>
                    <TableHead>Rincian Nilai TP</TableHead>
                    <TableHead className="text-center">Rata TP</TableHead>
                    <TableHead className="text-center">Nilai Ujian</TableHead>
                    <TableHead className="text-center">Nilai Akhir</TableHead>
                    <TableHead className="text-right">Detail</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {siswaTersaring.map((s, idx) => (
                    <TableRow key={`${s.halaqohId}-${s.siswaId}`}>
                      <TableCell className="text-center text-xs text-muted-foreground tabular-nums">
                        {idx + 1}
                      </TableCell>
                      <TableCell>
                        <p className="text-sm font-medium">{s.nama}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          NIS {s.nis || '-'} • Kelas {s.kelas || '-'}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="text-[11px] font-normal">
                          {s.program || '-'}
                        </Badge>
                        <p className="mt-1 text-xs font-medium">{s.halaqohNama}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {s.musyrifNama || '-'}
                        </p>
                      </TableCell>
                      <TableCell>
                        {s.rows.length === 0 ? (
                          <span className="text-xs text-rose-600 dark:text-rose-400">
                            Belum input TP
                          </span>
                        ) : (
                          <div className="flex max-w-xs flex-wrap gap-1">
                            {s.rows.map((tp, i) => (
                              <span
                                key={`${s.siswaId}-tp-${i}`}
                                title={`TP${i + 1}: ${tp.kompetensi}`}
                                className="inline-flex items-center gap-1 rounded border bg-muted/50 px-1.5 py-0.5 text-[11px] tabular-nums"
                              >
                                <span className="text-muted-foreground">TP{i + 1}:</span>
                                <span className="font-semibold">
                                  {Number(tp.nilai.toFixed(1))}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-center tabular-nums">
                        {s.rataTp !== null ? (
                          <span className="text-xs font-semibold">{formatNilai2(s.rataTp)}</span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        {s.nilaiUjian !== null ? (
                          <NilaiChip nilai={s.nilaiUjian} />
                        ) : (
                          <span className="text-xs text-rose-600 dark:text-rose-400">Belum</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        {s.nilaiAkhir !== null ? (
                          <div className="flex flex-col items-center gap-0.5">
                            <NilaiChip nilai={s.nilaiAkhir} />
                            <span className="text-[10px] text-muted-foreground">
                              {predikatDari(s.nilaiAkhir)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs"
                          onClick={() => setDetailSiswa(s)}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden />
                          Cek
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Cards */}
            <div className="grid gap-3 p-4 md:hidden">
              {siswaTersaring.map((s) => (
                <div key={`${s.halaqohId}-${s.siswaId}`} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{s.nama}</p>
                      <p className="text-xs text-muted-foreground">
                        {s.program || '-'} • {s.halaqohNama} • Kelas {s.kelas || '-'}
                      </p>
                    </div>
                    {s.nilaiAkhir !== null ? (
                      <NilaiChip nilai={s.nilaiAkhir} />
                    ) : (
                      <Badge variant="secondary" className="text-[10px]">
                        Belum
                      </Badge>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {s.rows.length === 0 ? (
                      <span className="text-xs text-rose-600 dark:text-rose-400">
                        TP belum diinput
                      </span>
                    ) : (
                      s.rows.map((tp, i) => (
                        <span
                          key={`${s.siswaId}-mtp-${i}`}
                          className="rounded border bg-muted/50 px-1.5 py-0.5 text-[11px] tabular-nums"
                        >
                          TP{i + 1}: <strong>{Number(tp.nilai.toFixed(1))}</strong>
                        </span>
                      ))
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center justify-between border-t pt-2 text-xs">
                    <span className="text-muted-foreground tabular-nums">
                      Nilai Ujian:{' '}
                      <strong className="text-foreground">
                        {s.nilaiUjian !== null ? s.nilaiUjian : 'Belum'}
                      </strong>
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={() => setDetailSiswa(s)}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden /> Detail
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Dialog Detail Nilai TP & Ujian Siswa */}
      <Dialog open={detailSiswa !== null} onOpenChange={(v) => !v && setDetailSiswa(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Rincian Nilai — {detailSiswa?.nama}</DialogTitle>
            <DialogDescription>
              NIS {detailSiswa?.nis || '-'} • Kelas {detailSiswa?.kelas || '-'} •{' '}
              {detailSiswa?.program || '-'} • {detailSiswa?.halaqohNama}
            </DialogDescription>
          </DialogHeader>

          {detailSiswa ? (
            <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-lg border bg-muted/30 p-2.5">
                  <p className="text-base font-bold tabular-nums">
                    {detailSiswa.rataTp !== null ? formatNilai2(detailSiswa.rataTp) : '—'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">Rata-rata TP</p>
                </div>
                <div className="rounded-lg border bg-muted/30 p-2.5">
                  <p className="text-base font-bold tabular-nums">
                    {detailSiswa.nilaiUjian !== null ? formatNilai2(detailSiswa.nilaiUjian) : '—'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">Nilai Ujian</p>
                </div>
                <div className="rounded-lg border bg-muted/30 p-2.5">
                  <p className="text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {detailSiswa.nilaiAkhir !== null ? formatNilai2(detailSiswa.nilaiAkhir) : '—'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {detailSiswa.nilaiAkhir !== null
                      ? predikatDari(detailSiswa.nilaiAkhir)
                      : 'Belum Dinilai'}
                  </p>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Rincian Nilai per TP ({detailSiswa.rows.length} TP)
                </p>
                {detailSiswa.rows.length === 0 ? (
                  <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                    Belum ada nilai TP yang diinput oleh musyrif ({detailSiswa.musyrifNama || '-'}).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {detailSiswa.rows.map((tp, i) => (
                      <div
                        key={`detail-tp-${i}`}
                        className="flex items-start justify-between gap-3 rounded-md border p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold">TP {i + 1}</span>
                          <p className="mt-0.5 text-muted-foreground">{tp.kompetensi}</p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                          <NilaiChip nilai={tp.nilai} />
                          <span className="text-[10px] text-muted-foreground">
                            {predikatDari(tp.nilai)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden />
                  Musyrif / Musyrifah
                </span>
                <span>{detailSiswa.musyrifNama || '-'}</span>
              </div>

              {detailSiswa.catatan ? (
                <div className="rounded-md border bg-muted/20 p-3 text-xs">
                  <p className="font-semibold text-muted-foreground">Catatan Ustadz/ah:</p>
                  <p className="mt-1 leading-relaxed">{detailSiswa.catatan}</p>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => setDetailSiswa(null)}>
              <X className="h-4 w-4" aria-hidden /> Tutup
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
