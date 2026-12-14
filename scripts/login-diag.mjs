import { chromium } from 'playwright'

// Reproduksi error client di dalam (login → dashboard), tangkap pageerror/console.
const BASE = 'https://program-mandiri.vercel.app'
const browser = await chromium.launch()
const page = await browser.newPage()
const errs = []
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 800)))
page.on('console', (m) => {
  if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 400))
})
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.click('text=Masuk')
await page.waitForTimeout(1500)
console.log('halaman login:', page.url())
await page.fill('#login-username', 'admin@quranmandiri.id').catch(() => errs.push('fill email gagal'))
await page.fill('#login-password', 'admin123').catch(() => errs.push('fill pass gagal'))
await page.click('button[type="submit"]').catch(() => errs.push('submit gagal'))
await page.waitForTimeout(9000)
console.log('setelah login :', page.url())
const body = await page.evaluate(() => document.body?.innerText?.slice(0, 200) ?? '')
console.log('BODY:', JSON.stringify(body))
await page.screenshot({ path: '/tmp/diag-dash.png' })
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n---\n') : 'TIDAK ADA ERROR')
await browser.close()
