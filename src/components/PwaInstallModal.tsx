import { useEffect } from 'react';
import { PlusSquare, Share, X } from 'lucide-react';

interface PwaInstallModalProps {
  open: boolean;
  onClose: () => void;
}

export function PwaInstallModal({ open, onClose }: PwaInstallModalProps) {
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cara Install Aplikasi GPS Map Camera"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#14181f] p-5 text-slate-100">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Install GPS Map Camera
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Pasang ke layar utama iPhone atau iPad agar tampil layar penuh seperti aplikasi kamera.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan install"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ol className="mt-4 space-y-3 text-sm text-slate-200">
          <li className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0b0d10] p-3">
            <Share className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            <span>
              1. Ketuk tombol <strong>Bagikan (Share)</strong> di bagian bawah browser Safari.
            </span>
          </li>
          <li className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0b0d10] p-3">
            <PlusSquare className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            <span>
              2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong> (Add to Home Screen), kemudian ketuk <strong>Tambah</strong>.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 min-h-[44px] w-full rounded-lg bg-emerald-500 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
        >
          Mengerti
        </button>
      </div>
    </div>
  );
}
