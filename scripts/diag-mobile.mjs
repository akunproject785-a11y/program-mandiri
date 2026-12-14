import { chromium } from 'playwright'

// Diag MOBILE (390px): login → klik bottom-nav & sheet "Lainnya" → tangkap error.
const BASE = 'https://program-mandiri.vercel.app'
const email = process.argv[2] || 'amanda@quranmandiri.id'
const password = process.argv[3] || 'musyrif123'
const browser = await chromium.launch()
const page = await browser.newPage()
await page.setViewportSize({ width: 390, height: 844 })
const errs = []
page.on('pageerror', (e) => errs.push('pageerror[' + String(e).slice(0, 900) + ']'))
page.on('console', (m) => {
  if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 250))
})
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.click('text=Masuk')
await page.fill('#login-username', email)
await page.fill('#login-password', password)
await page.click('button[type="submit"]')
await page.waitForTimeout(9000)
console.log('BODY:', JSON.stringify(await page.evaluate(() => document.body.innerText.slice(0, 150))))
if (errs.length) console.log('error saat load:', errs.join(' | '))
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(500)
for (const txt of ['Tutup', 'Nanti', 'Lewati', 'Baik', 'Lanjut Absen']) {
  await page.click(`button:has-text("${txt}")`, { timeout: 1000 }).catch(() => {})
}
// Bottom nav (nav yang fixed bottom)
const navBtns = await page.locator('nav button:visible').allInnerTexts()
console.log('nav:', JSON.stringify(navBtns))
const teks = navBtns.map((t) => t.trim()).filter(Boolean)
for (let i = 0; i < teks.length; i++) {
  const t = teks[i]
  if (t === 'Keluar') continue
  errs.length = 0
  try {
    await page.locator('nav button:visible').nth(i).click({ timeout: 4000 })
  } catch (e) {
    console.log('klik gagal:', t, String(e).slice(0, 80))
    continue
  }
  await page.waitForTimeout(2800)
  console.log('==', t, '==>', errs.length ? 'ERROR → ' + errs.join(' | ') : 'ok')
  // Bila Lainnya → sheet terbuka: klik semua item sheet lalu tutup
  if (t === 'Lainnya') {
    await page.waitForTimeout(800)
    const sheetTeks = await page
      .locator('[data-slot="sheet-content"] button:visible, [role="dialog"] button:visible')
      .allInnerTexts()
    console.log('sheet:', JSON.stringify(sheetTeks))
    const items = sheetTeks.map((x) => x.trim()).filter((x) => x && x !== 'Keluar')
    for (let j = 0; j < items.length; j++) {
      errs.length = 0
      try {
        await page
          .locator('[data-slot="sheet-content"] button:visible, [role="dialog"] button:visible')
          .nth(j)
          .click({ timeout: 4000 })
      } catch (e) {
        console.log('sheet klik gagal:', items[j], String(e).slice(0, 80))
        continue
      }
      await page.waitForTimeout(2800)
      console.log('== sheet:', items[j], '==>', errs.length ? 'ERROR → ' + errs.join(' | ') : 'ok')
      // buka Lainnya lagi untuk item berikutnya
      await page.locator('nav button:visible').nth(teks.indexOf('Lainnya')).click({ timeout: 4000 }).catch(() => {})
      await page.waitForTimeout(800)
    }
  }
}
await page.screenshot({ path: '/tmp/diag-mobile.png' })
console.log(errs.length ? 'AKHIR ERRORS:\n' + errs.join('\n---\n') : 'AKHIR: TIDAK ADA ERROR')
await browser.close()
