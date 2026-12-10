"""Logo kiri atas cover raport: gabungan dua logo (Kemenag + MIN 6) dari lampiran.

Sumber: upload/Screenshot 2026-12-10 083210.png (dua logo berdampingan, latar putih).
Hasil: public/images/cover-logo-gabungan.png — dipakai logo pojok kiri atas cover
(OpsiRaport.logoCover). Watermark tengah cover TIDAK diubah (dipulihkan ke versi lama).
"""
from PIL import Image

SRC = '/home/z/my-project/upload/Screenshot 2026-12-10 083210.png'
DST = '/home/z/my-project/public/images/cover-logo-gabungan.png'

im = Image.open(SRC).convert('RGB')
w, h = im.size
print('ukuran lampiran:', w, 'x', h)
px = im.load()

# Bounding box konten (piksel non-putih) supaya crop pas di kedua logo.
x0, y0, x1, y1 = w, h, 0, 0
for y in range(h):
    for x in range(w):
        if not all(c > 235 for c in px[x, y]):
            x0 = min(x0, x)
            y0 = min(y0, y)
            x1 = max(x1, x)
            y1 = max(y1, y)
print('bbox konten:', (x0, y0, x1, y1))

# Margin kecil agar tepi logo tidak terpotong.
pad = 4
crop = im.crop((max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad + 1), min(h, y1 + pad + 1)))
crop.save(DST)
print('disimpan:', DST, crop.size)

px2 = crop.load()
non_white = sum(
    1 for yy in range(crop.size[1]) for xx in range(crop.size[0]) if not all(c > 235 for c in px2[xx, yy])
)
print('non-white:', f'{non_white / (crop.size[0] * crop.size[1]):.1%}')
