# Geo-Cam (GPS Map Camera PWA)

Aplikasi web kamera gratis (100% client-side, tanpa API berbayar) yang menambahkan stamp informasi lokasi GPS, peta satelit mini, Plus Code, alamat lengkap, koordinat, tanggal/jam, dan catatan langsung ke hasil foto.

**Live PWA:** [https://geo-cam-two.vercel.app](https://geo-cam-two.vercel.app)

## Fitur Utama

- **Kamera Langsung & Unggah Galeri**: Ambil foto langsung dari kamera perangkat (ganti kamera depan/belakang, rasio `Penuh`, `4:3`, `16:9`, pintasan tombol `Spasi`) atau unggah foto dari galeri perangkat.
- **Pembacaan EXIF Otomatis**: Saat mengunggah foto dari galeri, aplikasi otomatis membaca koordinat GPS dan waktu pengambilan asli dari metadata EXIF (fallback ke GPS dan jam perangkat bila foto tidak memiliki EXIF).
- **Stamp Bergaya GPS Map Camera**:
  - Peta satelit mini gratis (Esri World Imagery, CORS-safe, dengan fallback offline) lengkap dengan pin merah dan kerucut arah kompas biru.
  - Kartu gelap semi-transparan di sisi kanan berisi badge pojok kanan atas (`GPS Map Camera`), judul lokasi, bendera negara vektor, Plus Code (Open Location Code) + alamat lengkap, koordinat `Lat / Long`, tanggal/jam + zona waktu GMT (`EN` / `ID`), dan baris `Note`.
- **Edit Manual Lengkap**: Ketuk stamp atau tombol **Edit Stamp** untuk memindahkan pin pada peta interaktif Leaflet (Satelit / Peta Jalan), mencari alamat, mengubah koordinat/alamat/Plus Code, mengatur tanggal/jam dan zona waktu manual, serta mengganti teks Badge dan Catatan.
- **Pratinjau, Unduh JPG, Bagikan, & Galeri Lokal**:
  - Foto mentah disimpan sementara saat pratinjau sehingga stamp dapat diedit ulang tanpa menumpuk stamp dua kali.
  - Unduh langsung sebagai JPG, bagikan via Web Share API (pada browser yang mendukung), dan simpan otomatis di **Galeri Riwayat** lokal berbasis IndexedDB.
- **Progressive Web App (PWA)**: Dapat di-install ke layar utama Android, iOS, dan Desktop dengan mode `standalone` serta dukungan mode offline.

## Install sebagai PWA di HP

- **Android (Chrome)**: Buka [https://geo-cam-two.vercel.app](https://geo-cam-two.vercel.app), lalu ketuk tombol **Install** di bar atas aplikasi (atau menu Chrome -> *Install app / Tambahkan ke layar utama*).
- **iPhone / iPad (Safari)**: Buka [https://geo-cam-two.vercel.app](https://geo-cam-two.vercel.app) di Safari, ketuk **Bagikan (Share)**, lalu pilih **Tambahkan ke Layar Utama (Add to Home Screen)**.

## Teknologi & Layanan Gratis

| Kebutuhan | Teknologi / Layanan |
| --- | --- |
| Frontend & Build | React 19, TypeScript, Vite 6, Tailwind CSS v4 |
| PWA & Offline Cache | `vite-plugin-pwa` (Workbox), generator ikon PNG zero-dependency |
| Render Foto & Stamp | HTML5 Canvas 2D |
| Peta Interaktif & Satelit | Leaflet + Esri World Imagery tiles (gratis, CORS-enabled) |
| Reverse Geocoding & Pencarian | OpenStreetMap Nominatim + fallback BigDataCloud |
| Plus Code | Implementasi Open Location Code lokal (offline, tanpa API key) |
| Pembacaan EXIF | `exifr` |
| Penyimpanan Riwayat | IndexedDB lokal di browser |

## Menjalankan Secara Lokal

Prasyarat: Node.js 20+ dan npm.

```bash
npm install
npm run dev
```

Perintah lainnya:

```bash
# Jalankan unit test (Plus Code & formatter tanggal/koordinat)
npm test

# Generate ikon PNG PWA, type-check TypeScript, dan build produksi ke dist/
npm run build

# Pratinjau hasil build produksi
npm run preview
```

> Catatan: Browser mewajibkan koneksi **HTTPS** (atau `localhost`) untuk mengakses kamera dan GPS perangkat.

## Struktur Proyek

```text
geo-cam/
├── public/                     # Ikon SVG & hasil ikon PNG PWA
├── scripts/
│   └── generate-pwa-icons.mjs  # Generator otomatis ikon PNG 180/192/512px
├── src/
│   ├── components/
│   │   ├── CountryFlagBadge.tsx
│   │   ├── EditStampDrawer.tsx
│   │   ├── HistoryGalleryModal.tsx
│   │   ├── PhotoPreviewModal.tsx
│   │   ├── PwaInstallModal.tsx
│   │   └── StampPreviewOverlay.tsx
│   ├── hooks/
│   │   ├── useCamera.ts
│   │   ├── useClock.ts
│   │   ├── useGeolocation.ts
│   │   └── usePwaInstall.ts
│   ├── types/
│   │   └── stamp.ts
│   ├── utils/
│   │   ├── exifReader.ts
│   │   ├── flagCanvas.ts
│   │   ├── formatters.ts
│   │   ├── geocoding.ts
│   │   ├── mapTiles.ts
│   │   ├── openLocationCode.ts
│   │   ├── photoStore.ts
│   │   └── stampRenderer.ts
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── vercel.json                 # Header PWA & SPA rewrite untuk Vercel
└── vite.config.ts              # Konfigurasi Vite, Tailwind v4, dan VitePWA
```

## Privasi

Seluruh pemrosesan kamera, pembacaan EXIF, penggabungan stamp ke gambar, dan galeri riwayat berjalan 100% lokal di browser perangkat Anda. Foto tidak pernah diunggah ke server mana pun. Hanya koordinat GPS (atau kata kunci pencarian alamat) yang dikirim ke layanan peta/geocoding publik untuk mengambil nama lokasi dan citra peta satelit.
