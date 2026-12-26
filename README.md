# Geo-Cam (GPS Map Camera PWA)

Aplikasi web kamera gratis (100% tanpa API berbayar) yang menambahkan stamp informasi lokasi GPS, peta satelit mini, Plus Code, alamat lengkap, koordinat, tanggal/jam, dan catatan langsung ke hasil foto, lengkap dengan galeri lokal dan opsi auto-backup ke Google Drive per perangkat.

**Live PWA:** [https://geo-cam-two.vercel.app](https://geo-cam-two.vercel.app)

## Fitur Utama

- **Kamera Langsung & Unggah Galeri**: Ambil foto langsung dari kamera perangkat (tombol putar kamera **Depan / Belakang** mengambang di pojok kanan atas viewfinder, rasio `Penuh`, `4:3`, `16:9`, pintasan tombol `Spasi`) atau unggah foto dari galeri perangkat.
- **Pembacaan EXIF Otomatis**: Saat mengunggah foto dari galeri, aplikasi otomatis membaca koordinat GPS dan waktu pengambilan asli dari metadata EXIF (fallback ke GPS dan jam perangkat bila foto tidak memiliki EXIF).
- **Stamp Bergaya GPS Map Camera**:
  - Peta satelit mini gratis (Esri World Imagery, CORS-safe, dengan fallback offline) lengkap dengan pin merah dan kerucut arah kompas biru.
  - Kartu gelap semi-transparan di sisi kanan berisi badge pojok kanan atas (`GPS Map Camera`), judul lokasi, bendera negara vektor, Plus Code (Open Location Code) + alamat lengkap, koordinat `Lat / Long`, tanggal/jam + zona waktu GMT (`EN` / `ID`), dan baris `Note`.
- **Edit Manual Lengkap**: Ketuk stamp atau tombol **Edit Stamp** untuk memindahkan pin pada peta interaktif Leaflet (Satelit / Peta Jalan), mencari alamat, mengubah koordinat/alamat/Plus Code, mengatur tanggal/jam dan zona waktu manual, serta mengganti teks Badge dan Catatan.
- **Pratinjau, Unduh JPG, Bagikan, & Galeri Lokal**:
  - Foto mentah disimpan sementara saat pratinjau sehingga stamp dapat diedit ulang tanpa menumpuk stamp dua kali.
  - Unduh langsung sebagai JPG, bagikan via Web Share API, dan simpan otomatis di **Galeri Riwayat** lokal berbasis IndexedDB.
- **Auto-Backup ke Google Drive per Perangkat (Opsional)**:
  - Setiap perangkat otomatis mendapatkan folder sendiri di dalam 1 folder induk Google Drive Anda (misalnya `Android-SM-A546E-8F2C` atau `iPhone-3D9A`) dan nama foldernya dapat diubah langsung dari tombol **Drive** di aplikasi.
  - Mendukung antrean offline: foto yang diambil saat offline disimpan di lokal dan otomatis terunggah ke Drive begitu perangkat kembali online.
- **Progressive Web App (PWA)**: Dapat di-install ke layar utama Android, iOS, dan Desktop dengan mode `standalone` serta dukungan mode offline.

## Install sebagai PWA di HP

- **Android (Chrome)**: Buka [https://geo-cam-two.vercel.app](https://geo-cam-two.vercel.app), lalu ketuk tombol **Install** di bar atas aplikasi (atau menu Chrome -> *Install app / Tambahkan ke layar utama*).
- **iPhone / iPad (Safari)**: Buka [https://geo-cam-two.vercel.app](https://geo-cam-two.vercel.app) di Safari, ketuk **Bagikan (Share)**, lalu pilih **Tambahkan ke Layar Utama (Add to Home Screen)**.

## Setup Auto-Backup Google Drive per Perangkat (Gratis)

Seluruh URL webhook dan kunci rahasia disimpan di **Vercel Environment Variables** sehingga repositori GitHub tetap aman meskipun bersifat publik.

1. Buat 1 folder induk di Google Drive Anda (misalnya `Geo-Cam`) dan salin ID foldernya dari URL: `https://drive.google.com/drive/folders/<ID_FOLDER>`.
2. Buka [https://script.google.com](https://script.google.com) -> **Proyek Baru** -> salin isi file `scripts/google-apps-script.gs`.
3. Isi `ROOT_FOLDER_ID` dengan ID folder Drive Anda (dan opsional isi `SHARED_SECRET` dengan teks acak).
4. Klik **Deploy** -> **New deployment** -> pilih tipe **Web app**:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
5. Salin **Web App URL** (akhiran `/exec`), lalu masukkan ke **Vercel Project Settings -> Environment Variables**:
   - `GDRIVE_WEBHOOK_URL` = Web App URL `/exec` Anda
   - `GDRIVE_SECRET` = samakan dengan `SHARED_SECRET` (opsional)
   - `EDIT_STAMP_PASSWORD` = sandi akses untuk membuka fitur **Edit Stamp** (sesi berlaku 7 hari lewat cookie `HttpOnly`; fitur disembunyikan bagi pengguna yang belum login)
6. Redeploy di Vercel. Setelah aktif, ikon **Drive** pada aplikasi otomatis berubah hijau dan setiap foto baru akan langsung masuk ke subfolder perangkat masing-masing.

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
| Penyimpanan Lokal & Cloud | IndexedDB lokal + Vercel Function (`/api/upload-drive`) + Google Apps Script |

## Menjalankan Secara Lokal

Prasyarat: Node.js 20+ dan npm.

```bash
npm install
npm run dev
```

Perintah lainnya:

```bash
# Jalankan unit test (Plus Code, formatter, & identitas folder perangkat)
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
├── api/
│   └── upload-drive.ts         # Vercel Function proxy ke Google Apps Script
├── public/                     # Ikon SVG & hasil ikon PNG PWA
├── scripts/
│   ├── generate-pwa-icons.mjs  # Generator otomatis ikon PNG 180/192/512px
│   └── google-apps-script.gs   # Template Apps Script folder otomatis per device
├── src/
│   ├── components/
│   │   ├── CountryFlagBadge.tsx
│   │   ├── DriveSettingsModal.tsx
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
│   │   ├── deviceIdentity.ts
│   │   ├── driveSync.ts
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
├── vercel.json                 # Header PWA & SPA rewrite (mengecualikan /api/*)
└── vite.config.ts              # Konfigurasi Vite, Tailwind v4, dan VitePWA
```

## Privasi

Seluruh pemrosesan kamera, pembacaan EXIF, penggabungan stamp ke gambar, dan galeri riwayat berjalan lokal di browser perangkat Anda. Foto hanya dikirim ke Google Drive pribadi milik pemilik deployment jika `GDRIVE_WEBHOOK_URL` dikonfigurasi dan tombol Auto-Backup diaktifkan.
