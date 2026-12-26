import { describe, expect, it } from 'vitest';
import { isExpiryValid } from './editSessionStorage';

describe('editSessionStorage', () => {
  it('validates future expiry timestamps within the 7-day session window', () => {
    const now = 1_700_000_000_000;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    expect(isExpiryValid(now + sevenDaysMs, now)).toBe(true);
    expect(isExpiryValid(now + 1000, now)).toBe(true);
  });

  it('rejects expired, missing, or invalid expiry timestamps', () => {
    const now = 1_700_000_000_000;
    expect(isExpiryValid(now, now)).toBe(false);
    expect(isExpiryValid(now - 1000, now)).toBe(false);
    expect(isExpiryValid(null, now)).toBe(false);
    expect(isExpiryValid(undefined, now)).toBe(false);
    expect(isExpiryValid(Number.NaN, now)).toBe(false);
  });
});
