import { useCallback, useEffect, useState } from 'react';
import {
  clearCachedSessionExpiry,
  isExpiryValid,
  readCachedSessionExpiry,
  writeCachedSessionExpiry,
} from '../utils/editSessionStorage';

export interface UseEditAuthResult {
  canEdit: boolean;
  expiresAt: number | null;
  isSubmitting: boolean;
  error: string | null;
  login: (password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export function useEditAuth(): UseEditAuthResult {
  const [expiresAt, setExpiresAt] = useState<number | null>(() => {
    const cached = readCachedSessionExpiry();
    return isExpiryValid(cached) ? cached : null;
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEdit = isExpiryValid(expiresAt);

  // Sync authoritative HttpOnly cookie session with server whenever online
  useEffect(() => {
    let cancelled = false;

    async function verifySession() {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      try {
        const res = await fetch('/api/edit-auth', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!res.ok) return;

        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) return;

        const data = (await res.json()) as {
          authenticated?: boolean;
          expiresAt?: number;
        };
        if (cancelled) return;

        if (data.authenticated && isExpiryValid(data.expiresAt)) {
          const validExpiry = data.expiresAt as number;
          writeCachedSessionExpiry(validExpiry);
          setExpiresAt(validExpiry);
        } else {
          clearCachedSessionExpiry();
          setExpiresAt(null);
        }
      } catch {
        // Offline or transient network error: keep valid cached expiry
      }
    }

    void verifySession();

    return () => {
      cancelled = true;
    };
  }, []);

  // Automatically lock if the 7-day expiry passes while the tab stays open
  useEffect(() => {
    if (!expiresAt) return;
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      clearCachedSessionExpiry();
      setExpiresAt(null);
      return;
    }
    const cappedDelay = Math.min(remaining, 2_147_000_000);
    const timer = window.setTimeout(() => {
      if (!isExpiryValid(expiresAt)) {
        clearCachedSessionExpiry();
        setExpiresAt(null);
      }
    }, cappedDelay);
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  const login = useCallback(async (password: string): Promise<boolean> => {
    const trimmed = password.trim();
    if (!trimmed) {
      setError('Masukkan sandi terlebih dahulu.');
      return false;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/edit-auth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: trimmed }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setError('Server verifikasi belum tersedia di lingkungan ini.');
        return false;
      }

      const data = (await res.json()) as {
        ok?: boolean;
        expiresAt?: number;
        error?: string;
      };

      if (!res.ok || !data.ok || !isExpiryValid(data.expiresAt)) {
        setError(data.error || 'Sandi salah.');
        return false;
      }

      const validExpiry = data.expiresAt as number;
      writeCachedSessionExpiry(validExpiry);
      setExpiresAt(validExpiry);
      return true;
    } catch {
      setError('Gagal menghubungi server. Periksa koneksi internet Anda.');
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  const logout = useCallback(async () => {
    clearCachedSessionExpiry();
    setExpiresAt(null);
    setError(null);
    try {
      await fetch('/api/edit-auth', {
        method: 'DELETE',
        credentials: 'same-origin',
      });
    } catch {
      // Local session already cleared
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    canEdit,
    expiresAt,
    isSubmitting,
    error,
    login,
    logout,
    clearError,
  };
}
