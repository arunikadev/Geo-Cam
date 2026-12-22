const STORAGE_KEY = 'geo-cam-device-v1';

export interface DeviceProfile {
  /** Stable 4-char uppercase hex/alphanumeric tag unique to this browser/device */
  deviceId: string;
  /** Auto-detected hardware/OS label, e.g. "Android-SM-A546E" or "iPhone" */
  detectedLabel: string;
  /** Optional user-chosen folder name (overrides default when non-empty) */
  customName: string;
  /** Whether new photos should auto-sync to Google Drive */
  autoSyncEnabled: boolean;
}

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
    getHighEntropyValues?: (hints: string[]) => Promise<{
      model?: string;
      platform?: string;
    }>;
  };
}

/**
 * Cleans any string into a safe Google Drive folder name.
 */
export function sanitizeFolderName(input: string): string {
  const cleaned = input
    .trim()
    .replace(/[\\/:*?"<>|#%]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return cleaned || 'Device-Unknown';
}

export function detectDeviceBaseLabel(userAgent: string, modelHint?: string): string {
  const cleanModel = modelHint?.trim();
  if (/iPhone/i.test(userAgent)) return 'iPhone';
  if (/iPad/i.test(userAgent)) return 'iPad';

  if (/Android/i.test(userAgent)) {
    if (cleanModel && cleanModel.length >= 2) {
      return sanitizeFolderName(`Android-${cleanModel}`);
    }
    // Extract model token if exposed in classic Android UA string
    const match = /Android\s+[\d.]+;\s*([^;)]+?)(?:\s+Build\/|[;)])/i.exec(userAgent);
    const extracted = match?.[1]?.trim();
    if (extracted && extracted.toUpperCase() !== 'K' && extracted.length >= 2) {
      return sanitizeFolderName(`Android-${extracted}`);
    }
    return 'Android';
  }

  if (/Windows/i.test(userAgent)) return 'Windows-PC';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return 'Mac';
  if (/Linux/i.test(userAgent)) return 'Linux';
  return 'Device';
}

function generateShortDeviceId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let id = '';
  for (let i = 0; i < bytes.length; i++) {
    id += chars[bytes[i] % chars.length];
  }
  return id;
}

function saveProfile(profile: DeviceProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore private-browsing storage quota errors
  }
}

export function getOrInitDeviceProfile(): DeviceProfile {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DeviceProfile>;
      if (parsed && typeof parsed.deviceId === 'string' && parsed.deviceId.length >= 4) {
        return {
          deviceId: parsed.deviceId,
          detectedLabel:
            typeof parsed.detectedLabel === 'string' && parsed.detectedLabel.trim()
              ? parsed.detectedLabel
              : detectDeviceBaseLabel(ua),
          customName: typeof parsed.customName === 'string' ? parsed.customName : '',
          autoSyncEnabled:
            typeof parsed.autoSyncEnabled === 'boolean' ? parsed.autoSyncEnabled : true,
        };
      }
    }
  } catch {
    // Recreate fresh profile below
  }

  const fresh: DeviceProfile = {
    deviceId: generateShortDeviceId(),
    detectedLabel: detectDeviceBaseLabel(ua),
    customName: '',
    autoSyncEnabled: true,
  };
  saveProfile(fresh);
  return fresh;
}

/**
 * Enriches the stored detectedLabel using Chromium UA Client Hints (e.g. Android model number)
 * when supported by the browser.
 */
export async function enrichDeviceProfileModel(
  current: DeviceProfile
): Promise<DeviceProfile> {
  if (typeof navigator === 'undefined') return current;
  const nav = navigator as NavigatorWithUAData;
  if (!nav.userAgentData?.getHighEntropyValues) return current;

  try {
    const hints = await nav.userAgentData.getHighEntropyValues(['model', 'platform']);
    const model = hints.model?.trim();
    if (!model) return current;

    const refinedLabel = detectDeviceBaseLabel(navigator.userAgent, model);
    if (refinedLabel && refinedLabel !== current.detectedLabel) {
      const updated: DeviceProfile = { ...current, detectedLabel: refinedLabel };
      saveProfile(updated);
      return updated;
    }
  } catch {
    // Client hints unavailable
  }
  return current;
}

export function getDefaultDeviceFolderName(profile: DeviceProfile): string {
  return sanitizeFolderName(`${profile.detectedLabel}-${profile.deviceId}`);
}

export function resolveDeviceFolderName(profile: DeviceProfile): string {
  const custom = profile.customName.trim();
  if (custom) {
    return sanitizeFolderName(custom);
  }
  return getDefaultDeviceFolderName(profile);
}

export function updateDeviceCustomName(
  current: DeviceProfile,
  customName: string
): DeviceProfile {
  const next: DeviceProfile = {
    ...current,
    customName: customName.trim() ? sanitizeFolderName(customName) : '',
  };
  saveProfile(next);
  return next;
}

export function setDeviceAutoSync(
  current: DeviceProfile,
  autoSyncEnabled: boolean
): DeviceProfile {
  const next: DeviceProfile = {
    ...current,
    autoSyncEnabled,
  };
  saveProfile(next);
  return next;
}
