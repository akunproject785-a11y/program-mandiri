export type Role = 'admin' | 'musyrif'

export type TipeInputan = 'A' | 'B' | 'C' | 'D'

export interface UserInfo {
  id: string
  name: string
  role: Role
  musyrifId?: string
}

export interface Program {
  id: string
  kode: string
  nama: string
  tipeInputan: TipeInputan
  targetHafalan: string
}

export interface MusyrifItem {
  id: string
  nik: string
  namaLengkap: string
  email: string
  username: string | null
}

export interface HalaqohItem {
  id: string
  kode: string
  nama: string
  programId: string
  programNama: string
  musyrif: { id: string; namaLengkap: string }[]
  jumlahSiswa: number
}

export interface SiswaItem {
  id: string
  nis: string
  kelas: string
  nama: string
  programId: string
  programNama: string
  tipeInputan: TipeInputan
  halaqohId: string | null
  halaqohNama: string | null
  fotoUrl: string | null
}

export interface SetoranItem {
  id: string
  tipe: TipeInputan
  tanggal: string
  hari: string
  siswaId: string
  siswaNama: string
  siswaNis: string
  programNama: string
  /** ID musyrif pencatat (null jika dicatat admin) — dipakai untuk izin edit/hapus. */
  musyrifId: string | null
  musyrifNama: string | null
  // field umum per tipe
  menuSetoran?: string | null
  juz?: number | null
  surat?: string | null
  ayat?: string | null
  anaba?: string | null
  halaman?: string | null
  halamanMushaf?: string | null
  jumlahBaris?: number | null
  nilaiKelancaran?: string | null
  kualitasBacaan?: string | null
  nilai?: string | null
  materiBelajar?: string | null
  catatanMusyrif?: string | null
}

// ===== Setoran terakhir per siswa (semua jenis) =====

/** Satu entri catatan terakhir untuk satu jenis setoran. */
export interface TerakhirJenisEntry {
  /** Nama jenis: menu setoran untuk tipe C/D ('Ziyadah'|'Murojaah'|'Tilawah'), 'Anaba' untuk tipe A, 'Materi' untuk tipe B. */
  jenis: string
  setoran: SetoranItem
}

/** Info setoran terakhir seorang siswa — agar musyrif tahu titik lanjutan setoran. */
export interface SiswaTerakhirInfo {
  /** Setoran terakhir keseluruhan (tanggal paling baru). */
  terakhir: SetoranItem | null
  /** Catatan terakhir untuk SETIAP jenis setoran, urut dari yang terbaru. */
  perJenis: TerakhirJenisEntry[]
  /** Total setoran yang pernah dicatat untuk siswa ini. */
  total: number
}

/** Map siswaId → info setoran terakhir. */
export type TerakhirMap = Record<string, SiswaTerakhirInfo>

export interface SettingsData {
  heroBadge: string
  heroTitle: string
  heroSubtitle: string
  heroDescription: string
  aboutTitle: string
  aboutText: string
}

/** Halaqoh binaan milik seorang musyrif (untuk ringkasan musyrif). */
export interface HalaqohSayaItem {
  id: string
  kode: string
  nama: string
  programNama: string
  tipeInputan: TipeInputan
  jumlahSiswa: number
}

/** Distribusi setoran per program kelas (pengganti distribusi per tipe). */
export interface PerProgramItem {
  id: string
  nama: string
  jumlah: number
}

export interface SummaryData {
  totalSiswa: number
  totalMusyrif: number
  totalHalaqoh: number
  totalProgram: number
  totalSetoran: number
  setoranBulanIni: number
  perTipe: { A: number; B: number; C: number; D: number }
  /** Distribusi setoran per program kelas (urut jumlah terbanyak). */
  perProgram: PerProgramItem[]
  recentSetoran: SetoranItem[]
  /** Khusus musyrif: daftar halaqoh binaannya (tidak ada pada respons admin). */
  halaqohSaya?: HalaqohSayaItem[]
  /** Khusus musyrif: jumlah program unik yang diampu (tidak ada pada respons admin). */
  programDiampu?: number
}

export interface StatsData {
  siswa: number
  musyrif: number
  halaqoh: number
  setoran: number
}

// ===== Rekapan bulanan per siswa =====

/** Satu baris rekap bulanan untuk satu siswa (urut NIS dari server). */
export interface RekapBulananSiswa {
  siswaId: string
  nis: string
  nama: string
  kelas: string
  halaqohNama: string | null
  programNama: string
  /** Jumlah catatan setoran pada bulan terpilih. */
  jumlahSetoran: number
  /** Penjumlahan field "jumlahBaris" seluruh setoran pada bulan terpilih. */
  totalBaris: number
  /** Setoran AWAL bulan: catatan pertama bulan terpilih (urut tanggal, lalu waktu dibuat). */
  awal: SetoranItem | null
  /** Setoran AKHIR bulan: catatan terakhir bulan terpilih. */
  akhir: SetoranItem | null
  /** Rekap kehadiran absen halaqoh bulan itu (null = belum ada data absensi). */
  absensi?: { hadir: number; sakit: number; izin: number; alpa: number } | null
}

/** Respons GET /api/setoran/rekap-bulanan. */
export interface RekapBulananData {
  bulan: number
  tahun: number
  /** Label bulan, mis. "Oktober 2026". */
  labelBulan: string
  /** Jumlah siswa yang memiliki setoran pada bulan terpilih. */
  jumlahSiswa: number
  totalSetoran: number
  totalBaris: number
  rekap: RekapBulananSiswa[]
}

// ===== Konstanta bersama =====

export const TIPE_OPTIONS: TipeInputan[] = ['A', 'B', 'C', 'D']

export const TIPE_LABEL: Record<TipeInputan, string> = {
  A: 'Type A — Tahsin Anaba',
  B: 'Type B — Materi Belajar',
  C: 'Type C — Tahfidz Juz 30',
  D: 'Type D — Murojaah Juz',
}

export const MENU_SETORAN_C = ['Ziyadah', 'Murojaah', 'Tilawah']
export const MENU_SETORAN_D = ['Murojaah', 'Ziyadah', 'Tilawah']

export const NILAI_OPTIONS = [
  'A - Sangat Baik',
  'B - Baik',
  'C - Cukup',
  'D - Perlu Bimbingan',
]

export const HARI_INDO = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
]

// ===== Absensi musyrif =====

/** Status verifikasi absensi musyrif oleh admin. */
export type StatusAbsensi = 'PENDING' | 'ACC' | 'TOLAK'

/** Satu record absensi harian musyrif (dengan foto selfie). */
export interface AbsensiMusyrifItem {
  id: string
  musyrifId: string
  musyrifNama: string
  /** Tanggal absen "YYYY-MM-DD" zona WIB. */
  tanggal: string
  /** Jam absen "HH:MM:SS" zona WIB. */
  jam: string
  /** URL public foto selfie (Supabase Storage, sudah dikompres di klien). */
  fotoUrl: string
  status: StatusAbsensi
  keterangan: string | null
  /** Catatan admin saat ACC/Tolak (mis. alasan penolakan). */
  catatanAdmin: string | null
}

/** Satu periode rekap absen (mingguan/bulanan) untuk dashboard admin. */
export interface RekapAbsenPeriod {
  /** 'YYYY-MM-DD' (tanggal Senin) untuk periode minggu, 'YYYY-MM' untuk bulan. */
  key: string
  label: string
  mulai: string
  sampai: string
  /** Jumlah record absensi pada periode ini. */
  jumlah: number
}

// ===== Absensi siswa (halaqoh) =====

/** Status kehadiran siswa pada absen halaqoh harian. */
export const STATUS_KEHADIRAN = ['HADIR', 'SAKIT', 'IZIN', 'ALPA'] as const
export type StatusKehadiran = (typeof STATUS_KEHADIRAN)[number]

/** Kartu halaqoh pada menu Absen Siswa: rekap absen hari ini per halaqoh binaan. */
export interface AbsensiSiswaStatusItem {
  id: string
  nama: string
  programNama: string
  jumlahSiswa: number
  /** Jumlah siswa yang sudah diabsen hari ini. */
  jumlahAbsen: number
}

/** Respons GET /api/absensi-siswa/status. */
export interface AbsensiSiswaStatusData {
  tanggalServer: string
  items: AbsensiSiswaStatusItem[]
}

/** Baris siswa + absennya pada tanggal tertentu (null = belum diabsen). */
export interface AbsensiSiswaSiswaRow {
  id: string
  nis: string
  nama: string
  kelas: string
  absen: { status: StatusKehadiran; keterangan: string | null } | null
}

/** Respons GET /api/absensi-siswa (roster absen satu halaqoh). */
export interface AbsensiSiswaData {
  tanggalServer: string
  tanggal: string
  halaqoh: { id: string; nama: string; programNama: string }
  siswa: AbsensiSiswaSiswaRow[]
}

/** Rekap bulanan kehadiran satu siswa (untuk kolom absensi Rekapan Bulanan). */
export interface RekapAbsensiSiswaRow {
  siswaId: string
  nis: string
  nama: string
  kelas: string
  halaqohNama: string | null
  programNama: string
  hadir: number
  sakit: number
  izin: number
  alpa: number
}

/** Respons GET /api/absensi-siswa/rekap. */
export interface RekapAbsensiSiswaData {
  bulan: number
  tahun: number
  items: RekapAbsensiSiswaRow[]
}

/** Satu record absen siswa pada rentang tanggal (untuk Daftar Setoran & share WA). */
export interface AbsensiSiswaHarianRow {
  siswaId: string
  tanggal: string
  status: StatusKehadiran
  keterangan: string | null
}

/** Respons GET /api/absensi-siswa/harian. */
export interface AbsensiSiswaHarianData {
  items: AbsensiSiswaHarianRow[]
}

/** Nilai satu TP dalam sebuah ujian siswa (breakdown per Tujuan Pembelajaran). */
export interface UjianNilaiTpItem {
  tpId: string
  /** Teks/deskripsi TP. */
  teks: string
  /** Nilai 0–100 untuk TP ini. */
  nilai: number
}

/** Satu record ujian hafalan siswa yang dicatat musyrif. */
export interface UjianItem {
  id: string
  musyrifId: string
  musyrifNama: string
  siswaId: string
  siswaNama: string
  halaqohNama: string | null
  /** Tanggal ujian "YYYY-MM-DD" zona WIB. */
  tanggal: string
  jenis: string
  bab: string | null
  /** Nilai ujian 0–100 (rata-rata nilai per TP). */
  nilai: number
  catatan: string | null
  /** Breakdown nilai per TP (isi saat detail/daftar dimuat). */
  nilaiTp?: UjianNilaiTpItem[]
}

/** Satu Tujuan Pembelajaran (TP) milik musyrif untuk ujian. */
export interface UjianTpItem {
  id: string
  /** Deskripsi TP. */
  teks: string
  /** true bila TP sudah dipakai pada nilai ujian (tidak bisa dihapus). */
  dipakai: boolean
}

/** Baris rekapan ujian per musyrif untuk admin (GET /api/ujian/admin). */
export interface UjianRekapMusyrif {
  musyrifId: string
  musyrifNama: string
  /** Jumlah ujian dalam rentang filter. */
  total: number
  /** Jumlah siswa berbeda yang pernah diujikan. */
  siswaDiujikan: number
  /** Rata-rata nilai, dibulatkan 1 desimal; null bila belum ada ujian. */
  rataNilai: number | null
  /** Tanggal ujian terakhir "YYYY-MM-DD" (null bila belum ada). */
  terakhir: string | null
}

/** Roster siswa halaqoh binaan untuk form input ujian musyrif. */
export interface UjianSiswaOpsi {
  id: string
  nama: string
  kelas: string
  halaqohNama: string
}

/** Musyrif lain yang mengampu program dengan tipeInputan sama dan sudah punya TP. */
export interface TpTipeSama {
  sumberId: string
  sumberNama: string
  /** Label type program yang sama (mis. "Type C — Tahfidz Juz 30"). */
  tipe: string
  jumlahTp: number
  /** Teks TP sumber, urut seperti milik sumber. */
  tp: string[]
}

/** Respons GET /api/ujian/musyrif. */
export interface UjianMusyrifData {
  aktif: boolean
  /** Tahun ajaran aktif untuk data ujian ('' = belum diatur admin). */
  tahunAjaran: string
  /** Semester TA aktif yang dipilih admin saat publikasi (1 = ganjil, 2 = genap). */
  semester: number | null
  items: UjianItem[]
  /** Roster siswa halaqoh binaan (untuk form input). */
  siswa: UjianSiswaOpsi[]
  /** Daftar TP milik musyrif (urut dibuat) — minimal 2 sebelum bisa input ujian siswa. */
  tp: UjianTpItem[]
  /** Notif: TP musyrif lain pada program type yang sama (kosong bila tidak ada). */
  tpTipeSama: TpTipeSama[]
}

/** Rekap hasil ujian satu siswa untuk menu "Hasil Ujian" musyrif. */
export interface HasilUjianItem {
  siswaId: string
  siswaNama: string
  halaqohNama: string
  /** Nomor induk siswa (NIS) — kolom NO. INDUK di raport. */
  nis: string
  /** Kelas siswa — kolom KELAS di raport & cover. */
  kelas: string
  /** Nama program halaqoh siswa — kolom PROGRAM di raport & cover. */
  program: string
  /** Jumlah ujian yang sudah dicatat untuk siswa ini. */
  jumlahUjian: number
  /** Rata-rata nilai seluruh ujian siswa (0–100). */
  rataNilai: number
  /** Peringkat pararel siswa pada program kelasnya (lintas seluruh halaqoh). */
  peringkatPararel?: number | null
  /** True hanya jika siswa masuk 3 teratas pararel pada program kelasnya. */
  layakSertifikat?: boolean
  /** Detail seluruh ujian siswa (urut tanggal terbaru) — bahan cetak raport. */
  detail: UjianItem[]
}

/** Pengaturan cetak raport: catatan per siswa + kop instansi + tanda tangan. */
export interface RaportConfig {
  /** Catatan ustadz/ah per siswa (key = siswaId) pada tahun ajaran aktif. */
  catatan: Record<string, string>
  /** Kota pada kop tanda tangan (mis. "Sukoharjo"). */
  kota: string
  ketuaNama: string
  ketuaNip: string
  /** Baris 1 & 2 kop instansi (mis. nama kantor & madrasah). */
  kop1: string
  kop2: string
  /** Nama program besar pada kop & cover (mis. "PROGRAM QUR'AN"). */
  kopProgram: string
  kopAlamat: string
}

/** Respons GET /api/ujian/hasil. */
export interface HasilUjianData {
  aktif: boolean
  /** Tahun ajaran aktif untuk data ujian ('' = belum ada yang aktif). */
  tahunAjaran: string
  /** Semester TA aktif yang dipilih admin saat publikasi — kolom SEMESTER raport. */
  semester: number | null
  musyrifNama: string
  musyrifNik?: string
  /** Terurut nilai tertinggi; 3 teratas pararel per program kelas layak mencetak sertifikat. */
  items: HasilUjianItem[]
}

/** Satu entri daftar tahun ajaran pada menu Ujian admin. */
export interface TahunAjaranItem {
  id: string
  /** Label tahun ajaran (mis. "2026/2027") — unik, tidak dapat diubah. */
  label: string
  /** Tahun ajaran yang sedang aktif (tepat satu). */
  aktif: boolean
  /** Semester yang dipilih admin saat publikasi (1 = ganjil, 2 = genap; null = belum). */
  semester: number | null
  /** Jumlah ujian yang memakai tahun ajaran ini. */
  jumlahUjian: number
  /** Jumlah TP yang memakai tahun ajaran ini. */
  jumlahTp: number
}

/** Respons GET /api/ujian/admin. */
export interface UjianAdminData {
  aktif: boolean
  /** Tahun ajaran aktif untuk data ujian ('' = belum ada yang aktif). */
  tahunAjaran: string
  rekap: UjianRekapMusyrif[]
  /** Detail ujian satu musyrif (hanya saat query musyrifId diberikan). */
  detail: UjianItem[] | null
}

/** Status progres input nilai seorang musyrif pada periode ujian aktif. */
export type ProgresInputStatus = 'selesai' | 'sebagian' | 'belum' | 'tanpa-siswa'

/** Status input nilai per siswa di bawah binaan musyrif. */
export interface ProgresSiswaItem {
  id: string
  nama: string
  kelas: string
  halaqohNama: string
  sudahTp: boolean
  sudahUjian: boolean
}

/** Progres input nilai satu musyrif pada tahun ajaran & semester aktif. */
export interface ProgresMusyrifItem {
  musyrifId: string
  musyrifNama: string
  halaqohList: string[]
  jumlahTp: number
  totalSiswa: number
  sudahTp: number
  sudahUjian: number
  sudahLengkap: number
  belumInput: number
  persen: number
  status: ProgresInputStatus
  terakhirInput: string | null
  siswa: ProgresSiswaItem[]
}

/** Respons GET /api/ujian/progres — visualisasi progres input nilai untuk admin. */
export interface ProgresInputNilaiData {
  aktif: boolean
  tahunAjaran: string
  semester: number | null
  ringkasan: {
    totalMusyrif: number
    musyrifSelesai: number
    musyrifSebagian: number
    musyrifBelum: number
    totalSiswa: number
    siswaTp: number
    siswaUjian: number
    siswaLengkap: number
    siswaSebagian: number
    siswaBelum: number
    persenTotal: number
  }
  musyrif: ProgresMusyrifItem[]
}

/** Data raport satu siswa untuk kebutuhan backup raport admin. */
export interface BackupRaportSiswa {
  siswaId: string
  nis: string
  nama: string
  kelas: string
  program: string
  halaqohNama: string
  musyrifNama: string
  musyrifNik: string
  rows: { kompetensi: string; nilai: number }[]
  rataTotal: number
  nilaiUjian: number | null
  catatan: string
  tanggalUjianAkhir: string
  sudahDinilai: boolean
}

/** Kelompok data raport per halaqoh untuk backup raport admin. */
export interface BackupRaportHalaqoh {
  id: string
  kode: string
  nama: string
  programNama: string
  musyrifNama: string
  musyrifNik: string
  totalSiswa: number
  siswaDinilai: number
  siswa: BackupRaportSiswa[]
}

/** Respons GET /api/ujian/backup-raport — khusus admin. */
export interface BackupRaportData {
  tahunAjaran: string
  semester: number | null
  config: {
    kota: string
    kop1: string
    kop2: string
    kopProgram: string
    kopAlamat: string
  }
  totalHalaqoh: number
  totalSiswa: number
  totalSiswaDinilai: number
  halaqoh: BackupRaportHalaqoh[]
}


