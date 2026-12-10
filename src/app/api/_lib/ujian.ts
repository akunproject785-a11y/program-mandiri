import { db } from '@/lib/db'
import type { Prisma } from '@prisma/client'

/** Key Setting yang menyimpan status aktivasi menu Ujian musyrif ('1' aktif). */
export const KEY_UJIAN_AKTIF = 'ujian_musyrif_aktif'

/** Minimal TP tersimpan sebelum musyrif boleh mencatat ujian siswa. */
export const MIN_TP_UJIAN = 2

/** Include data relasi untuk pemetaan UjianItem (dengan breakdown nilai per TP). */
export const ujianInclude = {
  siswa: { select: { nama: true, halaqoh: { select: { nama: true } } } },
  musyrif: { select: { namaLengkap: true } },
  nilaiTp: { orderBy: { tp: { urutan: 'asc' } }, select: { tpId: true, nilai: true, tp: { select: { teks: true } } } },
} satisfies Prisma.UjianInclude

export type UjianWithRelasi = Prisma.UjianGetPayload<{ include: typeof ujianInclude }>

/** Petakan record Ujian (beserta relasi) menjadi bentuk UjianItem untuk klien. */
export function mapUjian(u: UjianWithRelasi) {
  return {
    id: u.id,
    musyrifId: u.musyrifId,
    musyrifNama: u.musyrif?.namaLengkap ?? '',
    siswaId: u.siswaId,
    siswaNama: u.siswa?.nama ?? '',
    halaqohNama: u.siswa?.halaqoh?.nama ?? null,
    tanggal: u.tanggal,
    jenis: u.jenis,
    bab: u.bab,
    nilai: u.nilai,
    catatan: u.catatan,
    nilaiTp: u.nilaiTp.map((n) => ({ tpId: n.tpId, teks: n.tp.teks, nilai: n.nilai })),
  }
}

/** Baca status aktivasi menu Ujian dari tabel Setting. */
export async function bacaUjianAktif(): Promise<boolean> {
  const row = await db.setting.findUnique({ where: { key: KEY_UJIAN_AKTIF } })
  return row?.value === '1'
}

/**
 * Baca label tahun ajaran aktif untuk data ujian ('' berarti belum ada yang
 * aktif). Tahun ajaran dikelola di tabel TahunAjaran: admin menambah entri
 * terlebih dahulu, lalu mengaktifkan salah satu (baru maupun yang lalu).
 */
export async function bacaTahunAjaran(): Promise<string> {
  const row = await db.tahunAjaran.findFirst({
    where: { aktif: true },
    orderBy: { createdAt: 'asc' },
    select: { label: true },
  })
  return row?.label ?? ''
}

/**
 * Baca tahun ajaran aktif BESERTA semester yang dipilih admin saat
 * mempublikasikan (1 = ganjil, 2 = genap; null = belum diatur). Dipakai GET
 * musyrif & hasil untuk mengisi kolom SEMESTER pada raport siswa.
 */
export async function bacaTaAktif(): Promise<{ label: string; semester: number | null } | null> {
  const row = await db.tahunAjaran.findFirst({
    where: { aktif: true },
    orderBy: { createdAt: 'asc' },
    select: { label: true, semester: true },
  })
  return row ?? null
}
