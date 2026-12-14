#!/bin/bash
# Cek apakah deploy produksi Vercel sudah memuat kode commit terakhir.
# Penanda (client bundle): konstanta KETUA_PROGRAM & file logo cover gabungan.
BASE="https://program-mandiri.vercel.app"
TMP=$(mktemp -d)
curl -s "$BASE" -o "$TMP/home.html"
# Kumpulkan semua chunk JS yang dirujuk homepage
grep -o 'src="[^"]*\.js"' "$TMP/home.html" | sed 's/src="//;s/"$//' | sort -u > "$TMP/chunks.txt"
KETENA=0
COVER=0
KOLBARU=0
while read -r src; do
  case "$src" in
    http*) url="$src" ;;
    /*) url="$BASE$src" ;;
    *) url="$BASE/$src" ;;
  esac
  c=$(curl -s "$url")
  echo "$c" | grep -q 'C\.PQT' && KETENA=1
  echo "$c" | grep -q 'cover-logo-gabungan' && COVER=1
  echo "$c" | grep -q 'NILAI<br/>UJIAN' && KOLBARU=1
done < "$TMP/chunks.txt"
echo "ketua baru (C.PQT) di bundle: $KETENA"
echo "logo cover gabungan di bundle: $COVER"
echo "kolom NILAI TP/UJIAN/RATA (d52871b): $KOLBARU"
rm -rf "$TMP"
