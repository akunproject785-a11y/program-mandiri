import { chromium } from 'playwright'

// Verifikasi halaman "Input Nilai Ujian": login musyrif → menu Ujian → body & SS.
const BASE = 'https://program-mandiri.vercel.app'
const browser = await chromium.launch()
const page = await browser.newPage()
await page.setViewportSize({ width: 1280, height: 900 })
const errs = []
page.on('pageerror', (e) => errs.push('pageerror[' + String(e).slice(0, 500) + ']'))
page.on('console', (m) => {
  if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200))
})
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.click('text=Masuk')
await page.fill('#login-username', process.argv[2] || 'amanda@quranmandiri.id')
await page.fill('#login-password', process.argv[3] || 'musyrif123')
await page.click('button[type="submit"]')
await page.waitForTimeout(9000)
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(500)
for (const txt of ['Tutup', 'Nanti', 'Lewati', 'Baik', 'Lanjut Absen']) {
  await page.click(`button:has-text("${txt}")`, { timeout: 1000 }).catch(() => {})
}
const teksAside = await page.locator('aside button').allInnerTexts()
const idx = teksAside.findIndex((t) => t.trim() === 'Ujian')
await page.locator('aside button').nth(idx).click({ timeout: 5000 })
await page.waitForTimeout(3500)
const body = await page.evaluate(() => document.body.innerText)
console.log('judul baru ada  :', body.includes('Input Nilai Ujian'))
console.log('judul lama hilang:', !body.includes('Catat Ujian'))
console.log('field lama hilang:', !body.includes('Tanggal ujian (semua siswa)'), !body.includes('Jenis ujian (semua siswa)'), !body.includes('Bab / hafalan'))
console.log('kolom Rata-Rata :', body.includes('Rata-Rata'))
console.log('kolom Nilai Ujian:', body.includes('Nilai Ujian'))
// Verifikasi task 85: gembok nilai hilang, prefill nilai tersimpan, preview hilang.
console.log('teks "terkunci" hilang:', !body.includes('terkunci'))
console.log('preview daftar ujian hilang:', !body.includes('Catatan') && !body.includes('Belum ada ujian') && !body.includes('Hapus ujian'))
const inputVals = await page.evaluate(() =>
  Array.from(document.querySelectorAll('input[type="number"]'))
    .slice(0, 24)
    .map((i) => i.value || '·')
    .join(' | ')
)
console.log('nilai input (prefill):', inputVals)
console.log('BODY 400:', JSON.stringify(body.slice(body.indexOf('Input Nilai Ujian'), body.indexOf('Input Nilai Ujian') + 400)))
await page.screenshot({ path: '/tmp/diag-ujian.png' })
console.log(errs.length ? 'ERRORS: ' + errs.join(' | ') : 'TIDAK ADA ERROR')
await browser.close()
