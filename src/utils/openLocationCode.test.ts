import { describe, expect, it } from 'vitest';
import { encodePlusCode, toShortPlusCode } from './openLocationCode';

describe('openLocationCode', () => {
  it('encodes official Google OLC Zurich test vector accurately', () => {
    expect(encodePlusCode(47.36559, 8.524997, 10)).toBe('8FVC9G8F+6X');
  });

  it('encodes Tamalanrea reference coordinates cleanly', () => {
    const full = encodePlusCode(-5.132672, 119.486726, 11);
    expect(full).toBe('6P6XVF8P+WMQ');
    expect(toShortPlusCode(full)).toBe('VF8P+WMQ');
  });

  it('produces exact VF8P+WPJ for adjacent reference building point', () => {
    const full = encodePlusCode(-5.132672, 119.48675, 11);
    expect(full).toBe('6P6XVF8P+WPJ');
    expect(toShortPlusCode(full)).toBe('VF8P+WPJ');
  });

  it('handles edge poles and antimeridian longitudes', () => {
    expect(encodePlusCode(90, 180, 10)).toBe('C2X2X2X2+X2');
    expect(encodePlusCode(-90, -180, 10)).toBe('22222222+22');
  });
});
