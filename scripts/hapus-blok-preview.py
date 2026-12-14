"""Hapus blok 'Daftar ujian' (preview) dari ujian-musyrif-section.tsx."""
P = '/home/z/my-project/src/components/dashboard/ujian-musyrif-section.tsx'
s = open(P).read()
a = s.index('      {/* ---- Daftar ujian ---- */}')
b = s.index('      <ConfirmDialog')
open(P, 'w').write(s[:a] + s[b:])
print('blok dihapus:', b - a, 'byte')
