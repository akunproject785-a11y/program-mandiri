/**
 * Mesin cetak raport format "Pencapaian Kompetensi Peserta Didik" (A4, 2 halaman
 * = cover + isi), mengikuti contoh dokumen yang diberikan pengguna:
 *  - Cover: logo, kotak program, judul "LAPORAN HASIL BELAJAR SISWA", watermark,
 *    identitas siswa dalam kotak label hitam.
 *  - Isi: kop instansi, tabel NO | KOMPETENSI | NILAI | PREDIKAT | DESKRIPSI
 *    (kompetensi = TP milik musyrif; deskripsi mengikuti nilai), baris
 *    NILAI RATA-RATA, Keterangan Nilai, CATATAN USTADZ/AH, dan tiga blok
 *    tanda tangan (Wali Murid / Ketua Program / Musyrif-ah).
 * Predikat mengikuti keterangan nilai: 90-100 Mumtaz, 80-89 Jayyid Jiddan,
 * 70-79 Jayyid, 60-70 Maqbul, < 60 Rosib.
 */

/** Predikat dari rata-rata nilai TP (skala keterangan nilai pada raport). */
export function predikatDari(nilai: number): string {
  if (nilai >= 90) return 'Mumtaz'
  if (nilai >= 80) return 'Jayyid Jiddan'
  if (nilai >= 70) return 'Jayyid'
  if (nilai >= 60) return 'Maqbul'
  return 'Rosib'
}

/** Awalan deskripsi mengikuti ketentuan nilai dari pengguna. */
export function prefixDeskripsi(nilai: number): string {
  if (nilai >= 95) return 'Ananda sangat baik dalam '
  if (nilai >= 85) return 'Ananda baik dalam '
  if (nilai >= 75) return 'Ananda cukup baik dalam '
  return 'Ananda perlu bimbingan dalam '
}

/** Buang awalan subjek ("Siswa dapat/mampu/bisa", "Ananda ...") dari teks TP mentah. */
function buangAwalanSiswa(tp: string): string {
  let t = String(tp ?? '').trim()
  for (const awalan of ['Siswa dapat ', 'Siswa mampu ', 'Siswa bisa ', 'Ananda dapat ', 'Ananda mampu ', 'Siswa ']) {
    if (t.toLowerCase().startsWith(awalan.toLowerCase())) {
      t = t.slice(awalan.length)
      break
    }
  }
  return t
}

/** Ubah teks TP menjadi lanjutan deskripsi: buang awalan "Siswa dapat/mampu/bisa" dsb. */
export function teksDeskripsi(tp: string): string {
  let t = buangAwalanSiswa(tp)
  if (t.length > 0) t = t.charAt(0).toLowerCase() + t.slice(1)
  return t.replace(/[.,;]+$/, '')
}

/** Baris KOMPETENSI raport: selalu "Siswa dapat " + TP, tanpa dobel awalan subjek. */
export function kalimatKompetensi(tp: string): string {
  const t = buangAwalanSiswa(tp)
  if (!t) return 'Siswa dapat ...'
  // Akronim (dua huruf kapital berurutan, mis. "TP") tetap kapital; selain itu
  // huruf pertama TP dikecilkan agar mengikuti "Siswa dapat".
  const lanjutan = /^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1)
  return `Siswa dapat ${lanjutan}`
}

/** Nilai dengan 2 desimal gaya Indonesia ("90,54"). */
export function formatNilai2(n: number): string {
  return n.toFixed(2).replace('.', ',')
}

/** Semester dari tanggal ujian: bulan 7-12 = I (SATU), 1-6 = II (DUA). */
export function semesterDari(tanggal: string): string {
  const bulan = Number((tanggal || '').slice(5, 7)) || 1
  return bulan >= 7 ? 'I (SATU)' : 'II (DUA)'
}

/** Label TA murni tanpa kata "Tahun Ajaran" (untuk kolom TAHUN AJARAN). */
export function labelTaMurni(ta: string): string {
  return String(ta ?? '').replace(/^tahun\s*ajaran[:\s]*/i, '').trim()
}

const BULAN_INDO = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

/** Tanggal ISO "YYYY-MM-DD" → "17 Juni 2026" (bahan TTD raport). */
export function formatTanggalCetak(iso: string): string {
  const s = String(iso ?? '')
  const [y, m, d] = s.split('-').map((x) => Number(x))
  if (!y || !m || !d) return s
  return `${d} ${BULAN_INDO[m - 1]} ${y}`
}

/** Escape HTML — tahan terhadap null/undefined (data API bisa kosong). */
function esc(t: string): string {
  return String(t ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const GAYA = (extra: string) => `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Times New Roman', Georgia, serif; color: #111; }
  table { width: 100%; border-collapse: collapse; }
  .page { page-break-after: always; }
  .page:last-child { page-break-after: auto; }
  ${extra}
`

/** Satu logo aplikasi (data URI) dipakai di kop & cover; null bila belum termuat. */
export type OpsiRaport = {
  nis: string
  nama: string
  kelas: string
  program: string
  halaqoh: string
  musyrif: string
  musyrifNik?: string
  ta: string
  tanggalCetak: string
  /** Rata-rata nilai per TP (kompetensi), urut sesuai TP. */
  rows: { kompetensi: string; nilai: number }[]
  /** Nilai ujian semesteran siswa (diisi 1× per TA+semester); null = belum diisi. */
  nilaiUjian?: number | null
  rataTotal: number
  catatan: string
  kota: string
  ketuaNama: string
  ketuaNip: string
  kop1: string
  kop2: string
  kopProgram: string
  kopAlamat: string
  logo: string | null
  /** Gambar watermark besar di tengah cover (logo lembaga); fallback ke logo. */
  watermark: string | null
  /** Tanggal ujian terakhir siswa (ISO) — dasar penentuan SEMESTER di raport. */
  tanggalUjianAkhir?: string
  /** Semester TA aktif dari pilihan admin saat publikasi (1 = ganjil, 2 = genap); null = hitung dari tanggal. */
  semesterTa?: number | null
  /** Logo Kemenag — kiri pertama header (samping logo madrasah); null = hanya logo utama. */
  logoKemenag?: string | null
  /** Logo kanan header (Oemah Pecinta Qur'an); null = memakai logo utama di kanan. */
  logoKanan?: string | null
  /** Gabungan dua logo lembaga untuk pojok kiri atas cover; null = memakai logo utama. */
  logoCover?: string | null
  /** Gambar kop instansi utuh (data URI / URL) menggantikan kop HTML bila tersedia. */
  kopBanner?: string | null
  /** Gambar tanda tangan Ketua Program Qur'an (data URI / URL). */
  ttdKetua?: string | null
}

function kopInstansi(o: OpsiRaport): string {
  if (o.kopBanner) {
    return `<div style="width:100%">
      <img src="${o.kopBanner}" alt="Kop Instansi" style="display:block;width:100%;height:auto" />
    </div>`
  }
  // Header persis contoh lembaga: dua logo kiri (Kemenag + madrasah), teks tengah
  // dengan PROGRAM besar tinta gelap, logo Oemah Pecinta Qur'an menempel tepi kanan,
  // garis dekoratif berkotak mulai dari tepi kiri halaman. Proporsi & posisi diukur
  // dari lampiran (skala 794/2422): logo kiri tinggi ±72px, Oemah ±85px, PROGRAM ±36px.
  const PAD = 49 // padding halaman kiri/kanan 13mm ≈ 49px — full-bleed via margin negatif
  const gelap = '#1e1a17'
  const logoUtama = o.logo
    ? `<img src="${o.logo}" alt="Logo" style="width:62px;height:58px;object-fit:contain" />`
    : ''
  const logoKemenag = o.logoKemenag
    ? `<img src="${o.logoKemenag}" alt="Logo Kemenag" style="width:52px;height:58px;object-fit:contain" />`
    : ''
  const logoKananSrc = o.logoKanan || o.logo
  const logoKanan = logoKananSrc
    ? `<img src="${logoKananSrc}" alt="Logo" style="width:108px;height:68px;object-fit:contain" />`
    : ''
  const tengahAda = o.kop1 || o.kop2 || o.kopAlamat
  const sans = `font-family:'Segoe UI',Arial,Helvetica,sans-serif;`
  const programStyle = `font-family:'Arial Black','Segoe UI',Arial,sans-serif;font-size:36px;font-weight:900;letter-spacing:1px;color:${gelap};line-height:1.1;margin:2px 0`
  const tengah = tengahAda
    ? `<div style="${sans}font-size:14px;font-weight:bold;letter-spacing:.3px;color:${gelap}">${esc(o.kop1.toUpperCase())}</div>
       <div style="${sans}font-size:14px;font-weight:bold;letter-spacing:.3px;color:${gelap}">${esc(o.kop2.toUpperCase())}</div>
       <div style="${programStyle}">${esc(o.kopProgram.toUpperCase() || "PROGRAM QUR'AN")}</div>`
    : `<div style="${programStyle}">${esc(o.kopProgram.toUpperCase() || "PROGRAM QUR'AN")}</div>`
  // Garis dekoratif berkotak: menempel tepi kiri halaman, kotak kecil di ujungnya;
  // sejajar dengan alamat yang memanjang di bawah kop.
  const garis = (ml = 0) =>
    `<div style="position:relative;margin-left:${ml}px;width:${124 + ml}px;height:10px;flex:none">
      <div style="position:absolute;left:0;right:12px;top:3.5px;height:3px;background:${gelap}"></div>
      <div style="position:absolute;right:0;top:0.5px;width:9px;height:9px;background:${gelap}"></div>
    </div>`
  const bawah = tengahAda
    ? `<div style="display:flex;align-items:center;gap:10px;margin-top:6px">
      ${garis(-PAD)}
      <div style="${sans}flex:1;text-align:center;font-size:12.5px;color:#222">${esc(o.kopAlamat)}</div>
    </div>`
    : ''
  return `<table style="border:none;width:100%;border-collapse:collapse"><tr>
    <td style="border:none;width:78px;text-align:center;padding:0;vertical-align:middle">
      <div style="margin-left:-${PAD}px;display:flex;align-items:center;justify-content:center;gap:4px">${logoKemenag}${logoUtama}</div>
    </td>
    <td style="border:none;text-align:center;padding:0 2px;vertical-align:middle">${tengah}</td>
    <td style="border:none;width:59px;text-align:right;padding:0;vertical-align:middle">
      <div style="margin-right:-${PAD}px">${logoKanan}</div>
    </td>
  </tr></table>${bawah}`
}

const CSS_RAPORT = GAYA(`
  @page { size: A4 portrait; margin: 0; }
  html, body { width: 210mm; }
  @media screen {
    body { background: #e5e7eb; padding: 12px 0; margin: 0 auto; }
    .page { margin: 0 auto 14px; box-shadow: 0 2px 10px rgba(0, 0, 0, .14); }
  }
  @media print {
    body { background: #fff; padding: 0; }
    .page { margin: 0; box-shadow: none; }
  }
  /* Setiap halaman eksak A4 (210×297mm): cover = halaman 1, isi = halaman 2;
     tinggi tetap + overflow hidden agar konten tidak meluber ke halaman 3. */
  .page { width: 210mm; height: 297mm; padding: 12mm 13mm 9mm; page-break-after: always; position: relative; overflow: hidden; background: #fff; }
  .kop-raport { margin-bottom: 8px; }
  .judul-raport { text-align: center; font-weight: bold; font-size: 15px; text-decoration: underline; margin: 8px 0 12px; }
  .identitas { margin-bottom: 12px; font-size: 13px; }
  .identitas td { border: none; padding: 1.5px 3px; vertical-align: middle; }
  .identitas .lbl { width: 105px; }
  .tabel-utama th, .tabel-utama td { border: 1.2px solid #333; vertical-align: middle; }
  .tabel-utama th { text-align: center; font-size: 12.5px; padding: 6px; font-weight: bold; }
  .tabel-utama td { font-size: 12.5px; padding: 6px 8px; line-height: 1.35; }
  .bawah-raport { margin-top: 14px; page-break-inside: avoid; }
  .bawah-raport td { border: none; vertical-align: top; }
  .box-catatan { border: 1.5px solid #333; }
  .box-catatan .head { text-align: center; font-weight: bold; font-size: 13px; border-bottom: 1.5px solid #333; padding: 3px; }
  .box-catatan .isi { padding: 9px 11px; font-size: 12.5px; text-align: justify; min-height: 96px; }
  .ket-nilai { font-size: 12.5px; }
  .ket-nilai .judul { font-weight: bold; margin-bottom: 4px; }
  .ttd { margin-top: 12px; font-size: 13px; page-break-inside: avoid; width: 100%; }
  .ttd td { border: none; padding: 0 6px; }
  .ttd .garis { margin: 78px auto 0; border-top: 1px solid #333; padding-top: 3px; font-weight: bold; width: 195px; max-width: 100%; text-align: center; }
  .ttd .ttd-img-wrap { height: 92px; margin: 2px 0 -8px; display: flex; align-items: center; justify-content: center; overflow: visible; }
  .ttd .ttd-img-wrap img { height: 96px; max-height: 98px; max-width: 235px; width: auto; object-fit: contain; display: block; }
  .page.cover { padding: 18mm 18mm 14mm; }
  .cover-kotak-program { border: 2px solid #111; border-radius: 6px; padding: 6px 26px; font-size: 16px; font-weight: bold; letter-spacing: 1px; display: inline-block; }
  .cover-judul { text-align: center; font-weight: bold; font-size: 20px; letter-spacing: .5px; margin-top: 24px; line-height: 1.55; }
  /* Watermark di tengah ruang cover, proporsional terhadap jarak judul & identitas. */
  .cover-watermark { position: absolute; top: 47%; left: 0; right: 0; transform: translateY(-50%); text-align: center; }
  .cover-watermark img { width: 62%; opacity: .22; }
  /* Identitas cover: kotak luar saja dengan font hitam semua tanpa border dalam. */
  .cover-identitas { position: absolute; bottom: 30mm; left: 0; right: 0; margin: 0 auto; width: 152mm; border: 2px solid #111; border-radius: 6px; padding: 10px 18px; }
  .cover-identitas table { width: 100%; border: none; border-collapse: collapse; }
  .cover-identitas td { padding: 7px 0; font-size: 15.5px; color: #000; border: none; }
  .cover-identitas .lbl { background: transparent; color: #000; font-weight: bold; text-align: left; width: 46mm; padding: 7px 6px; font-size: 14.5px; letter-spacing: 1.2px; border: none; }
  .cover-identitas .titik { width: 8mm; text-align: center; font-weight: bold; color: #000; border: none; }
  .cover-identitas .val { border: none; color: #000; text-align: left; font-weight: bold; padding: 7px 8px; }
`)

/** Render 2 halaman raport (Cover + Isi) untuk satu siswa. */
function renderHalamanRaport(opsi: OpsiRaport): { nama: string; html: string } {
  // Normalisasi tuntas: field teks dari API bisa null/undefined (Setting/kop
  // belum lengkap, teks TP kosong) — tanpa ini render dialog raport crash.
  const S = (v: string | null | undefined): string => (typeof v === 'string' ? v : '')
  const o: OpsiRaport = {
    ...opsi,
    nis: S(opsi.nis),
    nama: S(opsi.nama),
    kelas: S(opsi.kelas),
    program: S(opsi.program),
    halaqoh: S(opsi.halaqoh),
    musyrif: S(opsi.musyrif),
    musyrifNik: S(opsi.musyrifNik),
    ta: S(opsi.ta),
    tanggalCetak: S(opsi.tanggalCetak),
    catatan: S(opsi.catatan),
    kota: S(opsi.kota),
    ketuaNama: S(opsi.ketuaNama),
    ketuaNip: S(opsi.ketuaNip),
    kop1: S(opsi.kop1),
    kop2: S(opsi.kop2),
    kopProgram: S(opsi.kopProgram),
    kopAlamat: S(opsi.kopAlamat),
    rows: (opsi.rows ?? []).map((r) => ({
      kompetensi: S(r.kompetensi),
      nilai: Number.isFinite(Number(r.nilai)) ? Number(r.nilai) : 0,
    })),
  }
  const rata = Number.isFinite(Number(opsi.rataTotal)) ? Number(opsi.rataTotal) : 0
  // Nilai ujian semesteran (1× per TA+semester): null = belum diisi.
  const nilaiUjian =
    typeof o.nilaiUjian === 'number' && Number.isFinite(o.nilaiUjian) ? o.nilaiUjian : null
  /** Nilai akhir per TP: rata proses & nilai ujian; tanpa nilai ujian → nilai proses. */
  const nilaiRata = (tp: number) => (nilaiUjian === null ? tp : (tp + nilaiUjian) / 2)
  const nilaiAkhir = nilaiRata(rata)
  const predikatRata = predikatDari(nilaiAkhir).toUpperCase()
  // Semester: pilihan admin saat publikasi TA aktif (semesterTa) — fallback ke
  // tanggal ujian terakhir siswa (data), lalu tanggal cetak.
  const semester =
    o.semesterTa === 1
      ? 'I (SATU)'
      : o.semesterTa === 2
        ? 'II (DUA)'
        : semesterDari(o.tanggalUjianAkhir || o.tanggalCetak)

  const barisTp = o.rows
    .map(
      (r, i) => `<tr>
      <td style="text-align:center">${i + 1}</td>
      <td style="text-align:left">${esc(kalimatKompetensi(r.kompetensi))}</td>
      <td style="text-align:center">${esc(formatNilai2(r.nilai))}</td>
      <td style="text-align:center">${esc(predikatDari(r.nilai))}</td>
      <td style="text-align:left">${esc(prefixDeskripsi(r.nilai) + teksDeskripsi(r.kompetensi))}.</td>
    </tr>`
    )
    .join('')

  const barisUjian = `<tr>
      <td style="text-align:center">${o.rows.length + 1}</td>
      <td style="text-align:left">Nilai Ujian</td>
      <td style="text-align:center">${nilaiUjian === null ? '-' : esc(formatNilai2(nilaiUjian))}</td>
      <td style="text-align:center">${nilaiUjian === null ? '-' : esc(predikatDari(nilaiUjian))}</td>
      <td></td>
    </tr>`

  const barisTabel = barisTp + barisUjian

  const keteranganNilai = [
    ['90 - 100', 'Mumtaz'],
    ['80 - 89', 'Jayyid Jiddan'],
    ['70 - 79', 'Jayyid'],
    ['60 - 70', 'Maqbul'],
    ['&lt; 60', 'Rosib'],
  ]
    .map(([r, p]) => `<div style="display:flex;gap:8px"><span style="width:70px">${r}</span><span style="width:14px">:</span><span>${p}</span></div>`)
    .join('')

  const judulCover2 = [o.kopProgram.toUpperCase(), o.kop2.toUpperCase()].filter(Boolean).join(' - ') || "PROGRAM QUR'AN"

  const html = `
<!-- ============ HALAMAN 1: COVER (${esc(o.nama)}) ============ -->
<div class="page cover">
  <table style="border:none"><tr>
    <td style="border:none;width:145px;vertical-align:middle">${o.logoCover || o.logo ? `<img src="${o.logoCover || o.logo}" alt="Logo" style="width:140px;height:68px;object-fit:contain;display:block" />` : ''}</td>
    <td style="border:none;text-align:right;vertical-align:middle"><span class="cover-kotak-program">${esc(o.program.toUpperCase() || "QUR'AN")}</span></td>
  </tr></table>
  <p class="cover-judul">LAPORAN HASIL BELAJAR SISWA<br/>${esc(judulCover2)}</p>
  <div class="cover-watermark">${o.watermark || o.logo ? `<img src="${o.watermark || o.logo}" alt="" />` : ''}</div>
  <div class="cover-identitas">
    <table>
      <tr><td class="lbl">NAMA SISWA</td><td class="titik">:</td><td class="val">${esc(o.nama)}</td></tr>
      <tr><td class="lbl">NOMOR INDUK</td><td class="titik">:</td><td class="val">${esc(o.nis || '-')}</td></tr>
      <tr><td class="lbl">KELAS</td><td class="titik">:</td><td class="val">${esc(o.kelas || '-')}</td></tr>
    </table>
  </div>
</div>

<!-- ============ HALAMAN 2: ISI RAPORT (${esc(o.nama)}) ============ -->
<div class="page isi">
  <div class="kop-raport">${kopInstansi(o)}</div>
  <p class="judul-raport">PENCAPAIAN KOMPETENSI PESERTA DIDIK</p>
  <table class="identitas">
    <tr>
      <td class="lbl">NO. INDUK</td><td>: <b>${esc(o.nis || '-')}</b></td>
      <td class="lbl">PROGRAM</td><td>: <b>${esc(o.program.toUpperCase() || '-')}</b></td>
    </tr>
    <tr>
      <td class="lbl">NAMA</td><td>: <b>${esc(o.nama)}</b></td>
      <td class="lbl">SEMESTER</td><td>: <b>${semester}</b></td>
    </tr>
    <tr>
      <td class="lbl">KELAS</td><td>: <b>${esc(o.kelas || '-')}</b></td>
      <td class="lbl">TAHUN AJARAN</td><td>: <b>${esc(labelTaMurni(o.ta) || '-')}</b></td>
    </tr>
  </table>
  <table class="tabel-utama">
    <thead><tr>
      <th style="width:34px">NO</th>
      <th style="width:27%">KOMPETENSI</th>
      <th style="width:62px">NILAI</th>
      <th style="width:88px">PREDIKAT</th>
      <th>DESKRIPSI</th>
    </tr></thead>
    <tbody>
      ${barisTabel}
      <tr>
        <td colspan="2" style="text-align:center;font-weight:bold">NILAI RATA - RATA</td>
        <td style="text-align:center;font-weight:bold">${esc(formatNilai2(nilaiAkhir))}</td>
        <td colspan="2" style="text-align:center;font-weight:bold">${esc(predikatRata)}</td>
      </tr>
    </tbody>
  </table>
  <table class="bawah-raport">
    <tr>
      <td style="width:37%">
        <div class="ket-nilai">
          <div class="judul">Keterangan Nilai :</div>
          ${keteranganNilai}
        </div>
      </td>
      <td style="padding-left:10px">
        <div class="box-catatan">
          <div class="head">CATATAN USTADZ/AH:</div>
          <div class="isi">${esc(o.catatan)}</div>
        </div>
      </td>
    </tr>
  </table>
  <table class="ttd">
    <tr>
      <td style="width:30%;vertical-align:top;text-align:center">
        Wali Murid
        <div class="garis" style="margin-top:96px">&nbsp;</div>
      </td>
      <td style="width:38%;vertical-align:bottom;text-align:center;padding-top:26px">
        Mengetahui,<br/>Ketua Program Qur'an
        ${o.ttdKetua ? `<div class="ttd-img-wrap"><img src="${o.ttdKetua}" alt="Tanda Tangan Ketua Program Qur'an" /></div>` : ''}
        ${o.ketuaNama
          ? `<div class="garis" style="width:max-content;max-width:100%;white-space:nowrap;font-size:12.5px;margin-left:auto;margin-right:auto${o.ttdKetua ? ';margin-top:0' : ''}">${esc(o.ketuaNama)}</div>`
          : `<div class="garis"${o.ttdKetua ? ' style="margin-top:0"' : ''}>&nbsp;</div>`}
        <div style="font-size:12px">NIM. ${esc(o.ketuaNip || '1032200201')}</div>
      </td>
      <td style="width:32%;vertical-align:top;text-align:center">
        ${esc(o.kota)}${o.kota ? ', ' : ''}${esc(formatTanggalCetak(o.tanggalCetak))}<br/>Musyrif / Musyrifah
        <div class="garis">${esc(o.musyrif || '\u00a0')}</div>
        <div style="font-size:12px">NIM. ${esc(o.musyrifNik || '-')}</div>
      </td>
    </tr>
  </table>
</div>`

  return { nama: o.nama, html }
}

/** HTML lengkap raport satu siswa: halaman 1 cover, halaman 2 isi. */
export function htmlRaportBaru(opsi: OpsiRaport): string {
  const { nama, html } = renderHalamanRaport(opsi)
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Raport ${esc(nama)}</title>
<style>${CSS_RAPORT}</style>
</head><body>${html}
</body></html>`
}

/** HTML gabungan raport banyak siswa (setiap siswa 2 halaman A4: Cover + Isi) untuk backup & cetak massal. */
export function htmlRaportBatch(daftar: OpsiRaport[], judulDokumen = 'Backup Raport'): string {
  const isi = daftar.map((item) => renderHalamanRaport(item).html).join('\n')
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>${esc(judulDokumen)}</title>
<style>${CSS_RAPORT}</style>
</head><body>${isi}
</body></html>`
}

/** Path gambar tanda tangan Ketua Program Qur'an (transparan, diperjelas & dipangkas rapi). */
export const TTD_KETUA_URL = '/assets/aistudio/ttd_ketua_clear.png'

/** Path default gambar latar template sertifikat resmi (emas). */
export const SERTIFIKAT_BG_URL = '/assets/aistudio/WhatsApp_Image_2026-12-14_at_7.24.46_AM_c5a00dee.jpeg'

/** Path gambar latar template sertifikat warna hijau #008000 khusus program kelas Dasar Metode Anaba. */
export const SERTIFIKAT_BG_ANABA_URL = '/assets/aistudio/sertifikat_anaba_008000.jpeg?v=2'

/** Path gambar latar template sertifikat warna biru #0000FF khusus program Kelas Tahsin & Tilawah. */
export const SERTIFIKAT_BG_TAHSIN_TILAWAH_URL = '/assets/aistudio/sertifikat_tahsin_tilawah_0000ff.jpeg'

/** Path gambar latar template sertifikat warna biru tua #00008B khusus program Kelas Tahfidz Ziyadah. */
export const SERTIFIKAT_BG_TAHFIDZ_ZIYADAH_URL = '/assets/aistudio/sertifikat_tahfidz_ziyadah_00008b.jpeg'

/** Deteksi apakah program kelas merupakan Program Dasar Metode Anaba (memakai tema warna #008000). */
export function isProgramDasarAnaba(programKelas: string): boolean {
  return /anaba/i.test(String(programKelas ?? ''))
}

/** Deteksi apakah program kelas merupakan Kelas Tahsin & Tilawah (memakai tema warna #0000FF). */
export function isProgramTahsinTilawah(programKelas: string): boolean {
  const s = String(programKelas ?? '')
  return !isProgramDasarAnaba(s) && /tahsin|tilawah/i.test(s)
}

/** Deteksi apakah program kelas merupakan Kelas Tahfidz Ziyadah (memakai tema warna #00008B). */
export function isProgramTahfidzZiyadah(programKelas: string): boolean {
  const s = String(programKelas ?? '')
  return !isProgramDasarAnaba(s) && /ziyadah/i.test(s)
}

/** Tema template sertifikat berdasarkan nama program kelas. */
export function temaSertifikatDariProgram(
  programKelas: string
): 'anaba' | 'tahsin-tilawah' | 'tahfidz-ziyadah' | 'default' {
  if (isProgramDasarAnaba(programKelas)) return 'anaba'
  if (isProgramTahsinTilawah(programKelas)) return 'tahsin-tilawah'
  if (isProgramTahfidzZiyadah(programKelas)) return 'tahfidz-ziyadah'
  return 'default'
}

/** HTML sertifikat penghargaan (A4 landscape) memakai template resmi yang dilampirkan. */
export function htmlSertifikat(o: {
  nama: string
  programKelas: string
  predikat: string
  tanggalBulan: string
  bgTemplate: string
}): string {
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Sertifikat ${esc(o.nama)}</title>
<style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 297mm;
    height: 210mm;
    overflow: hidden;
    background: #fff;
    font-family: Georgia, 'Times New Roman', serif;
  }
  .sertifikat {
    position: relative;
    width: 297mm;
    height: 210mm;
    overflow: hidden;
  }
  .sertifikat img.bg {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    object-fit: fill;
    display: block;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .isian {
    position: absolute;
    z-index: 2;
    left: 16%;
    right: 16%;
    text-align: center;
    color: #000;
    font-weight: bold;
    transform: translateY(-50%);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .baris-1 { top: 39.6%; font-size: 24px; letter-spacing: 0.4px; }
  .baris-2 { top: 51.3%; font-size: 22px; }
  .baris-3 { top: 62.7%; font-size: 22px; }
  .tanggal-cetak {
    position: absolute;
    z-index: 2;
    left: 47.2%;
    width: 9.2%;
    top: 70.75%;
    transform: translateY(-50%);
    text-align: center;
    color: #000;
    font-style: italic;
    font-weight: bold;
    font-size: 14px;
    line-height: 1;
    white-space: nowrap;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
</style>
</head><body>
  <div class="sertifikat">
    ${o.bgTemplate ? `<img class="bg" src="${esc(o.bgTemplate)}" alt="Template Sertifikat" />` : ''}
    <div class="isian baris-1">${esc(o.nama)}</div>
    <div class="isian baris-2">${esc(o.programKelas)}</div>
    <div class="isian baris-3">${esc(o.predikat)}</div>
    <div class="tanggal-cetak">${esc(o.tanggalBulan)}</div>
  </div>
</body></html>`
}

