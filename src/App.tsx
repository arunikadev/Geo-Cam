import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Image as ImageIcon,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  SwitchCamera,
  Upload,
  WifiOff,
} from 'lucide-react';
import type {
  AspectMode,
  CapturedPhotoRecord,
  StampConfig,
  StampLanguage,
} from './types/stamp';
import { useCamera } from './hooks/useCamera';
import { useGeolocation } from './hooks/useGeolocation';
import { useClock } from './hooks/useClock';
import { usePwaInstall } from './hooks/usePwaInstall';
import { readPhotoExif } from './utils/exifReader';
import { encodePlusCode, toShortPlusCode } from './utils/openLocationCode';
import { reverseGeocode } from './utils/geocoding';
import { listPhotoRecords } from './utils/photoStore';
import { StampPreviewOverlay } from './components/StampPreviewOverlay';
import { EditStampDrawer } from './components/EditStampDrawer';
import {
  PhotoPreviewModal,
  type PreviewSession,
} from './components/PhotoPreviewModal';
import { HistoryGalleryModal } from './components/HistoryGalleryModal';
import { PwaInstallModal } from './components/PwaInstallModal';

function createUniqueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function decodeUploadedImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fallback to HTMLImageElement below
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('File gambar tidak dapat dibaca.'));
    };
    img.src = url;
  });
}

function cycleAspectMode(current: AspectMode): AspectMode {
  if (current === 'full') return '4:3';
  if (current === '4:3') return '16:9';
  return 'full';
}

export default function App() {
  const [language, setLanguage] = useState<StampLanguage>('en');
  const [badgeText, setBadgeText] = useState('GPS Map Camera');
  const [noteText, setNoteText] = useState('Captured by GPS Map Camera');
  const [aspectMode, setAspectMode] = useState<AspectMode>('full');

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [isIosInstallOpen, setIsIosInstallOpen] = useState(false);
  const [previewSession, setPreviewSession] = useState<PreviewSession | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [isProcessingUpload, setIsProcessingUpload] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [historyPhotos, setHistoryPhotos] = useState<CapturedPhotoRecord[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const camera = useCamera();
  const geo = useGeolocation(language);
  const clock = useClock();
  const pwa = usePwaInstall();

  const stampConfig: StampConfig = useMemo(
    () => ({
      location: geo.location,
      timestamp: clock.timestamp,
      timezoneOffsetMinutes: clock.timezoneOffsetMinutes,
      isManualTime: clock.isManualTime,
      isManualLocation: geo.isManualLocation,
      badgeText,
      noteText,
      language,
    }),
    [
      geo.location,
      geo.isManualLocation,
      clock.timestamp,
      clock.timezoneOffsetMinutes,
      clock.isManualTime,
      badgeText,
      noteText,
      language,
    ]
  );

  const reloadHistory = useCallback(() => {
    void listPhotoRecords().then(setHistoryPhotos);
  }, []);

  useEffect(() => {
    reloadHistory();
  }, [reloadHistory]);

  // Latest gallery thumbnail URL for bottom-left button
  const latestThumbUrl = useMemo(() => {
    const latest = historyPhotos[0];
    if (!latest) return null;
    return URL.createObjectURL(latest.thumbnailBlob || latest.blob);
  }, [historyPhotos]);

  useEffect(() => {
    return () => {
      if (latestThumbUrl) URL.revokeObjectURL(latestThumbUrl);
    };
  }, [latestThumbUrl]);

  const handleCapturePhoto = useCallback(async () => {
    const video = camera.videoRef.current;
    if (!video || camera.status !== 'ready' || video.videoWidth === 0) return;

    setIsFlashing(true);
    window.setTimeout(() => setIsFlashing(false), 200);

    // Freeze current video frame onto an ImageBitmap/Image so user can re-edit stamp later cleanly
    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = video.videoWidth;
    frameCanvas.height = video.videoHeight;
    const ctx = frameCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, frameCanvas.width, frameCanvas.height);

    let rawSource: ImageBitmap | HTMLImageElement;
    if (typeof createImageBitmap === 'function') {
      rawSource = await createImageBitmap(frameCanvas);
    } else {
      const dataUrl = frameCanvas.toDataURL('image/jpeg', 0.96);
      rawSource = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Gagal menangkap frame kamera.'));
        img.src = dataUrl;
      });
    }

    setPreviewSession({
      id: createUniqueId(),
      rawSource,
      mirrorHorizontal: camera.facingMode === 'user',
      aspectMode,
      initialConfig: {
        ...stampConfig,
        timestamp: clock.isManualTime ? clock.timestamp : new Date(),
      },
      originBanner: null,
      sourceKind: 'camera',
    });
  }, [camera.videoRef, camera.status, camera.facingMode, aspectMode, stampConfig, clock.isManualTime, clock.timestamp]);

  // Keyboard shortcut: Space to capture when no dialog is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (isEditOpen || isGalleryOpen || previewSession) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
        return;
      }
      if (camera.status === 'ready') {
        e.preventDefault();
        void handleCapturePhoto();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [camera.status, handleCapturePhoto, isEditOpen, isGalleryOpen, previewSession]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input so selecting the same file again still triggers onChange
    e.target.value = '';
    if (!file) return;

    setIsProcessingUpload(true);
    setUploadError(null);

    try {
      const [rawSource, exif] = await Promise.all([
        decodeUploadedImage(file),
        readPhotoExif(file),
      ]);

      let uploadLocation = stampConfig.location;
      let hasExifLocation = false;
      let hasExifTime = false;

      if (typeof exif.lat === 'number' && typeof exif.lng === 'number') {
        hasExifLocation = true;
        const shortCode = toShortPlusCode(encodePlusCode(exif.lat, exif.lng, 11));
        const geocoded = await reverseGeocode(exif.lat, exif.lng, language);
        uploadLocation = {
          lat: exif.lat,
          lng: exif.lng,
          accuracy: null,
          heading: null,
          headline: geocoded.headline,
          addressLine: geocoded.addressLine,
          countryCode: geocoded.countryCode,
          plusCode: geocoded.plusCode || shortCode,
          source: 'exif',
        };
      }

      let uploadTimestamp = clock.isManualTime ? clock.timestamp : new Date();
      if (exif.timestamp) {
        hasExifTime = true;
        uploadTimestamp = exif.timestamp;
      }

      let originBanner =
        'Foto tidak memiliki data EXIF GPS/waktu. Memakai lokasi & waktu saat ini (ketuk Edit Stamp untuk mengubah).';
      if (hasExifLocation && hasExifTime) {
        originBanner =
          'Lokasi dan waktu diambil otomatis dari EXIF foto. Anda tetap dapat mengubahnya melalui Edit Stamp.';
      } else if (hasExifLocation) {
        originBanner =
          'Lokasi diambil dari EXIF foto; waktu memakai jam saat ini. Ketuk Edit Stamp jika ingin disesuaikan.';
      } else if (hasExifTime) {
        originBanner =
          'Waktu diambil dari EXIF foto; lokasi memakai GPS/pengaturan saat ini. Ketuk Edit Stamp jika ingin disesuaikan.';
      }

      setPreviewSession({
        id: createUniqueId(),
        rawSource,
        mirrorHorizontal: false,
        aspectMode: 'full',
        initialConfig: {
          ...stampConfig,
          location: uploadLocation,
          isManualLocation: hasExifLocation || stampConfig.isManualLocation,
          timestamp: uploadTimestamp,
          isManualTime: hasExifTime || clock.isManualTime,
        },
        originBanner,
        sourceKind: 'upload',
      });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Gagal membaca file gambar yang dipilih.'
      );
    } finally {
      setIsProcessingUpload(false);
    }
  };

  const gpsStatusMeta = (() => {
    if (geo.gpsStatus === 'locked') {
      const acc = geo.location.accuracy !== null ? ` ±${geo.location.accuracy}m` : '';
      return {
        dotClass: 'bg-emerald-400',
        label: `GPS Aktif${acc}`,
      };
    }
    if (geo.gpsStatus === 'manual') {
      return {
        dotClass: 'bg-sky-400',
        label: 'Lokasi Manual',
      };
    }
    if (geo.gpsStatus === 'error') {
      return {
        dotClass: 'bg-red-400',
        label: 'GPS Mati (Atur Manual)',
      };
    }
    return {
      dotClass: 'bg-amber-400',
      label: 'Mencari GPS...',
    };
  })();

  const viewfinderFrameClass =
    aspectMode === '16:9'
      ? 'aspect-video max-h-full w-full'
      : aspectMode === '4:3'
        ? 'aspect-[4/3] max-h-full w-full'
        : 'h-full w-full';

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#0b0d10] text-slate-50">
      {/* Hidden Gallery Upload Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Unggah foto dari galeri"
      />

      {/* Top HUD Bar */}
      <header className="safe-pt z-20 flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#14181f] px-3 py-2 sm:px-4">
        <button
          type="button"
          onClick={() => setIsEditOpen(true)}
          title={geo.gpsError ?? 'Ketuk untuk ubah lokasi & waktu'}
          className="inline-flex min-h-[44px] max-w-[54%] items-center gap-2 rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-left text-xs font-medium text-slate-100 transition-colors hover:border-emerald-500/50 sm:text-sm"
        >
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${gpsStatusMeta.dotClass}`}
          />
          <span className="truncate">{gpsStatusMeta.label}</span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {!pwa.isInstalled && (pwa.canInstall || pwa.isIosGuideAvailable) && (
            <button
              type="button"
              onClick={() => {
                if (pwa.canInstall) {
                  void pwa.promptInstall();
                } else {
                  setIsIosInstallOpen(true);
                }
              }}
              aria-label="Install aplikasi ke layar utama"
              title="Install GPS Map Camera sebagai aplikasi"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setLanguage((prev) => (prev === 'en' ? 'id' : 'en'))}
            aria-label="Ganti bahasa format stamp"
            title="Bahasa format tanggal & alamat pada stamp"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/12 bg-[#0b0d10] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            {language.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={() => setAspectMode((prev) => cycleAspectMode(prev))}
            aria-label="Ubah rasio kamera"
            title="Rasio bingkai kamera"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/12 bg-[#0b0d10] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            {aspectMode === 'full' ? 'Penuh' : aspectMode}
          </button>

          {camera.status === 'ready' && (
            <button
              type="button"
              onClick={camera.toggleFacingMode}
              disabled={!camera.hasMultipleCameras}
              aria-label="Putar kamera depan atau belakang"
              title={
                camera.hasMultipleCameras
                  ? 'Ganti kamera depan / belakang'
                  : 'Hanya 1 kamera terdeteksi'
              }
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/12 bg-[#0b0d10] text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40"
            >
              <SwitchCamera className="h-5 w-5" />
            </button>
          )}
        </div>
      </header>

      {/* Offline Status Strip */}
      {!pwa.isOnline && (
        <div className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-950/60 px-4 py-1.5 text-center text-xs text-amber-100">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Mode Offline: kamera, stamp, dan galeri lokal tetap berjalan tanpa internet.</span>
        </div>
      )}

      {/* Optional Upload Error Strip */}
      {uploadError && (
        <div className="flex items-center justify-between gap-3 border-b border-red-500/30 bg-red-950/60 px-4 py-2 text-xs text-red-100">
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="font-semibold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Main Viewfinder Stage */}
      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
        <div
          className={`relative flex items-center justify-center overflow-hidden bg-[#06080a] ${viewfinderFrameClass}`}
        >
          {/* Live Camera Stream */}
          <video
            ref={camera.videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${
              camera.facingMode === 'user' ? '-scale-x-100' : ''
            } ${camera.status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
          />

          {/* Camera Starting State */}
          {camera.status === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-slate-700 border-t-emerald-400" />
              <p className="text-sm font-medium text-slate-200">
                Menghubungkan ke kamera...
              </p>
              <p className="max-w-xs text-xs text-slate-400">
                Izinkan akses kamera dan lokasi pada browser saat diminta.
              </p>
            </div>
          )}

          {/* Camera Unavailable / Permission Denied Fallback State */}
          {camera.status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-5 pb-44 text-center sm:pb-52">
              <div className="max-w-md rounded-2xl border border-white/12 bg-[#14181f] p-5">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#0b0d10] text-slate-300 ring-1 ring-white/10">
                  <Camera className="h-6 w-6" />
                </div>
                <h1 className="text-base font-semibold text-white">
                  Kamera Tidak Tersedia
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                  {camera.errorMessage}
                </p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                  >
                    <Upload className="h-4 w-4" />
                    Unggah Foto dari Galeri
                  </button>
                  <button
                    type="button"
                    onClick={camera.retryCamera}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#1e2631] px-4 text-sm font-medium text-white transition-colors hover:bg-[#283241]"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Coba Lagi
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Single-shot Shutter Flash Overlay */}
          {isFlashing && (
            <div
              aria-hidden="true"
              className="animate-shutter-flash pointer-events-none absolute inset-0 z-30 bg-white"
            />
          )}

          {/* Upload Processing Indicator */}
          {isProcessingUpload && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70">
              <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-[#14181f] px-4 py-3 text-sm text-white">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400" />
                Membaca foto & metadata EXIF...
              </div>
            </div>
          )}

          {/* Live WYSIWYG GPS Map Camera Stamp Overlay */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto max-w-4xl">
            <StampPreviewOverlay
              config={stampConfig}
              isGeocoding={geo.isGeocoding}
              onEditClick={() => setIsEditOpen(true)}
            />
          </div>
        </div>
      </main>

      {/* Bottom Camera Control Deck */}
      <footer className="safe-pb z-20 shrink-0 border-t border-white/10 bg-[#14181f] px-4 pt-3">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
          {/* Left: Local History Gallery Button */}
          <button
            type="button"
            onClick={() => setIsGalleryOpen(true)}
            aria-label={`Buka galeri riwayat (${historyPhotos.length} foto)`}
            className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#0b0d10] text-slate-200 transition-colors hover:border-white/35"
          >
            {latestThumbUrl ? (
              <img
                src={latestThumbUrl}
                alt="Foto terakhir"
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon className="h-5 w-5 text-slate-400" />
            )}
            {historyPhotos.length > 0 && (
              <span className="absolute right-0.5 bottom-0.5 rounded bg-black/80 px-1 text-[10px] font-semibold text-white">
                {historyPhotos.length}
              </span>
            )}
          </button>

          {/* Edit Stamp Quick Button */}
          <button
            type="button"
            onClick={() => setIsEditOpen(true)}
            aria-label="Edit stamp lokasi dan waktu"
            title="Edit lokasi, waktu, badge, dan catatan stamp"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
          >
            <SlidersHorizontal className="h-4 w-4 text-slate-300" />
            <span className="hidden sm:inline">Edit Stamp</span>
          </button>

          {/* Center: Tactile Shutter Button */}
          <button
            type="button"
            onClick={() => void handleCapturePhoto()}
            disabled={camera.status !== 'ready'}
            aria-label="Ambil foto dengan stamp GPS"
            title={
              camera.status === 'ready'
                ? 'Ambil foto (Spasi)'
                : 'Kamera belum siap'
            }
            className="group relative flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full border-[3px] border-white p-1 transition-transform active:scale-95 disabled:border-slate-600 disabled:opacity-45"
          >
            <span className="h-full w-full rounded-full bg-white transition-colors group-hover:bg-slate-100 group-disabled:bg-slate-600" />
          </button>

          {/* Refresh GPS Button */}
          <button
            type="button"
            onClick={() => {
              if (geo.isManualLocation) {
                setIsEditOpen(true);
              } else {
                geo.refreshGps();
              }
            }}
            aria-label="Perbarui lokasi GPS"
            title={
              geo.isManualLocation
                ? 'Sedang memakai lokasi manual, ketuk untuk ubah'
                : 'Segarkan lokasi GPS saat ini'
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
          >
            <MapPin className="h-4 w-4 text-emerald-400" />
            <span className="hidden sm:inline">Lokasi</span>
          </button>

          {/* Right: Upload Photo from Gallery */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessingUpload}
            aria-label="Unggah foto dari galeri"
            title="Unggah foto dari galeri untuk diberi stamp"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#0b0d10] text-slate-100 transition-colors hover:border-emerald-400/60 hover:bg-[#1a222d] disabled:opacity-50"
          >
            <Upload className="h-5 w-5" />
          </button>
        </div>
      </footer>

      {/* Live Camera Stamp Editor Drawer */}
      <EditStampDrawer
        open={isEditOpen}
        config={stampConfig}
        allowResetLiveGps
        onClose={() => setIsEditOpen(false)}
        onResetToLiveGps={geo.resetToLiveGps}
        onApply={(next) => {
          if (next.isManualLocation) {
            geo.applyManualLocation(next.location);
          }
          if (next.isManualTime) {
            clock.setManualTime(next.timestamp, next.timezoneOffsetMinutes);
          } else {
            clock.resetToAutoTime();
          }
          setBadgeText(next.badgeText);
          setNoteText(next.noteText);
          setLanguage(next.language);
        }}
      />

      {/* Post-Capture / Uploaded Photo Preview Modal */}
      <PhotoPreviewModal
        session={previewSession}
        onClose={() => setPreviewSession(null)}
        onHistoryChanged={reloadHistory}
      />

      {/* Local Browser IndexedDB History Gallery */}
      <HistoryGalleryModal
        open={isGalleryOpen}
        photos={historyPhotos}
        onClose={() => setIsGalleryOpen(false)}
        onHistoryChanged={reloadHistory}
      />

      {/* iOS Safari Add to Home Screen Guide */}
      <PwaInstallModal
        open={isIosInstallOpen}
        onClose={() => setIsIosInstallOpen(false)}
      />
    </div>
  );
}
