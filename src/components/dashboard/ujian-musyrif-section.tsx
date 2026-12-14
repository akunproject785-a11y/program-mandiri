'use client'

/**
 * Section Ujian (musyrif) — wizard dua tahap:
 * 1. Tujuan Pembelajaran (TP): musyrif wajib menyimpan MINIMAL 2 TP sebelum
 *    bisa mencatat ujian siswa. TP tersimpan dapat ditambah, DIUBAH (edit
 *    inline), dan DIHAPUS (hanya bila belum dipakai pada nilai ujian).
 * 2. Catat ujian siswa: muncul setelah syarat TP terpenuhi — TABEL LIST SEMUA
 *    siswa halaqoh dengan kolom nilai per TP (tanpa memilih siswa satu per
 *    satu); baris yang dibiarkan kosong dilewati dan sisanya disimpan
 *    sekaligus (endpoint batch). Nilai ujian = rata-rata nilai per TP.
 * Menu ini hanya aktif bila admin mengaktifkannya (Setting 'ujian_musyrif_aktif').
 */
import { Fragment, useCallback, useEffect, useState } from 'react'
import {
  BellRing,
  BookOpenCheck,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCheck,
  ListChecks,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/client'
import { formatTanggalIndo, hariFromTanggal, labelTahunAjaran } from '@/lib/format'
import type { TpTipeSama, UjianItem, UjianMusyrifData } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ConfirmDialog, EmptyState, LoadingBlock, SectionHeader } from '@/components/dashboard/ui-helpers'

function NilaiUjianBadge({ nilai }: { nilai: number }) {
  const cls =
    nilai >= 80
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
      : nilai >= 60
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
        : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${cls}`}>
      {nilai}
    </span>
  )
}

/** Tanggal hari ini zona WIB (default form). */
function hariIniWib(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** Target gabungan untuk dialog konfirmasi hapus (ujian atau TP). */
type HapusTarget = { jenis: 'ujian'; data: UjianItem } | { jenis: 'tp'; id: string; teks: string }

export default function UjianMusyrifSection() {
  const [data, setData] = useState<UjianMusyrifData | null>(null)
  const [loading, setLoading] = useState(true)

  const [refreshKey, setRefreshKey] = useState(0)
  const muat = useCallback(() => setRefreshKey((k) => k + 1), [])

  // ---- Tahap 1: TP ----
  const [tpBaru, setTpBaru] = useState<string[]>([''])
  const [tpLoading, setTpLoading] = useState(false)
  // Edit inline TP: id TP yang sedang diedit + nilai input + status kirim.
  const [editTpId, setEditTpId] = useState<string | null>(null)
  const [editTpTeks, setEditTpTeks] = useState('')
  const [editTpLoading, setEditTpLoading] = useState(false)
  // Menyalin TP dari musyrif lain (id sumber yang sedang diproses).
  const [salinLoading, setSalinLoading] = useState<string | null>(null)

  // ---- Tahap 2: ujian siswa dalam bentuk LIST seluruh siswa halaqoh ----
  // nilaiList[siswaId][tpId] = input nilai (string kosong = belum diisi);
  // baris siswa yang tidak diisi satu pun TP dilewati saat menyimpan.
  const [tanggal, setTanggal] = useState(hariIniWib())
  const [jenis, setJenis] = useState('')
  const [bab, setBab] = useState('')
  const [nilaiList, setNilaiList] = useState<Record<string, Record<string, string>>>({})
  // Nilai Ujian per siswa — diisi SEKALI per tahun ajaran + semester (terkunci setelahnya).
  const [nilaiUjianMap, setNilaiUjianMap] = useState<Record<string, number>>({})
  const [nilaiUjianInput, setNilaiUjianInput] = useState<Record<string, string>>({})
  const [submitLoading, setSubmitLoading] = useState(false)

  const [bukaId, setBukaId] = useState<string | null>(null)
  const [hapusTarget, setHapusTarget] = useState<HapusTarget | null>(null)
  const [hapusLoading, setHapusLoading] = useState(false)

  useEffect(() => {
    let mounted = true
    setLoading(true)
    api<UjianMusyrifData>('/api/ujian/musyrif')
      .then((d) => {
        if (mounted) setData(d)
        // Peta Nilai Ujian semester aktif (1× per TA+semester) — kolom terkunci bila sudah ada.
        api<{ nilai: Record<string, number> }>(
          `/api/ujian/nilai-ujian${d.semester ? `?semester=${d.semester}` : ''}`
        )
          .then((n) => {
            if (mounted) setNilaiUjianMap(n.nilai ?? {})
          })
          .catch(() => {})
      })
      .catch((err: Error) => {
        if (mounted) toast.error(err.message)
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [refreshKey])

  const tpTersimpan = data?.tp ?? []
  const gateTerbuka = tpTersimpan.length >= 2

  // ---- Nilai per baris (siswa) pada tabel list ----
  const ubahNilai = (id: string, tpId: string, v: string) =>
    setNilaiList((prev) => ({ ...prev, [id]: { ...(prev[id] ?? {}), [tpId]: v } }))

  /** Rata-rata nilai baris bila SEMUA TP terisi angka bulat 0–100 valid; null bila belum. */
  const rataBaris = (id: string): number | null => {
    const m = nilaiList[id] ?? {}
    const vals = tpTersimpan.map((t) => Number(m[t.id]))
    if (vals.length === 0 || vals.some((v) => !Number.isInteger(v) || v < 0 || v > 100)) return null
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
  }

  /** Nama siswa yang barisnya SEBAGIAN TP terisi — harus dilengkapi atau dikosongkan. */
  const barisParsial = (data?.siswa ?? [])
    .filter((s) => {
      const m = nilaiList[s.id] ?? {}
      const isi = tpTersimpan.filter((t) => (m[t.id] ?? '').trim() !== '')
      return isi.length > 0 && isi.length < tpTersimpan.length
    })
    .map((s) => s.nama)

  /** Jumlah siswa yang barisnya lengkap dan siap disimpan. */
  const jumlahSiap = (data?.siswa ?? []).filter((s) => rataBaris(s.id) !== null).length

  // ---- Aksi TP ----
  const simpanTp = async () => {
    const teks = tpBaru.map((t) => t.trim()).filter((t) => t.length > 0)
    if (teks.length === 0) {
      toast.error('Isi minimal satu deskripsi TP')
      return
    }
    setTpLoading(true)
    try {
      const { tp } = await api<{ tp: UjianMusyrifData['tp'] }>('/api/ujian/tp', {
        method: 'POST',
        body: { teks },
      })
      setData((prev) => (prev ? { ...prev, tp } : prev))
      setTpBaru([''])
      toast.success(`${teks.length} TP tersimpan`, {
        description:
          tp.length >= 2
            ? 'Form input ujian siswa kini terbuka.'
            : 'Tambah minimal 2 TP agar form ujian siswa terbuka.',
      })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setTpLoading(false)
    }
  }

  /** Buka mode edit inline untuk satu TP. */
  const mulaiEditTp = (id: string, teks: string) => {
    setEditTpId(id)
    setEditTpTeks(teks)
  }

  const batalEditTp = () => {
    setEditTpId(null)
    setEditTpTeks('')
  }

  /** Simpan hasil edit deskripsi TP via PATCH, lalu perbarui daftar. */
  const simpanEditTp = async () => {
    if (!editTpId) return
    const teks = editTpTeks.trim()
    if (!teks) {
      toast.error('Deskripsi TP tidak boleh kosong')
      return
    }
    setEditTpLoading(true)
    try {
      const { tp } = await api<{ tp: UjianMusyrifData['tp'][number] }>(`/api/ujian/tp/${editTpId}`, {
        method: 'PATCH',
        body: { teks },
      })
      setData((prev) =>
        prev ? { ...prev, tp: prev.tp.map((t) => (t.id === tp.id ? tp : t)) } : prev
      )
      toast.success('Deskripsi TP diperbarui')
      batalEditTp()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setEditTpLoading(false)
    }
  }

  /** Gunakan TP milik musyrif lain (program type sama) — salin ke akun ini. */
  const gunakanTpSama = async (k: TpTipeSama) => {
    setSalinLoading(k.sumberId)
    try {
      const { tp } = await api<{ tp: UjianMusyrifData['tp'] }>('/api/ujian/tp/salin', {
        method: 'POST',
        body: { dariMusyrifId: k.sumberId },
      })
      setData((prev) => (prev ? { ...prev, tp, tpTipeSama: [] } : prev))
      toast.success(`${tp.length} TP dari ${k.sumberNama} digunakan`, {
        description:
          tp.length >= 2
            ? 'Form input ujian siswa kini terbuka.'
            : 'Tambah minimal 2 TP agar form ujian siswa terbuka.',
      })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSalinLoading(null)
    }
  }

  const submitHapus = async () => {
    if (!hapusTarget) return
    setHapusLoading(true)
    try {
      if (hapusTarget.jenis === 'ujian') {
        await api(`/api/ujian/musyrif/${hapusTarget.data.id}`, { method: 'DELETE' })
        setData((prev) =>
          prev ? { ...prev, items: prev.items.filter((i) => i.id !== hapusTarget.data.id) } : prev
        )
        toast.success('Record ujian dihapus')
        // TP yang tadinya terpakai pada ujian ini ikut bebas — muat ulang seluruh
        // data agar badge "terpakai" dan tombol hapus TP akurat.
        muat()
      } else {
        await api(`/api/ujian/tp/${hapusTarget.id}`, { method: 'DELETE' })
        setData((prev) =>
          prev ? { ...prev, tp: prev.tp.filter((t) => t.id !== hapusTarget.id) } : prev
        )
        toast.success('TP dihapus')
      }
      setHapusTarget(null)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setHapusLoading(false)
      setHapusTarget(null)
    }
  }

  // ---- Simpan SELURUH baris lengkap sekaligus (endpoint batch) ----
  const submit = async () => {
    if (!gateTerbuka) return
    if (!jenis.trim()) {
      toast.error('Jenis ujian wajib diisi')
      return
    }
    if (barisParsial.length > 0) {
      toast.error(`Nilai ${barisParsial.join(', ')} belum lengkap — isi semua TP atau kosongkan barisnya`)
      return
    }
    const rows = (data?.siswa ?? [])
      .filter((s) => rataBaris(s.id) !== null)
      .map((s) => ({
        siswaId: s.id,
        nilaiTp: tpTersimpan.map((t) => ({ tpId: t.id, nilai: Number(nilaiList[s.id]?.[t.id]) })),
      }))
    // Nilai Ujian hanya untuk siswa yang BELUM punya nilai semester ini (kolom terkunci).
    const siswaNilaiUjian = (data?.siswa ?? []).filter(
      (s) => nilaiUjianMap[s.id] === undefined && (nilaiUjianInput[s.id] ?? '').trim() !== ''
    )
    if (rows.length === 0 && siswaNilaiUjian.length === 0) {
      toast.error('Isi nilai TP atau Nilai Ujian minimal satu siswa terlebih dahulu')
      return
    }
    setSubmitLoading(true)
    try {
      let jumlah = 0
      if (rows.length > 0) {
        const hasil = await api<{ ujian: UjianItem[]; jumlah: number }>('/api/ujian/musyrif/batch', {
          method: 'POST',
          body: { tanggal, jenis: jenis.trim(), bab: bab.trim() || undefined, rows },
        })
        setData((prev) => (prev ? { ...prev, items: [...hasil.ujian, ...prev.items] } : prev))
        jumlah = hasil.jumlah
      }
      // Simpan Nilai Ujian (1× per TA+semester; server menolak duplikat dengan 409).
      let nilaiUjianTersimpan = 0
      for (const s of siswaNilaiUjian) {
        const n = Number(nilaiUjianInput[s.id])
        if (!Number.isInteger(n) || n < 0 || n > 100) {
          toast.error(`Nilai ujian ${s.nama} harus angka bulat 0–100`)
          continue
        }
        try {
          const r = await api<{ nilai: Record<string, number> }>('/api/ujian/nilai-ujian', {
            method: 'POST',
            body: { siswaId: s.id, nilai: n, semester: data?.semester ?? null },
          })
          setNilaiUjianMap(r.nilai)
          nilaiUjianTersimpan += 1
        } catch (e) {
          toast.error(`Nilai ujian ${s.nama}: ${(e as Error).message}`)
        }
      }
      toast.success(
        jumlah > 0 && nilaiUjianTersimpan > 0
          ? `${jumlah} ujian siswa tercatat — Nilai Ujian ${nilaiUjianTersimpan} siswa terkunci semester ini`
          : jumlah > 0
            ? `${jumlah} ujian siswa tercatat`
            : `Nilai Ujian ${nilaiUjianTersimpan} siswa tersimpan (terkunci semester ini)`,
        { description: `${jenis.trim()} — tahun ajaran & semester aktif` }
      )
      setJenis('')
      setBab('')
      setNilaiList({})
      setNilaiUjianInput({})
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSubmitLoading(false)
    }
  }

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <SectionHeader title="Ujian" description="Catat hasil ujian hafalan siswa halaqoh binaan." />
        {loading ? <LoadingBlock label="Memuat ujian…" /> : null}
      </div>
    )
  }

  if (!data.aktif) {
    return (
      <div className="space-y-6">
        <SectionHeader title="Ujian" description="Catat hasil ujian hafalan siswa halaqoh binaan." />
        <EmptyState
          icon={<BookOpenCheck />}
          title="Menu Ujian dinonaktifkan"
          description="Fitur ujian sedang dinonaktifkan oleh admin. Hubungi admin bila Anda membutuhkan menu ini."
        />
      </div>
    )
  }

  // Menu aktif tapi admin belum mengatur tahun ajaran — belum ada data yang dipakai.
  if (!data.tahunAjaran) {
    return (
      <div className="space-y-6">
        <SectionHeader title="Ujian" description="Catat hasil ujian hafalan siswa halaqoh binaan." />
        <EmptyState
          icon={<CalendarRange />}
          title="Tahun ajaran belum diatur"
          description="Admin belum mengisi tahun ajaran untuk data ujian. Hubungi admin agar tahun ajaran diatur terlebih dahulu."
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Ujian"
        description={`${labelTahunAjaran(data.tahunAjaran)}. Tahap 1: input Tujuan Pembelajaran (minimal 2). Tahap 2: catat ujian siswa dengan nilai per TP.`}
      >
        <Button variant="outline" size="sm" onClick={muat} disabled={loading}>
          <RotateCcw className="h-4 w-4" /> Muat ulang
        </Button>
      </SectionHeader>

      {/* ---- Tahap 1: Tujuan Pembelajaran ---- */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-medium">
              <ListChecks className="h-4 w-4" /> Tujuan Pembelajaran (TP)
            </p>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                gateTerbuka
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }`}
            >
              {tpTersimpan.length}/2 TP tersimpan
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Wajib menyimpan minimal 2 TP sebelum dapat menginput ujian per siswa. Nilai ujian
            dihitung berdasarkan TP-TP ini.
          </p>

          {/* Notif: musyrif lain pada program type yang sama sudah mengisi TP */}
          {tpTersimpan.length === 0 && (data?.tpTipeSama?.length ?? 0) > 0 ? (
            <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
              {data!.tpTipeSama.map((k) => (
                <div key={k.sumberId} className="space-y-2">
                  <p className="flex items-start gap-1.5 text-xs font-medium text-amber-900 dark:text-amber-300">
                    <BellRing className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      <b>{k.sumberNama}</b> sudah menginput {k.jumlahTp} TP untuk {k.tipe} — Anda
                      dapat menggunakan TP yang sama:
                    </span>
                  </p>
                  <ol className="list-inside list-decimal text-xs text-muted-foreground">
                    {k.tp.slice(0, 5).map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                    {k.tp.length > 5 ? <li>…dan {k.tp.length - 5} lainnya</li> : null}
                  </ol>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={salinLoading !== null}
                    onClick={() => gunakanTpSama(k)}
                  >
                    {salinLoading === k.sumberId ? (
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    Gunakan TP ini
                  </Button>
                </div>
              ))}
            </div>
          ) : null}

          {tpTersimpan.length > 0 ? (
            <ol className="space-y-1.5">
              {tpTersimpan.map((t, idx) => (
                <li key={t.id} className="flex items-start justify-between gap-2 rounded-md bg-muted/60 px-3 py-2">
                  {editTpId === t.id ? (
                    // Mode edit inline: input deskripsi + simpan/batal
                    <div className="flex w-full gap-2">
                      <Input
                        value={editTpTeks}
                        maxLength={200}
                        onChange={(e) => setEditTpTeks(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') simpanEditTp()
                          if (e.key === 'Escape') batalEditTp()
                        }}
                        aria-label={`Ubah deskripsi TP ${idx + 1}`}
                        autoFocus
                      />
                      <Button
                        size="icon"
                        className="h-10 w-10 shrink-0"
                        disabled={editTpLoading || !editTpTeks.trim()}
                        onClick={simpanEditTp}
                        aria-label={`Simpan perubahan TP ${idx + 1}`}
                      >
                        {editTpLoading ? (
                          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-10 w-10 shrink-0"
                        disabled={editTpLoading}
                        onClick={batalEditTp}
                        aria-label={`Batal ubah TP ${idx + 1}`}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <>
                      <span className="min-w-0 text-sm">
                        <span className="mr-2 font-semibold tabular-nums text-muted-foreground">TP{idx + 1}</span>
                        {t.teks}
                        {t.dipakai ? (
                          <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">terpakai</span>
                        ) : null}
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => mulaiEditTp(t.id, t.teks)}
                          aria-label={`Ubah TP ${idx + 1}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        {!t.dipakai ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            onClick={() => setHapusTarget({ jenis: 'tp', id: t.id, teks: t.teks })}
                            aria-label={`Hapus TP ${idx + 1}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ol>
          ) : null}

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Tambah TP baru</p>
            {tpBaru.map((v, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  placeholder={`Deskripsi TP ${tpTersimpan.length + i + 1} — mis. "Siswa lancar membaca juz 30"`}
                  value={v}
                  maxLength={200}
                  onChange={(e) =>
                    setTpBaru((prev) => prev.map((p, idx) => (idx === i ? e.target.value : p)))
                  }
                  aria-label={`Deskripsi TP baru ${i + 1}`}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-10 w-10 shrink-0"
                  disabled={tpBaru.length === 1}
                  onClick={() => setTpBaru((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label={`Hapus baris TP ${i + 1}`}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setTpBaru((prev) => [...prev, ''])}
              >
                <Plus className="h-4 w-4" /> Tambah baris
              </Button>
              <Button size="sm" onClick={simpanTp} disabled={tpLoading}>
                {tpLoading ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : null}
                Simpan TP
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ---- Tahap 2: catat ujian siswa (terkunci sebelum 2 TP tersimpan) ---- */}
      {!gateTerbuka ? (
        <Card className="border-dashed">
          <CardContent className="flex items-start gap-3 p-4">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
            <div>
              <p className="font-medium">Input ujian siswa terkunci</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Simpan minimal 2 Tujuan Pembelajaran (TP) di atas. Setelah tersimpan, pilihan
                siswa dan input nilai per TP akan muncul di sini.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-medium">
                <Plus className="h-4 w-4" /> Catat Ujian — Semua Siswa Halaqoh
              </p>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                {data.siswa.length} siswa
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Isi nilai TP langsung pada tabel di bawah — tanpa memilih siswa satu per satu. Baris
              yang dibiarkan kosong dilewati; sisanya disimpan sekaligus dengan tanggal, jenis, dan
              bab yang sama.
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Tanggal ujian (semua siswa)</p>
                <Input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Jenis ujian (semua siswa)</p>
                <Input
                  placeholder="mis. Pelajaran, Mutqin, Ziyadah"
                  value={jenis}
                  maxLength={100}
                  onChange={(e) => setJenis(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Bab / hafalan (opsional)</p>
                <Input
                  placeholder="mis. Juz 30 — An-Naba' 1–20"
                  value={bab}
                  maxLength={200}
                  onChange={(e) => setBab(e.target.value)}
                />
              </div>
            </div>

            {data.siswa.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
                Halaqoh binaan kosong — belum ada siswa yang dapat dinilai.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full min-w-max text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50 text-left text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Siswa</th>
                      {tpTersimpan.map((t, i) => (
                        <th key={t.id} className="px-2 py-2 text-center font-medium" title={t.teks}>
                          TP{i + 1}
                        </th>
                      ))}
                      <th className="px-2 py-2 text-center font-medium">Rata</th>
                      <th
                        className="px-3 py-2 font-medium"
                        title="Diisi sekali saja selama tahun ajaran & semester aktif — setelah tersimpan terkunci"
                      >
                        Nilai Ujian
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.siswa.map((s) => {
                      const rata = rataBaris(s.id)
                      return (
                        <tr key={s.id} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="whitespace-nowrap px-3 py-2">
                            <p className="font-medium leading-tight">{s.nama}</p>
                            <p className="text-xs text-muted-foreground">{s.kelas}</p>
                          </td>
                          {tpTersimpan.map((t, i) => (
                            <td key={t.id} className="px-2 py-2">
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                placeholder="0–100"
                                className="w-24"
                                value={nilaiList[s.id]?.[t.id] ?? ''}
                                onChange={(e) => ubahNilai(s.id, t.id, e.target.value)}
                                aria-label={`Nilai TP${i + 1} ${s.nama}`}
                              />
                            </td>
                          ))}
                          <td className="px-2 py-2 text-center">
                            {rata !== null ? (
                              <NilaiUjianBadge nilai={rata} />
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {nilaiUjianMap[s.id] !== undefined ? (
                              <div className="flex items-center gap-1.5" title="Sudah diisi semester ini — terkunci">
                                <NilaiUjianBadge nilai={nilaiUjianMap[s.id]} />
                                <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                              </div>
                            ) : (
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                placeholder="0–100"
                                className="w-24"
                                value={nilaiUjianInput[s.id] ?? ''}
                                onChange={(e) =>
                                  setNilaiUjianInput((prev) => ({ ...prev, [s.id]: e.target.value }))
                                }
                                aria-label={`Nilai ujian ${s.nama}`}
                              />
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Legenda TP — kolom tabel hanya menampilkan TP1..TPn */}
            <p className="text-xs leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">Keterangan TP: </span>
              {tpTersimpan.map((t, i) => (
                <span key={t.id} className="mr-3 inline-block">
                  TP{i + 1} = {t.teks}
                </span>
              ))}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {barisParsial.length > 0 ? (
                  <span className="text-amber-700 dark:text-amber-300">
                    Perhatian: nilai {barisParsial.join(', ')} belum lengkap — isi semua TP atau
                    kosongkan barisnya.
                  </span>
                ) : (
                  `${jumlahSiap} dari ${data.siswa.length} siswa siap disimpan. Nilai ujian = rata-rata nilai TP.`
                )}
              </p>
              <Button onClick={submit} disabled={submitLoading || jumlahSiap === 0}>
                {submitLoading ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Simpan {jumlahSiap > 0 ? `(${jumlahSiap})` : ''} Ujian
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ---- Daftar ujian ---- */}
      {data.items.length === 0 ? (
        <EmptyState
          icon={<FileCheck />}
          title="Belum ada ujian"
          description={
            gateTerbuka
              ? 'Belum ada hasil ujian yang Anda catat. Gunakan form di atas untuk mencatat ujian pertama.'
              : 'Belum ada hasil ujian. Simpan minimal 2 TP terlebih dahulu, lalu catat ujian pertama Anda.'
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="hidden overflow-x-auto md:block">
              {/* tabel desktop — klik baris untuk melihat nilai per TP */}
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Tanggal</th>
                    <th className="px-4 py-3 font-medium">Siswa</th>
                    <th className="px-4 py-3 font-medium">Jenis</th>
                    <th className="px-4 py-3 font-medium">Bab</th>
                    <th className="px-4 py-3 text-center font-medium">Nilai</th>
                    <th className="px-4 py-3 font-medium">Catatan</th>
                    <th className="px-4 py-3 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((u) => (
                    <Fragment key={u.id}>
                      <tr
                        className="cursor-pointer border-b last:border-0 hover:bg-muted/50"
                        onClick={() => setBukaId((cur) => (cur === u.id ? null : u.id))}
                      >
                        <td className="whitespace-nowrap px-4 py-3">{formatTanggalIndo(u.tanggal)}</td>
                        <td className="max-w-40 truncate px-4 py-3 font-medium">{u.siswaNama}</td>
                        <td className="px-4 py-3">{u.jenis}</td>
                        <td className="max-w-40 truncate px-4 py-3 text-muted-foreground">{u.bab ?? '—'}</td>
                        <td className="px-4 py-3 text-center"><NilaiUjianBadge nilai={u.nilai} /></td>
                        <td className="max-w-52 truncate px-4 py-3 text-muted-foreground">{u.catatan ?? '—'}</td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={(e) => {
                              e.stopPropagation()
                              setHapusTarget({ jenis: 'ujian', data: u })
                            }}
                            aria-label={`Hapus ujian ${u.siswaNama}`}
                          >
                            <Trash2 className="h-4 w-4" /> Hapus
                          </Button>
                        </td>
                      </tr>
                      {bukaId === u.id ? (
                        <tr className="border-b bg-muted/30 last:border-0">
                          <td colSpan={7} className="px-4 py-2">
                            <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                              <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span className="flex flex-wrap gap-x-4 gap-y-1">
                                {(u.nilaiTp ?? []).map((n, idx) => (
                                  <span key={n.tpId}>
                                    <span className="font-semibold">TP{idx + 1}</span> {n.teks}:{' '}
                                    <span className="font-semibold tabular-nums">{n.nilai}</span>
                                  </span>
                                ))}
                              </span>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {/* kartu mobile — breakdown per TP selalu tampil */}
            <div className="grid gap-3 p-4 md:hidden">
              {data.items.map((u, idx) => (
                <div key={u.id} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{u.siswaNama}</p>
                      <p className="text-xs text-muted-foreground">
                        {hariFromTanggal(u.tanggal)}, {formatTanggalIndo(u.tanggal)} • {u.jenis}
                      </p>
                      {u.bab ? <p className="mt-0.5 text-xs">Bab: {u.bab}</p> : null}
                      <div className="mt-1.5 space-y-1">
                        {(u.nilaiTp ?? []).map((n, tIdx) => (
                          <p key={n.tpId} className="truncate text-xs text-muted-foreground">
                            <span className="font-semibold text-foreground">TP{tIdx + 1}</span>{' '}
                            <ChevronRight className="inline h-3 w-3" /> {n.teks} —{' '}
                            <span className="font-semibold tabular-nums text-foreground">{n.nilai}</span>
                          </p>
                        ))}
                      </div>
                      {u.catatan ? (
                        <p className="mt-1 rounded bg-muted px-1.5 py-0.5 text-xs">{u.catatan}</p>
                      ) : null}
                    </div>
                    <NilaiUjianBadge nilai={u.nilai} />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3 w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setHapusTarget({ jenis: 'ujian', data: u })}
                    aria-label={`Hapus ujian ${u.siswaNama} baris ${idx + 1}`}
                  >
                    <Trash2 className="h-4 w-4" /> Hapus
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(hapusTarget)}
        onOpenChange={(open) => !open && !hapusLoading && setHapusTarget(null)}
        title={hapusTarget?.jenis === 'tp' ? 'Hapus TP?' : 'Hapus Ujian?'}
        description={
          hapusTarget?.jenis === 'tp'
            ? `Hapus TP "${hapusTarget.teks}"? TP yang belum dipakai pada nilai ujian saja yang dapat dihapus.`
            : hapusTarget
              ? `Hapus ujian ${hapusTarget.data.siswaNama} (${hapusTarget.data.jenis}, ${formatTanggalIndo(hapusTarget.data.tanggal)})? Data akan hilang dari rekapan admin.`
              : ''
        }
        confirmText="Hapus"
        onConfirm={submitHapus}
        loading={hapusLoading}
      />
    </div>
  )
}
