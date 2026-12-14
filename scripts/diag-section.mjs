import { chromium } from 'playwright'

// Diag per-section: login (role via arg) → klik tiap menu → tangkap pageerror.
const BASE = 'https://program-mandiri.vercel.app'
const email = process.argv[2] || 'amanda@quranmandiri.id'
const password = process.argv[3] || 'musyrif123'
const browser = await chromium.launch()
const page = await browser.newPage()
const errs = []
page.on('pageerror', (e) => errs.push('pageerror[' + String(e).slice(0, 700) + ']'))
page.on('console', (m) => {
  if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 250))
})
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.click('text=Masuk')
await page.fill('#login-username', email)
await page.fill('#login-password', password)
await page.click('button[type="submit"]')
await page.waitForTimeout(9000)
console.log('BODY:', JSON.stringify(await page.evaluate(() => document.body.innerText.slice(0, 160))))
// Tutup popup/dialog awal musyrif yang menutup layar.
if (errs.length) console.log('error setelah login:', errs.join(' | '))
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(600)
for (const txt of ['Tutup', 'Nanti', 'Lewati', 'Baik', 'Lanjut Absen']) {
  await page.click(`button:has-text("${txt}")`, { timeout: 1000 }).catch(() => {})
}
await page.waitForTimeout(600)
const menuTeks = await page.evaluate(() =>
  Array.from(document.querySelectorAll('nav button, aside button, nav a, aside a'))
    .map((b) => b.innerText.trim())
    .filter(Boolean)
)
console.log('menu:', JSON.stringify(menuTeks))
console.log('aside count:', await page.locator('aside button').count())
console.log('aside texts:', JSON.stringify(await page.locator('aside button').allInnerTexts()))
const teksAside = await page.locator('aside button').allInnerTexts()
for (let i = 0; i < teksAside.length; i++) {
  const t = teksAside[i].trim()
  if (!t || t === 'Keluar') continue
  errs.length = 0
  console.log('klik:', t)
  try {
    await page.locator('aside button').nth(i).click({ timeout: 5000 })
  } catch (e) {
    console.log('klik gagal:', t, String(e).slice(0, 100))
    continue
  }
  await page.waitForTimeout(3000)
  console.log('==', t, '==>', errs.length ? 'ERROR → ' + errs.join(' | ') : 'ok')
}
await page.screenshot({ path: '/tmp/diag-section.png' })
await browser.close()
