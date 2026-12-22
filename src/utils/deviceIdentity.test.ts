import { describe, expect, it } from 'vitest';
import {
  detectDeviceBaseLabel,
  getDefaultDeviceFolderName,
  resolveDeviceFolderName,
  sanitizeFolderName,
  type DeviceProfile,
} from './deviceIdentity';

describe('deviceIdentity', () => {
  it('sanitizes unsafe folder name characters cleanly', () => {
    expect(sanitizeFolderName('HP Andi / Lapangan #1')).toBe('HP-Andi-Lapangan-1');
    expect(sanitizeFolderName('   Device   A  ')).toBe('Device-A');
    expect(sanitizeFolderName('///')).toBe('Device-Unknown');
  });

  it('detects device labels from UA strings and model hints', () => {
    expect(
      detectDeviceBaseLabel(
        'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 Chrome/125.0',
        'SM-A546E'
      )
    ).toBe('Android-SM-A546E');

    expect(
      detectDeviceBaseLabel(
        'Mozilla/5.0 (Linux; Android 13; Redmi Note 12 Build/TKQ1) AppleWebKit/537.36'
      )
    ).toBe('Android-Redmi-Note-12');

    expect(
      detectDeviceBaseLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)')
    ).toBe('iPhone');

    expect(
      detectDeviceBaseLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0')
    ).toBe('Windows-PC');
  });

  it('resolves default folder name and prefers custom name when provided', () => {
    const profile: DeviceProfile = {
      deviceId: '8F2C',
      detectedLabel: 'Android-SM-A546E',
      customName: '',
      autoSyncEnabled: true,
    };

    expect(getDefaultDeviceFolderName(profile)).toBe('Android-SM-A546E-8F2C');
    expect(resolveDeviceFolderName(profile)).toBe('Android-SM-A546E-8F2C');
    expect(resolveDeviceFolderName({ ...profile, customName: 'HP Budi' })).toBe('HP-Budi');
  });
});
