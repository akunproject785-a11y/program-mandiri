/**
 * Pratinjau offline htmlRaportBaru (lib/raport.ts) tanpa server/login:
 * - Data sintetis meniru contoh raport pengguna (4 TP, nilai, kop, TTD).
 * - Memverifikasi logika predikat/deskripsi/format nilai via assert.
 * - Menulis file HTML pratinjau (cover + isi) untuk dilihat/dicetak.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import {
  htmlRaportBaru,
  predikatDari,
  prefixDeskripsi,
  teksDeskripsi,
  formatNilai2,
  semesterDari,
} from '../src/lib/raport'

// ---- Verifikasi logika (hasil dicetak, dibandingkan manual) ----
console.log('predikatDari(90.54) =', predikatDari(90.54)) // Mumtaz
console.log('predikatDari(83.64) =', predikatDari(83.64)) // Jayyid Jiddan
console.log('predikatDari(78.33) =', predikatDari(78.33)) // Jayyid
console.log('predikatDari(59) =', predikatDari(59)) // Rosib
console.log('prefix(96) =', JSON.stringify(prefixDeskripsi(96))) // sangat baik dalam
console.log('prefix(90.54) =', JSON.stringify(prefixDeskripsi(90.54))) // baik dalam
console.log('prefix(78.33) =', JSON.stringify(prefixDeskripsi(78.33))) // cukup baik dalam
console.log('prefix(50) =', JSON.stringify(prefixDeskripsi(50))) // perlu bimbingan dalam
console.log(
  'deskripsi(90.54) =',
  JSON.stringify(prefixDeskripsi(90.54) + teksDeskripsi("Siswa dapat menghafal ayat Al-Qur'an sesuai target yang telah ditentukan dengan bacaan yang benar dan lancar"))
)
console.log('formatNilai2(85.62666) =', formatNilai2(85.62666666666667)) // 85,63
console.log('semester(2026-12-07) =', semesterDari('2026-12-07')) // I (SATU)
console.log('semester(2026-03-01) =', semesterDari('2026-03-01')) // II (DUA)

// ---- Logo aplikasi + logo kop baru (Kemenag & Oemah) + watermark lembaga — data URI ----
const logo = 'data:image/png;base64,' + readFileSync('public/logo.png').toString('base64')
const watermark = 'data:image/png;base64,' + readFileSync('public/images/watermark-raport.png').toString('base64')
const logoKemenag =
  'data:image/png;base64,' + readFileSync('public/images/kop-kemenag.png').toString('base64')
const logoKanan = 'data:image/png;base64,' + readFileSync('public/images/kop-oemah.png').toString('base64')
const logoCover =
  'data:image/png;base64,' + readFileSync('public/images/cover-logo-gabungan.png').toString('base64')

// ---- Data sintetis (meniru contoh PDF pengguna) ----
const rows = [
  // Baris 1 & 3 sengaja TP mentah (tanpa awalan) — uji prefix otomatis "Siswa dapat".
  { kompetensi: "Menghafal ayat Al-Qur'an sesuai target yang telah ditentukan dengan bacaan yang benar dan lancar", nilai: 90.54 },
  { kompetensi: 'Siswa dapat menerapkan kaidah tajwid dan makhorijul huruf dalam hafalan Al-Qur\u2019an sehari-hari', nilai: 83.64 },
  { kompetensi: "Menjaga hafalan melalui muroja'ah secara rutin dan mandiri", nilai: 78.33 },
  { kompetensi: 'Siswa dapat menumbuhkan kecintaan terhadap Al-Qur\u2019an serta mengamalkan nilai-nilai kandungannya dalam kehidupan sehari-hari', nilai: 90.0 },
]
const rata = rows.reduce((s, r) => s + r.nilai, 0) / rows.length
console.log('rata-rata =', formatNilai2(rata))

const html = htmlRaportBaru({
  nis: '0012',
  nama: 'Ufaira Khairunnisa',
  kelas: '4A',
  program: 'Tahfidz',
  halaqoh: 'Halaqoh Khadijah',
  musyrif: 'Ust. Salma Asma Labibah',
  ta: '2025/2026',
  semesterTa: 2,
  tanggalCetak: '2026-06-17',
  tanggalUjianAkhir: '2026-06-17',
  rows,
  rataTotal: rata,
  nilaiUjian: 88,
  catatan:
    'Hafalan ananda sudah lumayan bagus akan tetapi perlu penguatan hafalan, diharapkan untuk selalu menjaga hafalan ketika di rumah nanti. Baarakallahu Fiik.',
  kota: 'Sukoharjo',
  ketuaNama: 'M. Ridwan S., S.Pd., M.Pd., C.LQ., C.PQT.',
  ketuaNip: '-',
  kop1: 'Kantor Kementrian Agama Kota Sukoharjo',
  kop2: 'Madrasah Ibtidaiyah Negeri (MIN) 6 Sukoharjo',
  kopProgram: "Program Qur'an",
  kopAlamat: 'Nglawu RT. 03 RW. 02 Telukan, Grogol, Sukoharjo. Kodepos: 57552. Telp. 0271-789101',
  logo,
  logoKemenag,
  logoKanan,
  logoCover,
  watermark,
})

writeFileSync('/home/z/my-project/download/preview-raport-format.html', html)
console.log('HTML ditulis: download/preview-raport-format.html', html.length, 'byte')
