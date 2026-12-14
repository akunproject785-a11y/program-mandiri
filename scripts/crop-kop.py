"""Crop logo Kemenag & Oemah Pecinta Qur'an dari screenshot header yang diunggah pengguna.

Sumber: upload/Screenshot 2026-12-10 081553.png (header kop raport yang diinginkan).
Hasil: public/images/kop-kemenag.png (logo kiri pertama) dan
       public/images/kop-oemah.png (logo kanan) — background putih, dipakai di kop raport.
"""
from PIL import Image
import sys

SRC = '/home/z/my-project/upload/Screenshot 2026-12-10 081553.png'
im = Image.open(SRC).convert('RGB')
w, h = im.size
print('ukuran sumber:', w, 'x', h)

# Koordinat diukur pada tampilan lebar 2000; skala bila file asli berbeda.
S = w / 2000.0
# Logo Kemenag: aktif y=115..319 (file px) — garis dekor di y≈375+ tidak ikut.
kemenag = im.crop((int(8 * S), 115, int(216 * S), 319))
# Logo Oemah: aktif y=77..336 (file px) — teks alamat lampiran di y≈357+ tidak ikut.
oemah = im.crop((int(1612 * S), 77, 2422, 336))

kemenag.save('/home/z/my-project/public/images/kop-kemenag.png')
oemah.save('/home/z/my-project/public/images/kop-oemah.png')
print('kop-kemenag:', kemenag.size, '| kop-oemah:', oemah.size)

# Rasio non-putih (sanity: logo harus terisi, bukan kosong)
for name, img in (('kemenag', kemenag), ('oemah', oemah)):
    px = list(img.getdata())
    non_white = sum(1 for p in px if not (p[0] > 240 and p[1] > 240 and p[2] > 240))
    print(name, 'non-white:', f'{non_white / len(px):.1%}')
