'use client'

/**
 * Section Hasil Ujian (musyrif) — tampil sebagai menu dashboard bila admin
 * mengaktifkan menu Ujian. Isinya rekap nilai seluruh siswa binaan pada tahun
 * ajaran aktif, DIURUT dari nilai tertinggi:
 *  - 3 teratas → tombol "Cetak Sertifikat" (A4 landscape, peringkat & nilai);
 *  - semua baris → tombol "Cetak Raport" (A4 portrait, rincian per ujian & TP).
 * Cetak memakai Dialog preview (iframe) lalu window.print() — tanpa file server.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Award, Printer, RotateCcw, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/client'
import { formatTanggalIndo, labelTahunAjaran } from '@/lib/format'
import { htmlRaportBaru } from '@/lib/raport'
import type { HasilUjianData, HasilUjianItem, RaportConfig, UjianItem } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ConfirmDialog, EmptyState, LoadingBlock, SectionHeader } from '@/components/dashboard/ui-helpers'

/** Jumlah peringkat teratas yang dapat mencetak sertifikat. */
const JUMLAH_SERTIFIKAT = 3

/** Konfigurasi raport kosong — dipakai bila GET pengaturan belum tersedia. */
// Identitas Ketua Program Qur'an dipermanenkan (tak lagi diatur admin).
const KETUA_PROGRAM = { nama: 'M. Ridwan S., S.Pd., M.Pd., C.LQ., C.PQT.', nip: '-' }

const CFG_KOSONG: RaportConfig = {
  catatan: {},
  kota: '',
  ketuaNama: '',
  ketuaNip: '',
  kop1: '',
  kop2: '',
  kopProgram: '',
  kopAlamat: '',
}

/** Warna badge peringkat: 1 emas, 2 perak, 3 perunggu. */
function RankBadge({ rank }: { rank: number }) {
  const cls =
    rank === 1
      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
      : rank === 2
        ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
        : 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300'
  return (
    <span
      className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold tabular-nums ${cls}`}
      aria-label={`Peringkat ${rank}`}
    >
      {rank}
    </span>
  )
}

/** Warna nilai: < 60 merah, 60–79 amber, >= 80 hijau. */
function NilaiBadge({ nilai }: { nilai: number }) {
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

/** Escape teks untuk disisipkan ke HTML cetak. */
/** Baca file dari public/ sebagai data URI (logo pada dokumen cetak & pratinjau). */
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

function esc(t: string): string {
  return t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Gaya dasar dokumen cetak (dua varian orientasi). */
const GAYA = (extra: string) => `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Times New Roman', Georgia, serif; color: #1a1a1a; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #444; padding: 6px 8px; font-size: 12px; vertical-align: top; }
  th { background: #f0f0f0; text-align: left; }
  ${extra}
`

/** HTML sertifikat penghargaan (A4 landscape). */
function htmlSertifikat(o: {
  nama: string
  halaqoh: string
  rank: number
  rata: number
  jumlah: number
  ta: string
  musyrif: string
}): string {
  const tanggal = formatTanggalIndo(new Date().toISOString().slice(0, 10))
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Sertifikat ${esc(o.nama)}</title>
<style>${GAYA(`
  @page { size: A4 landscape; margin: 10mm; }
  .bingkai { border: 4px double #8a6d1d; border-radius: 8px; padding: 6px; height: 100%; }
  .dalam { border: 1px dashed #b5942e; border-radius: 6px; padding: 24px 36px; text-align: center; height: 100%; }
  .kop { letter-spacing: 4px; font-size: 13px; color: #8a6d1d; }
  h1 { font-size: 40px; letter-spacing: 6px; margin: 10px 0 2px; color: #6b5416; }
  h2 { font-size: 18px; font-weight: normal; color: #555; margin-bottom: 26px; }
  .diberikan { font-size: 15px; color: #555; }
  .nama { font-size: 34px; font-weight: bold; margin: 10px 0 4px; border-bottom: 2px solid #b5942e; display: inline-block; padding: 0 24px 6px; }
  .halaqoh { font-size: 14px; color: #555; margin-bottom: 24px; }
  .isi { font-size: 15px; line-height: 1.8; }
  .nilai { font-size: 22px; font-weight: bold; color: #6b5416; }
  .ttd { display: flex; justify-content: space-between; margin-top: 34px; font-size: 14px; }
  .ttd div { width: 40%; }
  .garis { margin-top: 46px; border-top: 1px solid #333; padding-top: 4px; font-weight: bold; }
`)}
</style>
</head><body><div class="bingkai"><div class="dalam">
  <p class="kop">PROGRAM QUR'AN MANDIRI</p>
  <h1>SERTIFIKAT</h1>
  <h2>Penghargaan Hafalan Al-Qur'an</h2>
  <p class="diberikan">Diberikan kepada</p>
  <p class="nama">${esc(o.nama)}</p>
  <p class="halaqoh">${esc(o.halaqoh)}</p>
  <p class="isi">
    atas prestasi hafalan Al-Qur'an dengan <span class="nilai">Peringkat ${o.rank}</span><br/>
    dan rata-rata nilai ujian <span class="nilai">${o.rata}</span>
    dari ${o.jumlah} ujian<br/>
    pada ${esc(labelTahunAjaran(o.ta))} — Masya Allah, pertahankan dan tingkatkan.
  </p>
  <div class="ttd">
    <div>${tanggal}</div>
    <div>Musyrif / Musyrifah<br/><span class="garis" style="display:block">${esc(o.musyrif)}</span></div>
  </div>
</div></div></body></html>`
}

/** HTML raport ujian per siswa (A4 portrait) — rincian seluruh ujian & nilai per TP. */
type CetakState = { judul: string; html: string } | null

export default function HasilUjianSection() {
  const [data, setData] = useState<HasilUjianData | null>(null)
  const [loading, setLoading] = useState(true)
  const [cetak, setCetak] = useState<CetakState>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)

  // Pengaturan raport (catatan per siswa + kop instansi + tanda tangan).
  const [cfg, setCfg] = useState<RaportConfig | null>(null)
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  // Watermark cover raport (logo lembaga, public/images/watermark-raport.png).
  const [watermarkUrl, setWatermarkUrl] = useState<string | null>(null)
  // Logo tambahan header raport: Kemenag (kiri-1) & Oemah Pecinta Qur'an (kanan).
  const [kopKemenag, setKopKemenag] = useState<string | null>(null)
  const [kopOemah, setKopOemah] = useState<string | null>(null)
  // Gabungan dua logo lembaga untuk pojok kiri atas cover raport.
  const [coverLogo, setCoverLogo] = useState<string | null>(null)
  // Gambar kop instansi utuh untuk header halaman 2 raport.
  const [kopBanner, setKopBanner] = useState<string | null>(null)
  // Dialog raport: siswa yang sedang dicetak + form catatan & setelan.
  const [raportItem, setRaportItem] = useState<HasilUjianItem | null>(null)
  const [catatanForm, setCatatanForm] = useState('')
  const [formKop, setFormKop] = useState({
    kota: '',
    ketuaNama: '',
    ketuaNip: '',
    kop1: '',
    kop2: '',
    kopProgram: '',
    kopAlamat: '',
  })
  const [setelanLoading, setSetelanLoading] = useState(false)
  // Nilai ujian semesteran (peta siswaId → nilai) untuk kolom NILAI UJIAN raport;
  // periode aktif dari API yang sama dengan input nilai di section Ujian musyrif.
  const [nilaiUjianMap, setNilaiUjianMap] = useState<Record<string, number>>({})
  const [hapusTarget, setHapusTarget] = useState<HasilUjianItem | null>(null)
  const [hapusLoading, setHapusLoading] = useState(false)
  const iframeRaportRef = useRef<HTMLIFrameElement>(null)

  // Dokumen cetak dimuat lewat Blob URL (bukan atribut srcdoc — beberapa
  // browser tidak mem-parse srcdoc yang di-set React, sehingga pratinjau
  // tampil kosong).
  const urlCetak = useMemo(
    () => (cetak ? URL.createObjectURL(new Blob([cetak.html], { type: 'text/html' })) : ''),
    [cetak],
  )
  useEffect(() => () => { if (urlCetak) URL.revokeObjectURL(urlCetak) }, [urlCetak])

  const muat = useCallback(() => {
    setLoading(true)
    api<HasilUjianData>('/api/ujian/hasil')
      .then((d) => {
        setData(d)
        const qSem = d.semester === 1 || d.semester === 2 ? `?semester=${d.semester}` : ''
        api<{ nilai: Record<string, number> }>(`/api/ujian/nilai-ujian${qSem}`)
          .then((n) => setNilaiUjianMap(n.nilai ?? {}))
          .catch(() => {})
      })
      .catch((err: Error) => toast.error(err.message))
      .finally(() => setLoading(false))
    api<RaportConfig>('/api/ujian/raport-config')
      .then(setCfg)
      .catch(() => {})
  }, [])

  useEffect(muat, [muat])

  // Logo aplikasi (public/logo.png) + logo kop baru (Kemenag & Oemah) — data URI
  // agar ikut tercetak pada dokumen raport.
  useEffect(() => {
    Promise.all([
      bacaDataUri('/logo.png'),
      bacaDataUri('/images/kop-kemenag.png'),
      bacaDataUri('/images/kop-oemah.png'),
      bacaDataUri('/images/cover-logo-gabungan.png'),
      bacaDataUri('/assets/aistudio/Screenshot_2026-12-10_081553_247ac3a2.png'),
    ]).then(([logo, kemenag, oemah, cover, banner]) => {
      if (logo) setLogoUrl(logo)
      setKopKemenag(kemenag)
      setKopOemah(oemah)
      setCoverLogo(cover)
      setKopBanner(banner)
    })
  }, [])

  // Watermark cover raport (logo lembaga yang diunggah pengguna).
  useEffect(() => {
    bacaDataUri('/images/watermark-raport.png').then((v) => v && setWatermarkUrl(v))
  }, [])

  /** Rata-rata nilai per TP (kompetensi) dari seluruh ujian siswa, urut TP. */
  const rowsTp = (item: HasilUjianItem) => {
    const map = new Map<string, { teks: string; sum: number; c: number }>()
    for (const d of item.detail) {
      for (const n of d.nilaiTp ?? []) {
        const cur = map.get(n.tpId)
        if (cur) {
          cur.sum += n.nilai
          cur.c += 1
        } else {
          map.set(n.tpId, { teks: n.teks, sum: n.nilai, c: 1 })
        }
      }
    }
    return [...map.values()].map((r) => ({ kompetensi: r.teks, nilai: r.sum / r.c }))
  }

  const bukaRaport = (item: HasilUjianItem) => {
    const c = cfg ?? CFG_KOSONG
    setRaportItem(item)
    setCatatanForm(c.catatan?.[item.siswaId] ?? '')
    setFormKop({
      kota: c.kota,
      ketuaNama: c.ketuaNama,
      ketuaNip: c.ketuaNip,
      kop1: c.kop1,
      kop2: c.kop2,
      kopProgram: c.kopProgram,
      kopAlamat: c.kopAlamat,
    })
  }

  /** Simpan catatan + pengaturan kop & tanda tangan, lalu perbarui cache lokal. */
  const simpanSetelanRaport = async () => {
    if (!raportItem) return
    setSetelanLoading(true)
    try {
      await api('/api/ujian/raport-config', {
        method: 'POST',
        body: { siswaId: raportItem.siswaId, catatan: catatanForm, ...formKop },
      })
      const sebelum = cfg ?? CFG_KOSONG
      setCfg({
        ...sebelum,
        catatan: { ...sebelum.catatan, [raportItem.siswaId]: catatanForm },
        ...formKop,
      })
      toast.success('Catatan & pengaturan raport tersimpan')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSetelanLoading(false)
    }
  }

  // Pratinjau raport (cover + isi) diperbarui langsung mengikuti form.
  const htmlRaportLive = useMemo(() => {
    if (!raportItem) return ''
    return htmlRaportBaru({
      nis: raportItem.nis,
      nama: raportItem.siswaNama,
      kelas: raportItem.kelas,
      program: raportItem.program,
      halaqoh: raportItem.halaqohNama,
      musyrif: data?.musyrifNama ?? '',
      ta: data?.tahunAjaran ?? '',
      semesterTa: data?.semester ?? null,
      logoKemenag: kopKemenag,
      logoKanan: kopOemah,
      logoCover: coverLogo,
      tanggalCetak: new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10),
      tanggalUjianAkhir: raportItem.detail?.[0]?.tanggal || '',
      rows: rowsTp(raportItem),
      rataTotal: raportItem.rataNilai,
      nilaiUjian: nilaiUjianMap[raportItem.siswaId] ?? null,
      catatan: catatanForm,
      kota: formKop.kota,
      ketuaNama: KETUA_PROGRAM.nama,
      ketuaNip: KETUA_PROGRAM.nip,
      kop1: formKop.kop1,
      kop2: formKop.kop2,
      kopProgram: formKop.kopProgram,
      kopAlamat: formKop.kopAlamat,
      logo: logoUrl,
      watermark: watermarkUrl,
      kopBanner:
        kopBanner ||
        (typeof window !== 'undefined'
          ? `${window.location.origin}/assets/aistudio/Screenshot_2026-12-10_081553_247ac3a2.png`
          : null),
    })
  }, [raportItem, catatanForm, formKop, logoUrl, watermarkUrl, kopKemenag, kopOemah, coverLogo, kopBanner, nilaiUjianMap, data])

  const urlRaport = useMemo(
    () => (htmlRaportLive ? URL.createObjectURL(new Blob([htmlRaportLive], { type: 'text/html' })) : ''),
    [htmlRaportLive]
  )
  useEffect(
    () => () => {
      if (urlRaport) URL.revokeObjectURL(urlRaport)
    },
    [urlRaport]
  )

  /** Cetak raport — simpan catatan/setelan dulu agar tidak hilang. */
  const cetakRaport = async () => {
    if (setelanLoading) return
    await simpanSetelanRaport()
    iframeRaportRef.current?.contentWindow?.print()
  }

  const bukaSertifikat = (item: HasilUjianItem, rank: number) => {
    setCetak({
      judul: `Sertifikat — ${item.siswaNama} (Peringkat ${rank})`,
      html: htmlSertifikat({
        nama: item.siswaNama,
        halaqoh: item.halaqohNama,
        rank,
        rata: item.rataNilai,
        jumlah: item.jumlahUjian,
        ta: data?.tahunAjaran ?? '',
        musyrif: data?.musyrifNama ?? '',
      }),
    })
  }

  const cetakSekarang = () => {
    iframeRef.current?.contentWindow?.print()
  }

  /** Hapus nilai TP (Ujian + NilaiTp) dan Nilai Ujian siswa agar kembali seperti belum diinput. */
  const submitHapus = async () => {
    if (!hapusTarget) return
    setHapusLoading(true)
    try {
      await api(`/api/ujian/hasil?siswaId=${encodeURIComponent(hapusTarget.siswaId)}`, {
        method: 'DELETE',
      })
      setData((prev) =>
        prev ? { ...prev, items: prev.items.filter((i) => i.siswaId !== hapusTarget.siswaId) } : prev
      )
      setNilaiUjianMap((prev) => {
        const next = { ...prev }
        delete next[hapusTarget.siswaId]
        return next
      })
      toast.success(`Nilai TP & ujian ${hapusTarget.siswaNama} dihapus`)
      setHapusTarget(null)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setHapusLoading(false)
    }
  }

  if (loading && !data) return <LoadingBlock label="Memuat hasil ujian…" />
  if (!data) return null

  const detailTerakhir = (d: UjianItem[]) => d[0]?.tanggal ?? null

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Hasil Ujian"
        description={
          data.tahunAjaran
            ? `Rekap nilai ujian hafalan binaan Anda pada ${labelTahunAjaran(data.tahunAjaran)}, terurut dari nilai tertinggi. ${JUMLAH_SERTIFIKAT} teratas dapat mencetak sertifikat, dan setiap siswa dapat mencetak raport.`
            : 'Rekap nilai ujian hafalan binaan Anda.'
        }
      >
        <Button variant="outline" size="sm" onClick={muat} disabled={loading}>
          <RotateCcw className="h-4 w-4" /> Muat ulang
        </Button>
      </SectionHeader>

      {!data.aktif ? (
        <Card className="gap-0 p-4">
          <p className="text-sm text-muted-foreground">
            Menu Ujian sedang dinonaktifkan admin — hasil tidak diperbarui.
          </p>
        </Card>
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<Award className="h-10 w-10 text-muted-foreground" />}
          title="Belum ada hasil ujian"
          description="Belum ada ujian yang tercatat pada tahun ajaran ini. Catat ujian siswa lewat menu Ujian, hasilnya akan muncul di sini."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Card className="gap-0 p-4">
              <p className="text-2xl font-bold tabular-nums">{data.items.length}</p>
              <p className="mt-1 text-xs text-muted-foreground">Siswa Diujikan</p>
            </Card>
            <Card className="gap-0 p-4">
              <p className="text-2xl font-bold tabular-nums">
                {data.items.reduce((s, i) => s + i.jumlahUjian, 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Total Ujian</p>
            </Card>
            <Card className="gap-0 p-4">
              <p className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {data.items[0]?.rataNilai ?? '—'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Nilai Tertinggi ({data.items[0]?.siswaNama ?? '—'})
              </p>
            </Card>
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16 text-center">Peringkat</TableHead>
                    <TableHead>Siswa</TableHead>
                    <TableHead className="text-center">Ujian</TableHead>
                    <TableHead className="text-center">Ujian Terakhir</TableHead>
                    <TableHead className="text-center">Rata-rata</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((item, idx) => {
                    const rank = idx + 1
                    const layakSertifikat = rank <= JUMLAH_SERTIFIKAT
                    return (
                      <TableRow key={item.siswaId}>
                        <TableCell className="text-center">
                          <RankBadge rank={rank} />
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{item.siswaNama}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.halaqohNama || '—'}
                          </p>
                        </TableCell>
                        <TableCell className="text-center tabular-nums">{item.jumlahUjian}</TableCell>
                        <TableCell className="text-center text-xs text-muted-foreground">
                          {detailTerakhir(item.detail)
                            ? formatTanggalIndo(detailTerakhir(item.detail) as string)
                            : '—'}
                        </TableCell>
                        <TableCell className="text-center">
                          <NilaiBadge nilai={item.rataNilai} />
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1.5">
                            {layakSertifikat ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8"
                                onClick={() => bukaSertifikat(item, rank)}
                              >
                                <Award className="h-3.5 w-3.5" /> Sertifikat
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8"
                              onClick={() => bukaRaport(item)}
                            >
                              <Printer className="h-3.5 w-3.5" /> Raport
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => setHapusTarget(item)}
                              aria-label={`Delete nilai ${item.siswaNama}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}

      {/* Preview cetak (sertifikat) */}
      <Dialog open={cetak !== null} onOpenChange={(v) => !v && setCetak(null)}>
        <DialogContent className="flex h-[85vh] max-w-4xl flex-col">
          <DialogHeader>
            <DialogTitle>{cetak?.judul}</DialogTitle>
            <DialogDescription>
              Periksa tampilan dokumen, lalu tekan Cetak untuk mencetak atau menyimpan sebagai PDF.
            </DialogDescription>
          </DialogHeader>
          <iframe
            ref={iframeRef}
            title="Pratinjau cetak"
            src={urlCetak}
            className="min-h-0 w-full flex-1 rounded-md border bg-white"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCetak(null)}>
              Tutup
            </Button>
            <Button onClick={cetakSekarang}>
              <Printer className="h-4 w-4" /> Cetak
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog raport (format Pencapaian Kompetensi): form catatan ustadz/ah +
          pengaturan kop & tanda tangan + pratinjau live (cover + isi). */}
      <Dialog open={raportItem !== null} onOpenChange={(v) => !v && setRaportItem(null)}>
        <DialogContent className="flex h-[92vh] max-w-4xl flex-col">
          <DialogHeader>
            <DialogTitle>Raport — {raportItem?.siswaNama}</DialogTitle>
            <DialogDescription>
              Isi catatan ustadz/ah (tersimpan per siswa), periksa pratinjau cover &amp; raport,
              lalu Cetak.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[36vh] space-y-3 overflow-y-auto rounded-md border bg-muted/30 p-3 pr-1">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Catatan Ustadz/Ah</label>
              <Textarea
                rows={3}
                value={catatanForm}
                onChange={(e) => setCatatanForm(e.target.value)}
                placeholder="mis. Hafalan ananda sudah lumayan bagus, tetap jaga muroja'ah di rumah. Baarakallahu Fiik."
              />
            </div>          </div>
          <iframe
            ref={iframeRaportRef}
            title="Pratinjau raport"
            src={urlRaport}
            className="min-h-0 w-full flex-1 rounded-md border bg-white"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRaportItem(null)}>
              Tutup
            </Button>
            <Button variant="outline" onClick={simpanSetelanRaport} disabled={setelanLoading}>
              <Save className="h-4 w-4" /> Simpan
            </Button>
            <Button onClick={cetakRaport} disabled={setelanLoading}>
              <Printer className="h-4 w-4" /> Cetak
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(hapusTarget)}
        onOpenChange={(open) => !open && !hapusLoading && setHapusTarget(null)}
        title="Hapus Nilai TP & Ujian?"
        description={
          hapusTarget
            ? `Hapus seluruh nilai TP dan nilai ujian milik ${hapusTarget.siswaNama}? Setelah dihapus, nilai pada menu Ujian kembali kosong seperti belum diinput.`
            : ''
        }
        confirmText="Delete"
        onConfirm={submitHapus}
        loading={hapusLoading}
      />
    </div>
  )
}
