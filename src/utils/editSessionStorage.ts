const STORAGE_KEY = 'geo-cam-edit-session-v1';

interface CachedEditSession {
  expiresAt: number;
}

export function isExpiryValid(expiresAt: number | null | undefined, now = Date.now()): boolean {
  return typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > now;
}

export function readCachedSessionExpiry(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedEditSession>;
    return typeof parsed.expiresAt === 'number' && Number.isFinite(parsed.expiresAt)
      ? parsed.expiresAt
      : null;
  } catch {
    return null;
  }
}

export function writeCachedSessionExpiry(expiresAt: number): void {
  try {
    const data: CachedEditSession = { expiresAt };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore private-mode storage restrictions
  }
}

export function clearCachedSessionExpiry(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
