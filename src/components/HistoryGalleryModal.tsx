import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Image as ImageIcon,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { CapturedPhotoRecord } from '../types/stamp';
import {
  clearAllPhotoRecords,
  deletePhotoRecord,
  isUsingMemoryFallback,
} from '../utils/photoStore';

interface HistoryGalleryModalProps {
  open: boolean;
  photos: CapturedPhotoRecord[];
  onClose: () => void;
  onHistoryChanged: () => void;
}

export function HistoryGalleryModal({
  open,
  photos,
  onClose,
  onHistoryChanged,
}: HistoryGalleryModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === selectedId) ?? null,
    [photos, selectedId]
  );

  // Build & cleanly revoke thumbnail URLs
  const thumbnailMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of photos) {
      map.set(item.id, URL.createObjectURL(item.thumbnailBlob || item.blob));
    }
    return map;
  }, [photos]);

  useEffect(() => {
    return () => {
      for (const url of thumbnailMap.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [thumbnailMap]);

  const fullImageUrl = useMemo(() => {
    if (!selectedPhoto) return null;
    return URL.createObjectURL(selectedPhoto.blob);
  }, [selectedPhoto]);

  useEffect(() => {
    return () => {
      if (fullImageUrl) URL.revokeObjectURL(fullImageUrl);
    };
  }, [fullImageUrl]);

  useEffect(() => {
    if (!open) {
      setSelectedId(null);
      setConfirmClearAll(false);
      setStatusMessage(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (selectedId) {
          setSelectedId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, selectedId, onClose]);

  if (!open) return null;

  const handleDownload = (item: CapturedPhotoRecord) => {
    const url = URL.createObjectURL(item.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMessage(`Mengunduh ${item.filename}`);
  };

  const handleShare = async (item: CapturedPhotoRecord) => {
    const file = new File([item.blob], item.filename, { type: 'image/jpeg' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: item.headline || 'Foto GPS Map Camera',
          files: [file],
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setStatusMessage('Gagal membagikan foto. Gunakan tombol Unduh JPG.');
      }
    } else {
      setStatusMessage(
        'Browser ini tidak mendukung bagikan file langsung. Silakan tekan Unduh JPG.'
      );
    }
  };

  const handleDeleteOne = async (id: string) => {
    await deletePhotoRecord(id);
    if (selectedId === id) {
      setSelectedId(null);
    }
    onHistoryChanged();
  };

  const handleClearAll = async () => {
    await clearAllPhotoRecords();
    setConfirmClearAll(false);
    setSelectedId(null);
    onHistoryChanged();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Galeri Riwayat Foto Lokal"
      className="fixed inset-0 z-40 flex flex-col bg-[#0b0d10] text-slate-100"
    >
      {/* Header */}
      <header className="safe-pt flex items-center justify-between border-b border-white/10 bg-[#14181f] px-4 py-3">
        {selectedPhoto ? (
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              aria-label="Kembali ke daftar galeri"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-white">
                {selectedPhoto.headline}
              </h2>
              <p className="truncate text-xs text-slate-400">{selectedPhoto.dateText}</p>
            </div>
          </div>
        ) : (
          <div>
            <h2 className="text-base font-semibold text-white">
              Galeri Riwayat ({photos.length})
            </h2>
            <p className="text-xs text-slate-400">
              {isUsingMemoryFallback()
                ? 'Mode privat aktif: foto hanya tersimpan selama tab terbuka'
                : 'Tersimpan lokal di perangkat Anda, tidak dikirim ke server'}
            </p>
          </div>
        )}

        <div className="flex items-center gap-2">
          {!selectedPhoto && photos.length > 0 && (
            confirmClearAll ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="min-h-[40px] rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-500"
                >
                  Ya, Hapus Semua
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="min-h-[40px] rounded-lg border border-white/15 px-3 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/12 px-3 text-xs font-medium text-red-300 transition-colors hover:bg-red-950/50"
              >
                <Trash2 className="h-4 w-4" />
                <span className="hidden sm:inline">Hapus Semua</span>
              </button>
            )
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup galeri"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Content */}
      {selectedPhoto && fullImageUrl ? (
        <>
          <div className="flex flex-1 items-center justify-center overflow-hidden bg-[#06080a] p-3 sm:p-6">
            <img
              src={fullImageUrl}
              alt={selectedPhoto.headline}
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          </div>

          {statusMessage && (
            <div className="border-t border-white/10 bg-[#11161d] px-4 py-2 text-center text-xs text-emerald-300">
              {statusMessage}
            </div>
          )}

          <footer className="safe-pb border-t border-white/10 bg-[#14181f] px-4 py-3">
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleDeleteOne(selectedPhoto.id)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-950/40 px-3.5 text-sm font-medium text-red-200 hover:bg-red-900/50"
              >
                <Trash2 className="h-4 w-4" />
                Hapus
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleShare(selectedPhoto)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/15 bg-[#1e2631] px-4 text-sm font-medium text-white hover:bg-[#283241]"
                >
                  <Share2 className="h-4 w-4" />
                  Bagikan
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(selectedPhoto)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-500 px-5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <Download className="h-4 w-4" />
                  Unduh JPG
                </button>
              </div>
            </div>
          </footer>
        </>
      ) : (
        <div className="flex-1 overflow-y-auto p-4">
          {photos.length === 0 ? (
            <div className="mx-auto flex max-w-md flex-col items-center justify-center py-20 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/12 bg-[#14181f] text-slate-400">
                <ImageIcon className="h-7 w-7" />
              </div>
              <h3 className="text-base font-semibold text-white">
                Belum ada foto tersimpan
              </h3>
              <p className="mt-1.5 text-sm text-slate-400">
                Ambil foto dari kamera atau unggah gambar dari galeri. Hasil foto dengan stamp GPS akan tersimpan otomatis di sini.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 min-h-[44px] rounded-lg bg-emerald-500 px-5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Kembali ke Kamera
              </button>
            </div>
          ) : (
            <div className="mx-auto grid max-w-5xl grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {photos.map((item) => {
                const thumbUrl = thumbnailMap.get(item.id);
                return (
                  <article
                    key={item.id}
                    className="group overflow-hidden rounded-xl border border-white/10 bg-[#14181f]"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="block aspect-[4/3] w-full overflow-hidden bg-black text-left"
                    >
                      {thumbUrl && (
                        <img
                          src={thumbUrl}
                          alt={item.headline}
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                        />
                      )}
                    </button>
                    <div className="p-2.5">
                      <p className="truncate text-xs font-medium text-white">
                        {item.headline}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-400">
                        {item.dateText}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDownload(item)}
                          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-md bg-[#1e2631] px-2 text-xs font-medium text-slate-100 hover:bg-[#283241]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Unduh
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteOne(item.id)}
                          aria-label={`Hapus foto ${item.headline}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/10 text-slate-400 hover:border-red-500/40 hover:bg-red-950/50 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
