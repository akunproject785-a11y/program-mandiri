import { chromium } from 'playwright'

// Diagnosis error client: buka halaman, tangkap console error & pageerror.
const url = process.argv[2] || 'https://program-mandiri.vercel.app'
const browser = await chromium.launch()
const page = await browser.newPage()
const errs = []
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e)))
page.on('console', (m) => {
  if (m.type() === 'error') errs.push('console: ' + m.text())
})
page.on('requestfailed', (r) => errs.push('reqfail: ' + r.url() + ' — ' + (r.failure()?.errorText ?? '')))
try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 })
} catch (e) {
  errs.push('goto: ' + String(e))
}
await page.waitForTimeout(4000)
console.log('URL akhir :', page.url())
console.log('Judul     :', await page.title())
const body = await page.evaluate(() => document.body?.innerText?.slice(0, 300) ?? '')
console.log('Body 300  :', JSON.stringify(body))
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n---\n') : 'TIDAK ADA ERROR')
await page.screenshot({ path: '/tmp/diag.png' })
await browser.close()
