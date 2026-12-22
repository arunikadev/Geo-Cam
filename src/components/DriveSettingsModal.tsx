import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Folder,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  getDefaultDeviceFolderName,
  resolveDeviceFolderName,
  sanitizeFolderName,
  type DeviceProfile,
} from '../utils/deviceIdentity';

interface DriveSettingsModalProps {
  open: boolean;
  profile: DeviceProfile;
  driveConfigured: boolean;
  isOnline: boolean;
  syncedCount: number;
  pendingCount: number;
  isSyncingNow: boolean;
  onClose: () => void;
  onSaveCustomName: (customName: string) => void;
  onToggleAutoSync: (enabled: boolean) => void;
  onSyncNow: () => void;
  onRefreshStatus: () => void;
}

export function DriveSettingsModal({
  open,
  profile,
  driveConfigured,
  isOnline,
  syncedCount,
  pendingCount,
  isSyncingNow,
  onClose,
  onSaveCustomName,
  onToggleAutoSync,
  onSyncNow,
  onRefreshStatus,
}: DriveSettingsModalProps) {
  const [nameDraft, setNameDraft] = useState(profile.customName);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNameDraft(profile.customName);
    setSavedFeedback(null);
  }, [open, profile.customName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const defaultFolder = getDefaultDeviceFolderName(profile);
  const activeFolder = resolveDeviceFolderName(profile);
  const previewFolder = nameDraft.trim()
    ? sanitizeFolderName(nameDraft)
    : defaultFolder;

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCustomName(nameDraft);
    setSavedFeedback(`Nama folder perangkat disimpan: ${previewFolder}`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Google Drive dan Nama Perangkat"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-white/12 bg-[#14181f] text-slate-100 sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Backup Google Drive
            </h2>
            <p className="text-xs text-slate-400">
              Folder otomatis dipisah per perangkat di Google Drive
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan Google Drive"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Server Connection Status */}
          <div
            className={`rounded-xl border p-3.5 ${
              driveConfigured
                ? 'border-emerald-500/30 bg-emerald-950/25'
                : 'border-amber-500/30 bg-amber-950/25'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                {driveConfigured ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                ) : (
                  <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                )}
                <div>
                  <p className="text-sm font-semibold text-white">
                    {driveConfigured
                      ? 'Terhubung ke Google Drive'
                      : 'Endpoint Google Drive Belum Diatur'}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                    {driveConfigured
                      ? `Foto baru tersimpan lokal dan otomatis diunggah ke folder "${activeFolder}".`
                      : 'Foto tetap tersimpan di Galeri Riwayat lokal. Untuk mengaktifkan auto-backup Drive, pasang GDRIVE_WEBHOOK_URL pada Vercel Environment Variables.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onRefreshStatus}
                aria-label="Cek ulang koneksi server Drive"
                title="Cek ulang status server"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Device Folder Name Form */}
          <form
            onSubmit={handleSaveName}
            className="space-y-3 rounded-xl border border-white/10 bg-[#0b0d10] p-3.5"
          >
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Folder className="h-4 w-4 text-emerald-400" />
              <span>Nama Folder Perangkat Ini</span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={48}
                value={nameDraft}
                onChange={(e) => {
                  setNameDraft(e.target.value);
                  setSavedFeedback(null);
                }}
                placeholder={defaultFolder}
                className="min-h-[44px] flex-1 rounded-lg border border-white/12 bg-[#14181f] px-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[44px] shrink-0 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                Simpan
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                Folder tujuan: <strong className="text-slate-200">{previewFolder}</strong>
              </span>
              {profile.customName && (
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft('');
                    onSaveCustomName('');
                    setSavedFeedback(`Dikembalikan ke default: ${defaultFolder}`);
                  }}
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Pakai Default
                </button>
              )}
            </div>

            {savedFeedback && (
              <p className="text-xs text-emerald-300">{savedFeedback}</p>
            )}
          </form>

          {/* Auto-Sync Switch */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0d10] p-3.5">
            <div>
              <p className="text-sm font-medium text-white">
                Auto-Backup ke Google Drive
              </p>
              <p className="text-xs text-slate-400">
                {profile.autoSyncEnabled
                  ? 'Aktif: setiap foto otomatis diunggah saat perangkat online'
                  : 'Nonaktif: foto hanya disimpan di Galeri Riwayat lokal'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={profile.autoSyncEnabled}
              onClick={() => onToggleAutoSync(!profile.autoSyncEnabled)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                profile.autoSyncEnabled ? 'bg-emerald-500' : 'bg-slate-600'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                  profile.autoSyncEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Queue Summary */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0d10] p-3.5">
            <div className="flex items-center gap-2.5">
              <Cloud className="h-5 w-5 shrink-0 text-slate-300" />
              <div className="text-xs">
                <p className="font-medium text-white">Status Sinkronisasi Lokal</p>
                <p className="mt-0.5 text-slate-400">
                  {syncedCount} tersinkron, {pendingCount} menunggu antrean
                </p>
              </div>
            </div>

            {pendingCount > 0 && driveConfigured && (
              <button
                type="button"
                disabled={!isOnline || isSyncingNow}
                onClick={onSyncNow}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[#1e2631] px-3 text-xs font-medium text-white transition-colors hover:bg-[#283241] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncingNow ? 'animate-spin' : ''}`} />
                {isSyncingNow ? 'Mengunggah...' : 'Sinkronkan'}
              </button>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="safe-pb border-t border-white/10 bg-[#0f1319] px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-lg border border-white/12 text-sm font-medium text-slate-100 transition-colors hover:bg-white/10"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
