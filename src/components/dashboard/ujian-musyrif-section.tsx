'use client'

/**
 * Section Ujian (musyrif) — wizard dua tahap:
 * 1. Tujuan Pembelajaran (TP): musyrif wajib menyimpan MINIMAL 2 TP sebelum
 *    bisa mencatat ujian siswa. TP tersimpan dapat ditambah, DIUBAH (edit
 *    inline), dan DIHAPUS (hanya bila belum dipakai pada nilai ujian).
 * 2. Input Nilai Ujian: muncul setelah syarat TP terpenuhi — TABEL LIST SEMUA
 *    siswa halaqoh dengan kolom nilai per TP + kolom Nilai Ujian + Rata-Rata
 *    otomatis. Satu siswa = satu record ujian per tahun ajaran & satu nilai
 *    ujian per semester: nilai tersimpan selalu TAMPIL di form, dapat DIEDIT
 *    lalu disimpan ulang (upsert) — tanpa kunci, tanpa duplikat record.
 * Menu ini hanya aktif bila admin mengaktifkannya (Setting 'ujian_musyrif_aktif').
 */
import { useCallback, useEffect, useState } from 'react'
import {
  BellRing,
  BookOpenCheck,
  CalendarRange,
  Check,
  Copy,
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
import { labelTahunAjaran } from '@/lib/format'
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

/** Target gabungan untuk dialog konfirmasi hapus (TP). */
type HapusTarget = { jenis: 'tp'; id: string; teks: string }

/** Jenis ujian default untuk catatan batch — kolom input jenis dihapus dari UI. */
const JENIS_UJIAN_DEFAULT = 'Ujian Semester'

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
  const [tanggal] = useState(hariIniWib())
  const [nilaiList, setNilaiList] = useState<Record<string, Record<string, string>>>({})
  // Nilai Ujian per siswa — SATU nilai per semester; tersimpan selalu tampil di
  // form dan dapat diedit lalu disimpan ulang (tanpa kunci).
  const [nilaiUjianMap, setNilaiUjianMap] = useState<Record<string, number>>({})
  const [nilaiUjianInput, setNilaiUjianInput] = useState<Record<string, string>>({})
  const [submitLoading, setSubmitLoading] = useState(false)

  const [hapusTarget, setHapusTarget] = useState<HapusTarget | null>(null)
  const [hapusLoading, setHapusLoading] = useState(false)

  useEffect(() => {
    let mounted = true
    setLoading(true)
    api<UjianMusyrifData>('/api/ujian/musyrif')
      .then((d) => {
        if (mounted) setData(d)
        // Prefill form dengan nilai TP yang sudah tersimpan (per siswa: record
        // terbaru) — nilai tampil di form dan dapat diedit lalu disimpan ulang.
        const prefill: Record<string, Record<string, string>> = {}
        for (const u of [...d.items].sort((a, b) => (a.tanggal < b.tanggal ? 1 : -1))) {
          if (prefill[u.siswaId]) continue
          const m: Record<string, string> = {}
          for (const n of u.nilaiTp ?? []) m[n.tpId] = String(n.nilai)
          if (Object.keys(m).length > 0) prefill[u.siswaId] = m
        }
        if (mounted) setNilaiList(prefill)
        // Peta Nilai Ujian semester aktif — satu nilai per siswa, selalu tampil & dapat diperbarui.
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
      await api(`/api/ujian/tp/${hapusTarget.id}`, { method: 'DELETE' })
      setData((prev) =>
        prev ? { ...prev, tp: prev.tp.filter((t) => t.id !== hapusTarget.id) } : prev
      )
      toast.success('TP dihapus')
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
    // Nilai Ujian: simpan/perbarui semua siswa yang kolomnya terisi (overwrite).
    const siswaNilaiUjian = (data?.siswa ?? []).filter(
      (s) => (nilaiUjianInput[s.id] ?? '').trim() !== ''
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
          body: { tanggal, jenis: JENIS_UJIAN_DEFAULT, rows },
        })
        setData((prev) => {
          if (!prev) return prev
          // Simpan ulang = update record yang sama — gabungkan berdasarkan id
          // agar daftar tidak berisi duplikat.
          const ids = new Set(hasil.ujian.map((u) => u.id))
          const sisa = prev.items.filter((i) => !ids.has(i.id))
          return { ...prev, items: [...hasil.ujian, ...sisa] }
        })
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
          ? `${jumlah} ujian siswa tersimpan — Nilai Ujian ${nilaiUjianTersimpan} siswa tersimpan`
          : jumlah > 0
            ? `${jumlah} ujian siswa tersimpan`
            : `Nilai Ujian ${nilaiUjianTersimpan} siswa tersimpan`,
        { description: `${JENIS_UJIAN_DEFAULT} — tahun ajaran & semester aktif` }
      )
      // Nilai tetap tampil di form (prefill) — bisa dilihat & diedit lagi.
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
                <Plus className="h-4 w-4" /> Input Nilai Ujian
              </p>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                {data.siswa.length} siswa
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Isi nilai TP per siswa pada tabel — satu kolom untuk setiap TP yang diinput — lalu
              Nilai Ujian (satu nilai per semester). Nilai Rata-rata terhitung otomatis dari rata TP
              dan Nilai Ujian. Nilai yang sudah tersimpan tampil di tabel dan dapat diubah lalu
              disimpan ulang; baris yang dibiarkan kosong dilewati.
            </p>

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
                      <th
                        className="px-3 py-2 font-medium"
                        title="Satu nilai per siswa per semester — tersimpan selalu tampil dan dapat diperbarui"
                      >
                        Nilai Ujian
                      </th>
                      <th
                        className="px-3 py-2 font-medium"
                        title="Rata-rata nilai TP dan Nilai Ujian — sama dengan NILAI RATA-RATA di raport"
                      >
                        Rata-Rata
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.siswa.map((s) => {
                      const rata = rataBaris(s.id)
                      // Nilai ujian efektif: tersimpan (terkunci) atau yang sedang diketik.
                      const nUInput = (nilaiUjianInput[s.id] ?? '').trim()
                      const nU =
                        nilaiUjianMap[s.id] ??
                        (nUInput !== '' && Number.isFinite(Number(nUInput)) ? Number(nUInput) : null)
                      const rataGabungan =
                        rata !== null && nU !== null ? (rata + nU) / 2 : rata !== null ? rata : nU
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
                          <td className="px-3 py-2">
                            {/* Nilai tersimpan tampil sebagai nilai awal — selalu bisa diedit. */}
                            <Input
                              type="number"
                              min={0}
                              max={100}
                              placeholder="0–100"
                              className="w-24"
                              value={
                                nilaiUjianInput[s.id] ??
                                (nilaiUjianMap[s.id] !== undefined ? String(nilaiUjianMap[s.id]) : '')
                              }
                              onChange={(e) =>
                                setNilaiUjianInput((prev) => ({ ...prev, [s.id]: e.target.value }))
                              }
                              aria-label={`Nilai ujian ${s.nama}`}
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            {rataGabungan !== null && Number.isFinite(rataGabungan) ? (
                              <NilaiUjianBadge nilai={rataGabungan} />
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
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

      <ConfirmDialog
        open={Boolean(hapusTarget)}
        onOpenChange={(open) => !open && !hapusLoading && setHapusTarget(null)}
        title="Hapus TP?"
        description={
          hapusTarget
            ? `Hapus TP "${hapusTarget.teks}"? TP yang belum dipakai pada nilai ujian saja yang dapat dihapus.`
            : ''
        }
        confirmText="Hapus"
        onConfirm={submitHapus}
        loading={hapusLoading}
      />
    </div>
  )
}
