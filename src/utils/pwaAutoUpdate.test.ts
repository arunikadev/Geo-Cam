import { describe, expect, it } from 'vitest';
import { shouldForceReloadForVersion } from './pwaAutoUpdate';

describe('shouldForceReloadForVersion', () => {
  it('returns false when current and remote build IDs match', () => {
    expect(shouldForceReloadForVersion('build-1', 'build-1', null)).toBe(false);
  });

  it('returns true when remote build ID is newer and not yet reloaded', () => {
    expect(shouldForceReloadForVersion('build-1', 'build-2', null)).toBe(true);
  });

  it('returns false when this session already reloaded for the same remote build ID', () => {
    expect(shouldForceReloadForVersion('build-1', 'build-2', 'build-2')).toBe(false);
  });

  it('returns true if remote build ID changes again after an earlier reload', () => {
    expect(shouldForceReloadForVersion('build-1', 'build-3', 'build-2')).toBe(true);
  });

  it('returns false for empty, null, or undefined build IDs', () => {
    expect(shouldForceReloadForVersion('build-1', '', null)).toBe(false);
    expect(shouldForceReloadForVersion('build-1', '   ', null)).toBe(false);
    expect(shouldForceReloadForVersion('build-1', null, null)).toBe(false);
    expect(shouldForceReloadForVersion('build-1', undefined, null)).toBe(false);
    expect(shouldForceReloadForVersion('', 'build-2', null)).toBe(false);
  });
});
