import { chromium } from 'playwright'

// Uji dialog Raport musyrif: Hasil Ujian → tombol Raport → pratinjau + cetak.
const BASE = 'https://program-mandiri.vercel.app'
const browser = await chromium.launch()
const page = await browser.newPage()
const errs = []
page.on('pageerror', (e) => errs.push('pageerror[' + String(e).slice(0, 900) + ']'))
page.on('console', (m) => {
  if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300))
})
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.click('text=Masuk')
await page.fill('#login-username', 'amanda@quranmandiri.id')
await page.fill('#login-password', 'musyrif123')
await page.click('button[type="submit"]')
await page.waitForTimeout(9000)
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(500)
for (const txt of ['Tutup', 'Nanti', 'Lewati', 'Baik', 'Lanjut Absen']) {
  await page.click(`button:has-text("${txt}")`, { timeout: 1000 }).catch(() => {})
}
// Menu Hasil Ujian (aside index 5)
await page.locator('aside button').nth(5).click({ timeout: 5000 })
await page.waitForTimeout(3500)
console.log('=== Hasil Ujian terbuka; cari tombol Raport ===')
const raportBtn = page.locator('button:visible', { hasText: 'Raport' }).first()
const n = await raportBtn.count()
console.log('tombol raport:', n)
if (n > 0) {
  await raportBtn.click({ timeout: 5000 })
  await page.waitForTimeout(5000)
  const body = await page.evaluate(() => document.body.innerText.slice(0, 300))
  console.log('BODY dialog:', JSON.stringify(body))
  await page.screenshot({ path: '/tmp/diag-raport.png' })
  // Coba tombol Cetak di dialog
  await page.click('button:has-text("Cetak")', { timeout: 4000 }).catch((e) => errs.push('cetak: ' + String(e).slice(0, 150)))
  await page.waitForTimeout(4000)
  await page.screenshot({ path: '/tmp/diag-cetak.png' })
}
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n---\n') : 'TIDAK ADA ERROR')
await browser.close()
