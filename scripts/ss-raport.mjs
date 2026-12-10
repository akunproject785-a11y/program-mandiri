import { chromium } from 'playwright'

// Screenshot pratinjau raport: elemen .kop-raport (detail header) + halaman isi penuh.
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 900, height: 1200 }, deviceScaleFactor: 2 })
await page.goto('file:///home/z/my-project/download/preview-raport-format.html')
await page.waitForTimeout(500)

const pages = await page.$$('.page')
console.log('jumlah halaman:', pages.length)
const isi = pages[1] ?? pages[0]
await isi.screenshot({ path: '/tmp/ss-halaman-isi.png' })
const cover = pages[0]
if (cover) {
  await cover.screenshot({ path: '/tmp/ss-cover.png' })
  console.log('SS cover tersimpan')
}

const kop = await page.$('.kop-raport')
if (kop) {
  await kop.screenshot({ path: '/tmp/ss-kop.png' })
  console.log('SS kop tersimpan')
} else {
  console.log('ELEMENT .kop-raport TIDAK DITEMUKAN')
}
await browser.close()
