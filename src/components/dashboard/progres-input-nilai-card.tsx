'use client'

/**
 * Visualisasi Progres Input Nilai (khusus admin di menu Ringkasan).
 * Menampilkan ringkasan progres global (donat SVG + bar bertumpuk TP & Nilai Ujian)
 * serta daftar per musyrif yang dapat difilter (Semua / Belum / Sebagian / Selesai)
 * dan dibuka detail siswanya agar admin cepat melihat siapa yang sudah dan belum input nilai.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Clock,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react'
import { api } from '@/lib/client'
import { formatTanggalIndo, labelTahunAjaran } from '@/lib/format'
import type { ProgresInputNilaiData, ProgresInputStatus, ProgresMusyrifItem } from '@/lib/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { EmptyState, LoadingBlock } from '@/components/dashboard/ui-helpers'

type FilterTab = 'semua' | 'belum' | 'sebagian' | 'selesai'

function StatusBadge({ status }: { status: ProgresInputStatus }) {
  if (status === 'selesai') {
    return (
      <Badge className="gap-1 border-emerald-200 bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" aria-hidden />
        Selesai
      </Badge>
    )
  }
  if (status === 'sebagian') {
    return (
      <Badge className="gap-1 border-amber-200 bg-amber-100 text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
        <Clock className="h-3 w-3" aria-hidden />
        Sebagian
      </Badge>
    )
  }
  if (status === 'belum') {
    return (
      <Badge className="gap-1 border-rose-200 bg-rose-100 text-rose-800 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300">
        <XCircle className="h-3 w-3" aria-hidden />
        Belum Input
      </Badge>
    )
  }
  return (
    <Badge variant="secondary" className="gap-1">
      <CircleDashed className="h-3 w-3" aria-hidden />
      Tanpa Siswa
    </Badge>
  )
}

/** Ring progress SVG ringkas untuk persentase progres global. */
function RingProgres({ persen }: { persen: number }) {
  const clamped = Math.max(0, Math.min(100, persen))
  const r = 36
  const c = 2 * Math.PI * r
  const offset = c - (clamped / 100) * c
  const strokeCls =
    clamped === 100
      ? 'stroke-emerald-500'
      : clamped > 0
        ? 'stroke-primary'
        : 'stroke-rose-400'

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg viewBox="0 0 88 88" className="h-24 w-24 -rotate-90" aria-hidden>
        <circle
          cx="44"
          cy="44"
          r={r}
          fill="none"
          strokeWidth="8"
          className="stroke-muted"
        />
        <circle
          cx="44"
          cy="44"
          r={r}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className={`transition-all duration-500 ${strokeCls}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-lg font-bold tabular-nums leading-none">{clamped}%</span>
        <span className="mt-1 text-[10px] text-muted-foreground">Progres</span>
      </div>
    </div>
  )
}

function BarisMusyrif({
  item,
  expanded,
  onToggle,
}: {
  item: ProgresMusyrifItem
  expanded: boolean
  onToggle: () => void
}) {
  const barColor =
    item.status === 'selesai'
      ? 'bg-emerald-500'
      : item.status === 'sebagian'
        ? 'bg-amber-500'
        : 'bg-rose-400'

  return (
    <div className="rounded-lg border bg-card transition-colors">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full cursor-pointer flex-col gap-2.5 p-3.5 text-left transition-colors hover:bg-muted/40"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold">{item.musyrifNama}</p>
              <StatusBadge status={item.status} />
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {item.halaqohList.length > 0
                ? item.halaqohList.join(', ')
                : 'Belum memiliki halaqoh binaan'}
              {item.terakhirInput
                ? ` • Input terakhir ${formatTanggalIndo(item.terakhirInput)}`
                : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-sm font-bold tabular-nums">{item.persen}%</span>
            {expanded ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground" aria-hidden />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden />
            )}
          </div>
        </div>

        {/* Bar progres individual musyrif */}
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
            style={{ width: `${item.persen}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="tabular-nums">
            Siswa lengkap: <strong className="text-foreground">{item.sudahLengkap}/{item.totalSiswa}</strong>
          </span>
          <span className="tabular-nums">
            Nilai TP: <strong className="text-foreground">{item.sudahTp}/{item.totalSiswa}</strong>
          </span>
          <span className="tabular-nums">
            Nilai Ujian: <strong className="text-foreground">{item.sudahUjian}/{item.totalSiswa}</strong>
          </span>
          {item.jumlahTp === 0 && item.totalSiswa > 0 ? (
            <span className="text-rose-600 dark:text-rose-400">TP belum dibuat</span>
          ) : null}
        </div>
      </button>

      {expanded ? (
        <div className="border-t bg-muted/20 px-3.5 py-3">
          {item.siswa.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada siswa pada halaqoh binaan musyrif ini.
            </p>
          ) : (
            <div className="grid gap-1.5 sm:grid-cols-2">
              {item.siswa.map((s) => {
                const lengkap = s.sudahTp && s.sudahUjian
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{s.nama}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        Kelas {s.kelas || '-'} • {s.halaqohNama}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          s.sudahTp
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                        title={s.sudahTp ? 'Nilai TP sudah diinput' : 'Nilai TP belum diinput'}
                      >
                        TP {s.sudahTp ? '✓' : '✕'}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          s.sudahUjian
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                        title={
                          s.sudahUjian
                            ? 'Nilai Ujian sudah diinput'
                            : 'Nilai Ujian belum diinput'
                        }
                      >
                        Ujian {s.sudahUjian ? '✓' : '✕'}
                      </span>
                      {lengkap ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                          aria-label="Lengkap"
                        />
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}

export default function ProgresInputNilaiCard({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<ProgresInputNilaiData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [localRefresh, setLocalRefresh] = useState(0)
  const [filter, setFilter] = useState<FilterTab>('semua')
  const [cari, setCari] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    api<ProgresInputNilaiData>('/api/ujian/progres')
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

  const handleRefresh = () => {
    setLoading(true)
    setError(null)
    setLocalRefresh((n) => n + 1)
  }

  const daftarTersaring = useMemo(() => {
    if (!data) return []
    const q = cari.trim().toLowerCase()
    return data.musyrif.filter((m) => {
      if (filter !== 'semua' && m.status !== filter) return false
      if (!q) return true
      if (m.musyrifNama.toLowerCase().includes(q)) return true
      if (m.halaqohList.some((h) => h.toLowerCase().includes(q))) return true
      if (m.siswa.some((s) => s.nama.toLowerCase().includes(q))) return true
      return false
    })
  }, [data, filter, cari])

  const r = data?.ringkasan
  const totalMusyrifAktif = r?.totalMusyrif ?? 0
  const pctMusyrifSelesai =
    totalMusyrifAktif > 0 ? ((r?.musyrifSelesai ?? 0) / totalMusyrifAktif) * 100 : 0
  const pctMusyrifSebagian =
    totalMusyrifAktif > 0 ? ((r?.musyrifSebagian ?? 0) / totalMusyrifAktif) * 100 : 0
  const pctMusyrifBelum =
    totalMusyrifAktif > 0 ? ((r?.musyrifBelum ?? 0) / totalMusyrifAktif) * 100 : 0

  const pctTp =
    r && r.totalSiswa > 0 ? Math.round((r.siswaTp / r.totalSiswa) * 100) : 0
  const pctUjian =
    r && r.totalSiswa > 0 ? Math.round((r.siswaUjian / r.totalSiswa) * 100) : 0

  const labelPeriode = data?.tahunAjaran
    ? `${labelTahunAjaran(data.tahunAjaran)}${
        data.semester ? ` • Semester ${data.semester}` : ''
      }`
    : null

  return (
    <Card className="mt-6">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" aria-hidden />
            <CardTitle>Visualisasi Progres Input Nilai</CardTitle>
            {labelPeriode ? (
              <Badge variant="outline" className="font-normal">
                {labelPeriode}
              </Badge>
            ) : null}
            {data && data.tahunAjaran && !data.aktif ? (
              <Badge variant="secondary" className="font-normal">
                Menu Ujian Nonaktif
              </Badge>
            ) : null}
          </div>
          <CardDescription className="mt-1">
            Pantau musyrif dan siswa binaan yang sudah maupun belum diinput nilai TP dan Nilai Ujian.
          </CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={loading}
          className="w-fit shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          Muat ulang
        </Button>
      </CardHeader>

      <CardContent>
        {loading && !data ? (
          <LoadingBlock label="Memuat progres input nilai…" />
        ) : error ? (
          <EmptyState
            icon={<BarChart3 />}
            title="Gagal memuat progres input nilai"
            description={error}
          >
            <Button variant="outline" size="sm" onClick={handleRefresh}>
              Coba Lagi
            </Button>
          </EmptyState>
        ) : !data?.tahunAjaran ? (
          <EmptyState
            icon={<BarChart3 />}
            title="Tahun ajaran ujian belum aktif"
            description="Aktifkan tahun ajaran pada menu Ujian agar progres input nilai setiap musyrif tampil di sini."
          />
        ) : data.musyrif.length === 0 ? (
          <EmptyState
            icon={<BarChart3 />}
            title="Belum ada data musyrif"
            description="Tambahkan musyrif dan halaqoh binaan untuk memantau progres input nilai."
          />
        ) : (
          <div className="space-y-5">
            {/* Ringkasan Visual: Donat Progres + Stacked Bar + 3 Kartu Status */}
            <div className="rounded-xl border bg-muted/20 p-4">
              <div className="flex flex-col gap-5 md:flex-row md:items-center">
                <div className="flex items-center gap-4">
                  <RingProgres persen={r?.persenTotal ?? 0} />
                  <div className="space-y-1.5 text-xs">
                    <p className="text-sm font-semibold">Status Input Nilai Global</p>
                    <p className="text-muted-foreground tabular-nums">
                      <strong className="text-foreground">{r?.siswaLengkap ?? 0}</strong> dari{' '}
                      <strong className="text-foreground">{r?.totalSiswa ?? 0}</strong> siswa lengkap
                    </p>
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center gap-2">
                        <span className="w-16 text-muted-foreground">Nilai TP</span>
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all"
                            style={{ width: `${pctTp}%` }}
                          />
                        </div>
                        <span className="font-medium tabular-nums">
                          {r?.siswaTp ?? 0}/{r?.totalSiswa ?? 0} ({pctTp}%)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-16 text-muted-foreground">Nilai Ujian</span>
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-sky-500 transition-all"
                            style={{ width: `${pctUjian}%` }}
                          />
                        </div>
                        <span className="font-medium tabular-nums">
                          {r?.siswaUjian ?? 0}/{r?.totalSiswa ?? 0} ({pctUjian}%)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Stacked Bar Proporsi Musyrif + 3 Kartu Filter Cepat */}
                <div className="flex-1 space-y-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium">Proporsi Musyrif ({totalMusyrifAktif} pengampu)</span>
                      <span className="text-muted-foreground">Klik kategori untuk menyaring</span>
                    </div>
                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                      {pctMusyrifSelesai > 0 ? (
                        <div
                          className="h-full bg-emerald-500 transition-all duration-300"
                          style={{ width: `${pctMusyrifSelesai}%` }}
                          title={`Selesai: ${r?.musyrifSelesai ?? 0} musyrif`}
                        />
                      ) : null}
                      {pctMusyrifSebagian > 0 ? (
                        <div
                          className="h-full bg-amber-400 transition-all duration-300"
                          style={{ width: `${pctMusyrifSebagian}%` }}
                          title={`Sebagian: ${r?.musyrifSebagian ?? 0} musyrif`}
                        />
                      ) : null}
                      {pctMusyrifBelum > 0 ? (
                        <div
                          className="h-full bg-rose-400 transition-all duration-300"
                          style={{ width: `${pctMusyrifBelum}%` }}
                          title={`Belum Input: ${r?.musyrifBelum ?? 0} musyrif`}
                        />
                      ) : null}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setFilter(filter === 'selesai' ? 'semua' : 'selesai')}
                      className={`cursor-pointer rounded-lg border p-2.5 text-left transition-colors ${
                        filter === 'selesai'
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50'
                          : 'bg-background hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
                        Selesai
                      </div>
                      <p className="mt-1 text-lg font-bold tabular-nums">{r?.musyrifSelesai ?? 0}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {r?.siswaLengkap ?? 0} siswa lengkap
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFilter(filter === 'sebagian' ? 'semua' : 'sebagian')}
                      className={`cursor-pointer rounded-lg border p-2.5 text-left transition-colors ${
                        filter === 'sebagian'
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50'
                          : 'bg-background hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                        <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden />
                        Sebagian
                      </div>
                      <p className="mt-1 text-lg font-bold tabular-nums">{r?.musyrifSebagian ?? 0}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {r?.siswaSebagian ?? 0} siswa parsial
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFilter(filter === 'belum' ? 'semua' : 'belum')}
                      className={`cursor-pointer rounded-lg border p-2.5 text-left transition-colors ${
                        filter === 'belum'
                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/50'
                          : 'bg-background hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400">
                        <span className="h-2 w-2 rounded-full bg-rose-400" aria-hidden />
                        Belum Input
                      </div>
                      <p className="mt-1 text-lg font-bold tabular-nums">{r?.musyrifBelum ?? 0}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {r?.siswaBelum ?? 0} siswa belum
                      </p>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Filter Tab & Pencarian */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: 'semua', label: `Semua (${data.musyrif.length})` },
                    { key: 'belum', label: `Belum Input (${r?.musyrifBelum ?? 0})` },
                    { key: 'sebagian', label: `Sebagian (${r?.musyrifSebagian ?? 0})` },
                    { key: 'selesai', label: `Selesai (${r?.musyrifSelesai ?? 0})` },
                  ] as const
                ).map((t) => (
                  <Button
                    key={t.key}
                    type="button"
                    size="sm"
                    variant={filter === t.key ? 'default' : 'outline'}
                    onClick={() => setFilter(t.key)}
                    className="h-8 text-xs"
                  >
                    {t.label}
                  </Button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Cari musyrif, halaqoh, siswa…"
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </div>

            {/* Daftar Progres per Musyrif (klik untuk detail siswa) */}
            {daftarTersaring.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Tidak ada musyrif yang cocok dengan filter saat ini.
              </p>
            ) : (
              <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1 [scrollbar-width:thin]">
                {daftarTersaring.map((m) => (
                  <BarisMusyrif
                    key={m.musyrifId}
                    item={m}
                    expanded={expandedId === m.musyrifId}
                    onToggle={() =>
                      setExpandedId((prev) => (prev === m.musyrifId ? null : m.musyrifId))
                    }
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
