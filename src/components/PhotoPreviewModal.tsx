import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  Pencil,
  Share2,
  X,
} from 'lucide-react';
import type {
  AspectMode,
  CapturedPhotoRecord,
  DriveSyncStatus,
  StampConfig,
} from '../types/stamp';
import { renderStampedPhoto } from '../utils/stampRenderer';
import { buildPhotoFilename, formatCoordinates, formatStampDate } from '../utils/formatters';
import { savePhotoRecord } from '../utils/photoStore';
import { uploadRecordToDrive } from '../utils/driveSync';
import { EditStampDrawer } from './EditStampDrawer';

export interface PreviewSession {
  id: string;
  rawSource: ImageBitmap | HTMLImageElement;
  mirrorHorizontal: boolean;
  aspectMode: AspectMode;
  initialConfig: StampConfig;
  originBanner: string | null;
  sourceKind: 'camera' | 'upload';
}

interface PhotoPreviewModalProps {
  session: PreviewSession | null;
  deviceFolderName: string;
  autoSyncEnabled: boolean;
  driveConfigured: boolean;
  canEditStamp: boolean;
  onClose: () => void;
  onHistoryChanged: () => void;
}

export function PhotoPreviewModal({
  session,
  deviceFolderName,
  autoSyncEnabled,
  driveConfigured,
  canEditStamp,
  onClose,
  onHistoryChanged,
}: PhotoPreviewModalProps) {
  const [stampConfig, setStampConfig] = useState<StampConfig | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [renderedBlob, setRenderedBlob] = useState<Blob | null>(null);
  const [thumbnailBlob, setThumbnailBlob] = useState<Blob | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [savedToHistory, setSavedToHistory] = useState(false);
  const [driveStatus, setDriveStatus] = useState<DriveSyncStatus>('disabled');
  const [driveFileUrl, setDriveFileUrl] = useState<string | undefined>(undefined);
  const [driveMessage, setDriveMessage] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!session) {
      setStampConfig(null);
      setRenderedBlob(null);
      setThumbnailBlob(null);
      setSavedToHistory(false);
      setDriveStatus('disabled');
      setDriveFileUrl(undefined);
      setDriveMessage(null);
      setFeedbackMsg(null);
      return;
    }
    setStampConfig(session.initialConfig);
    setSavedToHistory(false);
    setDriveStatus('disabled');
    setDriveFileUrl(undefined);
    setDriveMessage(null);
    setFeedbackMsg(null);
  }, [session]);

  useEffect(() => {
    if (!session || !stampConfig) return;
    let cancelled = false;

    async function renderNow() {
      if (!session || !stampConfig) return;
      setIsRendering(true);
      setRenderError(null);
      try {
        const result = await renderStampedPhoto(session.rawSource, stampConfig, {
          mirrorHorizontal: session.mirrorHorizontal,
          aspectMode: session.aspectMode,
          quality: 0.92,
        });
        if (cancelled) return;

        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current);
        }
        const nextUrl = URL.createObjectURL(result.blob);
        previewUrlRef.current = nextUrl;

        setPreviewUrl(nextUrl);
        setRenderedBlob(result.blob);
        setThumbnailBlob(result.thumbnailBlob);

        const shouldUploadToDrive = autoSyncEnabled && driveConfigured;
        const filename = buildPhotoFilename(
          stampConfig.timestamp,
          stampConfig.timezoneOffsetMinutes
        );
        const record: CapturedPhotoRecord = {
          id: session.id,
          createdAt: Date.now(),
          filename,
          blob: result.blob,
          thumbnailBlob: result.thumbnailBlob,
          headline: stampConfig.location.headline,
          coordinatesText: formatCoordinates(
            stampConfig.location.lat,
            stampConfig.location.lng
          ),
          dateText: formatStampDate(
            stampConfig.timestamp,
            stampConfig.timezoneOffsetMinutes,
            stampConfig.language
          ),
          noteText: stampConfig.noteText,
          driveStatus: shouldUploadToDrive ? 'pending' : 'disabled',
          driveFolderName: deviceFolderName,
        };
        await savePhotoRecord(record);
        if (cancelled) return;

        setSavedToHistory(true);
        onHistoryChanged();

        if (shouldUploadToDrive) {
          setDriveStatus('uploading');
          setDriveMessage(`Mengunggah ke Google Drive (${deviceFolderName})...`);
          const outcome = await uploadRecordToDrive(record, deviceFolderName);
          if (cancelled) return;
          setDriveStatus(outcome.status);
          setDriveFileUrl(outcome.fileUrl);
          if (outcome.ok) {
            setDriveMessage(
              `Tersimpan di Google Drive (${outcome.folderName || deviceFolderName})`
            );
          } else if (outcome.status === 'pending') {
            setDriveMessage('Tersimpan lokal (antre upload ke Drive saat online)');
          } else {
            setDriveMessage(outcome.error || 'Gagal mengunggah ke Drive (tersimpan di lokal)');
          }
          onHistoryChanged();
        } else {
          setDriveStatus('disabled');
          setDriveMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error ? err.message : 'Gagal merender stamp pada foto.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsRendering(false);
        }
      }
    }

    void renderNow();

    return () => {
      cancelled = true;
    };
  }, [
    session,
    stampConfig,
    autoSyncEnabled,
    driveConfigured,
    deviceFolderName,
    onHistoryChanged,
  ]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!session || isEditing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, isEditing, onClose]);

  if (!session || !stampConfig) return null;

  const filename = buildPhotoFilename(
    stampConfig.timestamp,
    stampConfig.timezoneOffsetMinutes
  );

  const handleDownload = () => {
    if (!renderedBlob) return;
    const url = URL.createObjectURL(renderedBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFeedbackMsg(`Disimpan sebagai ${filename}`);
  };

  const handleShare = async () => {
    if (!renderedBlob) return;
    const file = new File([renderedBlob], filename, { type: 'image/jpeg' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: stampConfig.location.headline || 'Foto GPS Map Camera',
          files: [file],
        });
        setFeedbackMsg('Berhasil membuka menu bagikan.');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setFeedbackMsg('Gagal membagikan file. Gunakan tombol Unduh JPG.');
      }
    } else {
      setFeedbackMsg(
        'Browser perangkat ini belum mendukung bagikan file langsung. Silakan tekan Unduh JPG.'
      );
    }
  };

  const handleManualSaveClick = async () => {
    if (!renderedBlob || !thumbnailBlob) return;
    const record: CapturedPhotoRecord = {
      id: session.id,
      createdAt: Date.now(),
      filename,
      blob: renderedBlob,
      thumbnailBlob,
      headline: stampConfig.location.headline,
      coordinatesText: formatCoordinates(
        stampConfig.location.lat,
        stampConfig.location.lng
      ),
      dateText: formatStampDate(
        stampConfig.timestamp,
        stampConfig.timezoneOffsetMinutes,
        stampConfig.language
      ),
      noteText: stampConfig.noteText,
      driveStatus,
      driveFileUrl,
      driveFolderName: deviceFolderName,
    };
    await savePhotoRecord(record);
    setSavedToHistory(true);
    onHistoryChanged();
    setFeedbackMsg('Tersimpan di galeri riwayat browser.');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Hasil Foto"
      className="fixed inset-0 z-40 flex flex-col bg-[#0b0d10] text-slate-100"
    >
      <header className="safe-pt flex items-center justify-between border-b border-white/10 bg-[#14181f] px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-white sm:text-base">
            Pratinjau Hasil Foto
          </h2>
          <p className="truncate text-xs text-slate-400">
            {savedToHistory
              ? 'Tersimpan otomatis di galeri riwayat perangkat'
              : 'Menyiapkan hasil foto...'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canEditStamp && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#1e2631] px-3 text-xs font-medium text-white transition-colors hover:bg-[#283241] sm:text-sm"
            >
              <Pencil className="h-4 w-4" />
              Edit Stamp
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {session.originBanner && (
        <div className="border-b border-white/10 bg-[#11161d] px-4 py-2 text-center text-xs text-slate-300">
          {session.originBanner}
        </div>
      )}

      {driveMessage && (
        <div
          className={`flex items-center justify-center gap-2 border-b border-white/10 px-4 py-1.5 text-center text-xs ${
            driveStatus === 'synced'
              ? 'bg-emerald-950/40 text-emerald-200'
              : driveStatus === 'failed'
                ? 'bg-red-950/40 text-red-200'
                : 'bg-[#11161d] text-slate-200'
          }`}
        >
          {driveStatus === 'failed' ? (
            <CloudOff className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Cloud className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{driveMessage}</span>
          {driveFileUrl && (
            <a
              href={driveFileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline hover:text-white"
            >
              Buka
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-[#06080a] p-3 sm:p-6">
        {isRendering && !previewUrl && (
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400" />
            <p className="text-sm text-slate-300">
              Menyusun peta satelit dan stamp lokasi...
            </p>
          </div>
        )}

        {renderError && (
          <div className="max-w-sm rounded-xl border border-red-500/30 bg-red-950/40 p-4 text-center">
            <p className="text-sm font-medium text-red-200">{renderError}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-3 min-h-[44px] rounded-lg bg-white/10 px-4 text-sm font-medium text-white hover:bg-white/20"
            >
              Kembali ke Kamera
            </button>
          </div>
        )}

        {previewUrl && (
          <img
            src={previewUrl}
            alt="Hasil foto dengan stamp lokasi GPS"
            className={`max-h-full max-w-full rounded-lg object-contain transition-opacity ${
              isRendering ? 'opacity-60' : 'opacity-100'
            }`}
          />
        )}

        {isRendering && previewUrl && (
          <div className="absolute bottom-4 rounded-lg bg-[#0b0d10]/88 px-3 py-1.5 text-xs text-slate-200 ring-1 ring-white/15">
            Memperbarui stamp...
          </div>
        )}
      </div>

      {feedbackMsg && (
        <div className="border-t border-white/10 bg-[#11161d] px-4 py-2 text-center text-xs text-emerald-300">
          {feedbackMsg}
        </div>
      )}

      <footer className="safe-pb border-t border-white/10 bg-[#14181f] px-4 py-3">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] flex-1 rounded-lg border border-white/12 px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-white/10 sm:flex-none"
          >
            {session.sourceKind === 'camera' ? 'Ambil Lagi' : 'Tutup'}
          </button>

          <div className="flex flex-1 items-center justify-end gap-2 sm:flex-none">
            <button
              type="button"
              onClick={handleManualSaveClick}
              disabled={!renderedBlob || isRendering}
              title="Tersimpan di riwayat lokal"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#1b222c] px-3.5 text-sm font-medium text-slate-200 transition-colors hover:bg-[#252e3c] disabled:opacity-50"
            >
              <Check className="h-4 w-4 text-emerald-400" />
              <span className="hidden sm:inline">
                {savedToHistory ? 'Tersimpan' : 'Simpan'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              disabled={!renderedBlob || isRendering}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#1e2631] px-4 text-sm font-medium text-white transition-colors hover:bg-[#283241] disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" />
              Bagikan
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={!renderedBlob || isRendering}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              Unduh JPG
            </button>
          </div>
        </div>
      </footer>

      {canEditStamp && (
        <EditStampDrawer
          open={isEditing}
          config={stampConfig}
          allowResetLiveGps={false}
          onClose={() => setIsEditing(false)}
          onApply={(next) => {
            setStampConfig((prev) =>
              prev
                ? {
                    ...prev,
                    location: next.location,
                    isManualLocation: next.isManualLocation,
                    timestamp: next.timestamp,
                    timezoneOffsetMinutes: next.timezoneOffsetMinutes,
                    isManualTime: next.isManualTime,
                    badgeText: next.badgeText,
                    noteText: next.noteText,
                    language: next.language,
                  }
                : prev
            );
          }}
        />
      )}
    </div>
  );
}
