import { describe, expect, it } from 'vitest';
import { isApplePlatform, searchShortcut } from './platform';

describe('isApplePlatform', () => {
  it('knows a Mac, an iPhone and an iPad', () => {
    expect(isApplePlatform({ userAgentData: { platform: 'macOS' } })).toBe(true);
    expect(isApplePlatform({ platform: 'MacIntel' })).toBe(true);
    expect(isApplePlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toBe(true);
  });
  it('says no to Windows, Linux and Android', () => {
    expect(isApplePlatform({ userAgentData: { platform: 'Windows' } })).toBe(false);
    expect(isApplePlatform({ platform: 'Linux x86_64' })).toBe(false);
    expect(isApplePlatform({ userAgentData: { platform: 'Android' } })).toBe(false);
  });
  it('keeps the Apple word while it cannot tell', () => {
    expect(isApplePlatform(undefined)).toBe(true);
    expect(isApplePlatform({})).toBe(true);
  });
});

describe('searchShortcut', () => {
  it('writes ⌘K on a Mac and Ctrl K elsewhere', () => {
    expect(searchShortcut(true)).toEqual({ label: '⌘K', aria: 'Meta+K' });
    expect(searchShortcut(false)).toEqual({ label: 'Ctrl K', aria: 'Control+K' });
  });
});
