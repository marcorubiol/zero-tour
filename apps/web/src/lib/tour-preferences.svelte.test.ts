import { afterEach, describe, expect, it, vi } from 'vitest';
import { session } from './session.svelte';
import { tourPreferences } from './tour-preferences.svelte';
import type { PlanTour } from './tour-strip';

const line: PlanTour = {
  key: 'line:route', projectId: 'show', name: 'Winter', t: 'tour',
  first: '2027-01-15', last: '2027-01-17', parts: [], cities: [], marks: [],
};
const user = (sub: string) => ({ sub, name: null, email: null });
const original = session.user;

describe('tour choices on a shared device', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    tourPreferences.reset();
    session.user = original;
  });

  it('cuts the project fallback too, survives a switch of account and resets locally', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    session.user = user('first');
    tourPreferences.separate(line, '2027-01-16');
    expect(tourPreferences.rules.map(r => r.key)).toEqual(['line:route', 'project:show']);
    session.user = user('second');
    expect(tourPreferences.rules).toEqual([]);
    tourPreferences.confirm(line);
    expect(tourPreferences.rules).toHaveLength(1);
    tourPreferences.reset();
    session.user = user('first');
    expect(tourPreferences.rules).toHaveLength(2);
    expect(tourPreferences.rules[0].after).toBe('2027-01-16');
    tourPreferences.reset();
    expect(tourPreferences.rules).toEqual([]);
    expect(localStorage.getItem('zerotour.tours.first')).toBeNull();
  });

  it('keeps the choice in memory when the browser refuses to save', () => {
    session.user = user('private');
    vi.stubGlobal('localStorage', { setItem() { throw new Error('disabled'); } });
    tourPreferences.confirm(line);
    tourPreferences.confirm(line);
    expect(tourPreferences.rules).toEqual([
      {key: line.key, first: line.first, last: line.last, action: 'confirm'},
    ]);
  });
});
