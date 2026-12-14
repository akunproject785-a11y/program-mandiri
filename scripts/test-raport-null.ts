import { htmlRaportBaru } from '../src/lib/raport'

/** Test ketahanan htmlRaportBaru terhadap data null/kosong dari API. */
let gagal = 0
function uji(nama: string, opsi: Record<string, unknown>) {
  try {
    const html = htmlRaportBaru(opsi as never)
    const buruk = ['undefined', 'NaN', 'null', '[object']
      .map((s) => (html.includes(s) ? s : null))
      .filter(Boolean)
    const okStruktur = html.includes('NILAI AKHIR') && html.includes('PENCAPAIAN KOMPETENSI')
    if (buruk.length || !okStruktur) {
      gagal++
      console.log(`✗ ${nama} → artefak buruk: ${buruk.join(',') || 'struktur hilang'}`)
    } else {
      console.log(`✓ ${nama} (${html.length} byte)`)
    }
  } catch (e) {
    gagal++
    console.log(`✗ ${nama} → CRASH: ${String(e).slice(0, 200)}`)
  }
}

const dasar = {
  nis: '2024-001',
  nama: 'Ahmad Fulan',
  kelas: 'Kelas 1',
  program: 'Tahfidz',
  halaqoh: 'Halaqoh 1',
  musyrif: 'Ust. Salma',
  ta: 'Tahun Ajaran: 2025/2026',
  tanggalCetak: '2026-06-17',
  rows: [{ kompetensi: 'menghafal Al-Qur-an', nilai: 90.54 }],
  nilaiUjian: 88,
  rataTotal: 85.6275,
  catatan: 'Tingkatkan hafalan.',
  kota: 'Sumenep',
  ketuaNama: 'M. Ridwan S., S.Pd.',
  ketuaNip: '198501012010011001',
  kop1: 'MA PESENTREN',
  kop2: 'DAMANDI',
  kopProgram: "PROGRAM QUR'AN MANDIRI",
  kopAlamat: 'Jl. Contoh No. 1',
  logo: null,
  watermark: null,
}

uji('data lengkap normal', dasar)
uji(
  'SEMUA string null/undefined + rows kosong + nilaiUjian null + semesterTa null',
  Object.fromEntries(Object.keys(dasar).map((k) => [k, k === 'rows' ? [] : null]).concat([['semesterTa', null], ['tanggalUjianAkhir', null]]))
)
uji('field teks campur null, rows teks null & nilai NaN', {
  ...dasar,
  kota: null,
  ketuaNama: null,
  ketuaNip: null,
  musyrif: null,
  program: null,
  ta: null,
  kop1: null,
  kop2: 'DAMANDI',
  kopProgram: null,
  kopAlamat: null,
  catatan: null,
  rows: [
    { kompetensi: null, nilai: NaN },
    { kompetensi: 'Siswa dapat membaca', nilai: 80 },
  ],
  semesterTa: null,
  tanggalUjianAkhir: null,
})
uji('opsi opsional hilang total (logoKemenag/logoKanan/logoCover dsb)', {
  ...dasar,
  nilaiUjian: undefined,
  tanggalUjianAkhir: undefined,
})
uji('rows dengan nilai string number', {
  ...dasar,
  rows: [{ kompetensi: 'menghafal', nilai: '90.5' } as unknown as { kompetensi: string; nilai: number }],
})
console.log(gagal === 0 ? 'SEMUA TES LOLOS ✓' : `GAGAL: ${gagal} kasus`)
process.exit(gagal === 0 ? 0 : 1)
