import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Cloud,
  CloudOff,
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
import { useEditAuth } from './hooks/useEditAuth';
import { readPhotoExif } from './utils/exifReader';
import { encodePlusCode, toShortPlusCode } from './utils/openLocationCode';
import { reverseGeocode } from './utils/geocoding';
import { listPhotoRecords } from './utils/photoStore';
import {
  enrichDeviceProfileModel,
  getOrInitDeviceProfile,
  resolveDeviceFolderName,
  setDeviceAutoSync,
  updateDeviceCustomName,
  type DeviceProfile,
} from './utils/deviceIdentity';
import { fetchDriveConfigStatus, syncPendingQueue } from './utils/driveSync';
import { StampPreviewOverlay } from './components/StampPreviewOverlay';
import { EditStampDrawer } from './components/EditStampDrawer';
import {
  PhotoPreviewModal,
  type PreviewSession,
} from './components/PhotoPreviewModal';
import { HistoryGalleryModal } from './components/HistoryGalleryModal';
import { PwaInstallModal } from './components/PwaInstallModal';
import { DriveSettingsModal } from './components/DriveSettingsModal';
import { EditLoginModal } from './components/EditLoginModal';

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
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [isIosInstallOpen, setIsIosInstallOpen] = useState(false);
  const [isDriveSettingsOpen, setIsDriveSettingsOpen] = useState(false);
  const [previewSession, setPreviewSession] = useState<PreviewSession | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [isProcessingUpload, setIsProcessingUpload] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [historyPhotos, setHistoryPhotos] = useState<CapturedPhotoRecord[]>([]);

  const [deviceProfile, setDeviceProfile] = useState<DeviceProfile>(() =>
    getOrInitDeviceProfile()
  );
  const [driveConfigured, setDriveConfigured] = useState(false);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const secretTapRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });

  const camera = useCamera();
  const geo = useGeolocation(language);
  const clock = useClock();
  const pwa = usePwaInstall();
  const editAuth = useEditAuth();

  const deviceFolderName = useMemo(
    () => resolveDeviceFolderName(deviceProfile),
    [deviceProfile]
  );

  const syncedCount = useMemo(
    () => historyPhotos.filter((p) => p.driveStatus === 'synced').length,
    [historyPhotos]
  );
  const pendingCount = useMemo(
    () =>
      historyPhotos.filter(
        (p) => p.driveStatus === 'pending' || p.driveStatus === 'failed'
      ).length,
    [historyPhotos]
  );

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

  const refreshDriveStatus = useCallback(async (force = false) => {
    const ok = await fetchDriveConfigStatus(force);
    setDriveConfigured(ok);
    return ok;
  }, []);

  const runQueueSync = useCallback(async () => {
    if (!deviceProfile.autoSyncEnabled) return;
    setIsSyncingQueue(true);
    try {
      await syncPendingQueue(deviceFolderName, reloadHistory);
    } finally {
      setIsSyncingQueue(false);
      reloadHistory();
    }
  }, [deviceFolderName, deviceProfile.autoSyncEnabled, reloadHistory]);

  useEffect(() => {
    reloadHistory();
    void enrichDeviceProfileModel(deviceProfile).then((updated) => {
      if (updated !== deviceProfile) {
        setDeviceProfile(updated);
      }
    });
    void refreshDriveStatus(false).then((configured) => {
      if (configured && deviceProfile.autoSyncEnabled && navigator.onLine) {
        void runQueueSync();
      }
    });
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically sync pending offline queue when connection returns
  useEffect(() => {
    if (pwa.isOnline && driveConfigured && deviceProfile.autoSyncEnabled && pendingCount > 0) {
      void runQueueSync();
    }
  }, [
    pwa.isOnline,
    driveConfigured,
    deviceProfile.autoSyncEnabled,
    pendingCount,
    runQueueSync,
  ]);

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
      mirrorHorizontal: camera.actualFacing === 'user',
      aspectMode,
      initialConfig: {
        ...stampConfig,
        timestamp: clock.isManualTime ? clock.timestamp : new Date(),
      },
      originBanner: null,
      sourceKind: 'camera',
    });
  }, [
    camera.videoRef,
    camera.status,
    camera.actualFacing,
    aspectMode,
    stampConfig,
    clock.isManualTime,
    clock.timestamp,
  ]);

  // Support discreet direct URL entry (?admin or #admin) without showing any visible login button
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wantsAdmin = params.has('admin') || window.location.hash === '#admin';
    if (!wantsAdmin) return;
    if (!editAuth.canEdit) {
      setIsLoginOpen(true);
    }
    params.delete('admin');
    const cleanQuery = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`;
    window.history.replaceState({}, '', cleanUrl);
    // Only inspect URL once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (isEditOpen || isLoginOpen || isGalleryOpen || isDriveSettingsOpen || previewSession) return;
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
  }, [
    camera.status,
    handleCapturePhoto,
    isDriveSettingsOpen,
    isEditOpen,
    isGalleryOpen,
    isLoginOpen,
    previewSession,
  ]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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

      let originBanner = editAuth.canEdit
        ? 'Foto tidak memiliki data EXIF GPS/waktu. Memakai lokasi & waktu saat ini (ketuk Edit Stamp untuk mengubah).'
        : 'Foto tidak memiliki data EXIF GPS/waktu. Memakai lokasi & waktu saat ini.';
      if (hasExifLocation && hasExifTime) {
        originBanner = editAuth.canEdit
          ? 'Lokasi dan waktu diambil otomatis dari EXIF foto. Anda tetap dapat mengubahnya melalui Edit Stamp.'
          : 'Lokasi dan waktu diambil otomatis dari EXIF foto.';
      } else if (hasExifLocation) {
        originBanner = editAuth.canEdit
          ? 'Lokasi diambil dari EXIF foto; waktu memakai jam saat ini. Ketuk Edit Stamp jika ingin disesuaikan.'
          : 'Lokasi diambil dari EXIF foto; waktu memakai jam saat ini.';
      } else if (hasExifTime) {
        originBanner = editAuth.canEdit
          ? 'Waktu diambil dari EXIF foto; lokasi memakai GPS/pengaturan saat ini. Ketuk Edit Stamp jika ingin disesuaikan.'
          : 'Waktu diambil dari EXIF foto; lokasi memakai GPS saat ini.';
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
        label: editAuth.canEdit ? 'GPS Mati (Atur Manual)' : 'GPS Tidak Aktif',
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
          onClick={() => {
            if (editAuth.canEdit) {
              setIsEditOpen(true);
              return;
            }
            const now = Date.now();
            if (now - secretTapRef.current.lastTs <= 1200) {
              secretTapRef.current.count += 1;
            } else {
              secretTapRef.current.count = 1;
            }
            secretTapRef.current.lastTs = now;
            if (secretTapRef.current.count >= 3) {
              secretTapRef.current.count = 0;
              setIsLoginOpen(true);
            } else {
              geo.refreshGps();
            }
          }}
          title={
            editAuth.canEdit
              ? geo.gpsError ?? 'Ketuk untuk ubah lokasi & waktu'
              : geo.gpsError ?? 'Status GPS saat ini'
          }
          className="inline-flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-left text-xs font-medium text-slate-100 transition-colors hover:border-emerald-500/50 sm:max-w-[320px] sm:text-sm"
        >
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${gpsStatusMeta.dotClass}`}
          />
          <span className="truncate">{gpsStatusMeta.label}</span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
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
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-500 px-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 sm:px-3"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install</span>
            </button>
          )}

          {/* Google Drive Backup & Device Folder Button */}
          <button
            type="button"
            onClick={() => setIsDriveSettingsOpen(true)}
            aria-label="Pengaturan backup Google Drive dan nama perangkat"
            title={`Backup Google Drive (Folder: ${deviceFolderName})`}
            className={`relative inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors hover:bg-white/10 ${
              driveConfigured && deviceProfile.autoSyncEnabled
                ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-300'
                : 'border-white/12 bg-[#0b0d10] text-slate-300'
            }`}
          >
            {driveConfigured && deviceProfile.autoSyncEnabled ? (
              <Cloud className="h-4 w-4 shrink-0" />
            ) : (
              <CloudOff className="h-4 w-4 shrink-0" />
            )}
            <span className="hidden md:inline">Drive</span>
            {pendingCount > 0 && (
              <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-slate-950">
                {pendingCount}
              </span>
            )}
          </button>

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
        </div>
      </header>

      {!pwa.isOnline && (
        <div className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-950/60 px-4 py-1.5 text-center text-xs text-amber-100">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Mode Offline: kamera, stamp, dan galeri lokal tetap berjalan tanpa internet.</span>
        </div>
      )}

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
          <video
            ref={camera.videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${
              camera.actualFacing === 'user' ? '-scale-x-100' : ''
            } ${camera.status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
          />

          {/* Dedicated Always-Visible Floating Camera Flip Button (Front / Rear) */}
          {(camera.status === 'ready' || camera.isSwitching) && (
            <button
              type="button"
              onClick={camera.toggleFacingMode}
              disabled={camera.isSwitching}
              aria-label={
                camera.actualFacing === 'user'
                  ? 'Putar ke kamera belakang'
                  : 'Putar ke kamera depan'
              }
              title="Putar kamera depan / belakang"
              className="absolute top-3 right-3 z-20 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/25 bg-[#0b0d10]/78 px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#14181f] active:scale-95 disabled:opacity-60"
            >
              <SwitchCamera
                className={`h-4 w-4 ${camera.isSwitching ? 'animate-spin' : ''}`}
              />
              <span>{camera.actualFacing === 'user' ? 'Depan' : 'Belakang'}</span>
            </button>
          )}

          {/* Transient Switch Notice (e.g. single-camera desktop) */}
          {camera.switchNotice && (
            <div className="pointer-events-none absolute top-16 right-3 left-3 z-20 flex justify-center">
              <div className="rounded-lg border border-white/15 bg-[#0b0d10]/88 px-3 py-1.5 text-xs text-slate-100">
                {camera.switchNotice}
              </div>
            </div>
          )}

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

          {isFlashing && (
            <div
              aria-hidden="true"
              className="animate-shutter-flash pointer-events-none absolute inset-0 z-30 bg-white"
            />
          )}

          {isProcessingUpload && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70">
              <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-[#14181f] px-4 py-3 text-sm text-white">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400" />
                Membaca foto & metadata EXIF...
              </div>
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto max-w-4xl">
            <StampPreviewOverlay
              config={stampConfig}
              isGeocoding={geo.isGeocoding}
              canEdit={editAuth.canEdit}
              onEditClick={editAuth.canEdit ? () => setIsEditOpen(true) : undefined}
            />
          </div>
        </div>
      </main>

      {/* Bottom Camera Control Deck */}
      <footer className="safe-pb z-20 shrink-0 border-t border-white/10 bg-[#14181f] px-4 pt-3">
        <div className="mx-auto grid max-w-xl grid-cols-[1fr_auto_1fr] items-center gap-3">
          {/* Left Zone: History Gallery + (Hidden unless logged in) Edit Stamp */}
          <div className="flex items-center justify-start gap-2.5 sm:gap-3">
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

            {editAuth.canEdit && (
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
            )}
          </div>

          {/* Center Zone: Always-Centered Shutter Button */}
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

          {/* Right Zone: Refresh GPS + Upload Photo */}
          <div className="flex items-center justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                if (editAuth.canEdit && geo.isManualLocation) {
                  setIsEditOpen(true);
                } else {
                  geo.refreshGps();
                }
              }}
              aria-label="Perbarui lokasi GPS"
              title={
                editAuth.canEdit && geo.isManualLocation
                  ? 'Sedang memakai lokasi manual, ketuk untuk ubah'
                  : 'Segarkan lokasi GPS saat ini'
              }
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
            >
              <MapPin className="h-4 w-4 text-emerald-400" />
              <span className="hidden sm:inline">Lokasi</span>
            </button>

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
        </div>
      </footer>

      {editAuth.canEdit && (
        <EditStampDrawer
          open={isEditOpen}
          config={stampConfig}
          allowResetLiveGps
          onClose={() => setIsEditOpen(false)}
          onResetToLiveGps={geo.resetToLiveGps}
          onLogout={() => {
            void editAuth.logout();
            setIsEditOpen(false);
          }}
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
      )}

      <EditLoginModal
        open={isLoginOpen && !editAuth.canEdit}
        isSubmitting={editAuth.isSubmitting}
        error={editAuth.error}
        onSubmit={editAuth.login}
        onClose={() => setIsLoginOpen(false)}
        onClearError={editAuth.clearError}
      />

      <PhotoPreviewModal
        session={previewSession}
        deviceFolderName={deviceFolderName}
        autoSyncEnabled={deviceProfile.autoSyncEnabled}
        driveConfigured={driveConfigured}
        canEditStamp={editAuth.canEdit}
        onClose={() => setPreviewSession(null)}
        onHistoryChanged={reloadHistory}
      />

      <HistoryGalleryModal
        open={isGalleryOpen}
        photos={historyPhotos}
        driveConfigured={driveConfigured}
        isSyncingNow={isSyncingQueue}
        onSyncNow={() => void runQueueSync()}
        onClose={() => setIsGalleryOpen(false)}
        onHistoryChanged={reloadHistory}
      />

      <DriveSettingsModal
        open={isDriveSettingsOpen}
        profile={deviceProfile}
        driveConfigured={driveConfigured}
        isOnline={pwa.isOnline}
        syncedCount={syncedCount}
        pendingCount={pendingCount}
        isSyncingNow={isSyncingQueue}
        onClose={() => setIsDriveSettingsOpen(false)}
        onSaveCustomName={(customName) => {
          setDeviceProfile((prev) => updateDeviceCustomName(prev, customName));
        }}
        onToggleAutoSync={(enabled) => {
          setDeviceProfile((prev) => setDeviceAutoSync(prev, enabled));
        }}
        onSyncNow={() => void runQueueSync()}
        onRefreshStatus={() => void refreshDriveStatus(true)}
      />

      <PwaInstallModal
        open={isIosInstallOpen}
        onClose={() => setIsIosInstallOpen(false)}
      />
    </div>
  );
}
