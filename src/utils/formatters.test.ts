import { describe, expect, it } from 'vitest';
import {
  buildPhotoFilename,
  formatCoordinates,
  formatGmtOffset,
  formatStampDate,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from './formatters';

describe('formatters', () => {
  // 2026-12-16 14:26:00 GMT+08:00 = 2026-12-16T06:26:00.000Z
  const referenceDate = new Date('2026-12-16T06:26:00.000Z');

  it('formats English stamp date identically to the reference photo', () => {
    expect(formatStampDate(referenceDate, 480, 'en')).toBe(
      'Wednesday, 16/12/2026 02:26 PM GMT +08:00'
    );
  });

  it('formats Indonesian stamp date with 24-hour clock', () => {
    expect(formatStampDate(referenceDate, 480, 'id')).toBe(
      'Rabu, 16/12/2026 14:26 GMT +08:00'
    );
  });

  it('handles midnight and noon properly in 12-hour EN mode', () => {
    const midnightWita = new Date('2026-12-15T16:05:00.000Z');
    const noonWita = new Date('2026-12-16T04:00:00.000Z');
    expect(formatStampDate(midnightWita, 480, 'en')).toBe(
      'Wednesday, 16/12/2026 12:05 AM GMT +08:00'
    );
    expect(formatStampDate(noonWita, 480, 'en')).toBe(
      'Wednesday, 16/12/2026 12:00 PM GMT +08:00'
    );
  });

  it('formats negative and half-hour timezone offsets', () => {
    expect(formatGmtOffset(-300)).toBe('GMT -05:00');
    expect(formatGmtOffset(330)).toBe('GMT +05:30');
  });

  it('formats coordinates to 6 decimals', () => {
    expect(formatCoordinates(-5.132672, 119.486726)).toBe(
      'Lat -5.132672° Long 119.486726°'
    );
  });

  it('round-trips datetime-local values with timezone offset', () => {
    const val = toDateTimeLocalValue(referenceDate, 480);
    expect(val).toBe('2026-12-16T14:26');
    const parsed = fromDateTimeLocalValue(val, 480);
    expect(parsed?.toISOString()).toBe('2026-12-16T06:26:00.000Z');
  });

  it('builds clean JPG filename', () => {
    expect(buildPhotoFilename(referenceDate, 480)).toBe('GPSMapCam_20261216_142600.jpg');
  });
});
