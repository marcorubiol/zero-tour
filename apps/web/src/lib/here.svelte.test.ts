import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: true }));

import { Here, type TimedFix } from './here.svelte';

/** A Permissions API stand-in whose state the test changes. */
function fakePerms(state: string) {
  const status = { state, onchange: null as (() => void) | null };
  return {
    perms: { query: vi.fn(async () => status) },
    change(next: string) {
      status.state = next;
      status.onchange?.();
    },
  };
}

/** In-memory Storage stand-in supporting key enumeration & removal. */
function fakeStorage() {
  const kept = new Map<string, string>();
  return {
    kept,
    storage: {
      get length() {
        return kept.size;
      },
      key: (i: number) => [...kept.keys()][i] ?? null,
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
      clear: () => kept.clear(),
    },
  };
}

function makePos(lat: number, lng: number, opts?: { accuracy?: number; speed?: number | null; timestamp?: number }): GeolocationPosition {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy: opts?.accuracy ?? 15,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: opts?.speed ?? null,
      toJSON: () => ({}),
    },
    timestamp: opts?.timestamp ?? Date.now(),
    toJSON: () => ({}),
  };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('Here follows the browser permission (ADR-314)', () => {
  beforeEach(() => {
    const { storage } = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition: vi.fn() } });
  });

  test('granted: no question, watching as if they said yes', async () => {
    const { perms } = fakePerms('granted');
    const h = new Here(perms);
    await settle();
    expect(h.askable).toBe(false);
    expect(h.on).toBe(true);
    expect(localStorage.getItem('zerotour.location')).toBeNull();
  });

  test('denied: no question and not on', async () => {
    const { perms } = fakePerms('denied');
    const h = new Here(perms);
    await settle();
    expect(h.askable).toBe(false);
    expect(h.on).toBe(false);
    expect(h.denied).toBe(true);
  });

  test('prompt: Zerø Tour asks its question, once the browser has said so', async () => {
    const { perms } = fakePerms('prompt');
    const h = new Here(perms);
    expect(h.askable).toBe(false);
    await settle();
    expect(h.askable).toBe(true);
    expect(h.on).toBe(false);
  });

  test('a change while open is followed: granted in the settings turns it on', async () => {
    const p = fakePerms('denied');
    const h = new Here(p.perms);
    await settle();
    expect(h.on).toBe(false);
    p.change('granted');
    expect(h.denied).toBe(false);
    expect(h.on).toBe(true);
    p.change('prompt');
    expect(h.askable).toBe(true);
  });

  test('an explicit «No» in Zerø Tour stays, even with the browser granting', async () => {
    localStorage.setItem('zerotour.location', 'no');
    const { perms } = fakePerms('granted');
    const h = new Here(perms);
    await settle();
    expect(h.on).toBe(false);
    expect(h.askable).toBe(false);
  });

  test('without the Permissions API, or when it throws: as before', async () => {
    const none = new Here(null);
    const broken = new Here({ query: async () => Promise.reject(new TypeError('geolocation')) });
    await settle();
    for (const h of [none, broken]) {
      expect(h.perm).toBeNull();
      expect(h.askable).toBe(true);
      expect(h.on).toBe(false);
    }
  });
});

describe('Here persists sawNear boolean (never coordinates) and prunes past days', () => {
  test('survives a fresh Here instance (iOS PWA reload) and prunes older days only', () => {
    const { kept, storage } = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    kept.set('zerotour.location', 'yes');
    kept.set('zerotour.depart.no.trip-old.2026-11-20', '1');
    kept.set('zerotour.depart.near.trip-old.2026-11-28', '1');
    kept.set('zerotour.depart.near.trip-future.2026-11-30', '1');

    const first = new Here(null);
    first.markNear('trip-1', '2026-11-29');

    // Only boolean '1' stored; old near key pruned; unrelated and future keys preserved.
    expect(kept.get('zerotour.depart.near.trip-1.2026-11-29')).toBe('1');
    expect(kept.has('zerotour.depart.near.trip-old.2026-11-28')).toBe(false);
    expect(kept.get('zerotour.depart.near.trip-future.2026-11-30')).toBe('1');
    expect(kept.get('zerotour.depart.no.trip-old.2026-11-20')).toBe('1');
    expect(kept.get('zerotour.location')).toBe('yes');

    // Simulate iOS recycling the PWA tab: brand-new Here instance with empty RAM.
    const reloaded = new Here(null);
    expect(reloaded.sawNear.size).toBe(0);
    expect(reloaded.hasSawNear('trip-1', '2026-11-29')).toBe(true);
    expect(reloaded.hasSawNear('trip-1', '2026-11-30')).toBe(false);
    expect(reloaded.hasSawNear('trip-2', '2026-11-29')).toBe(false);
  });
});

describe('Here.locate high-accuracy & indoor fallback', () => {
  beforeEach(() => {
    const { storage } = fakeStorage();
    storage.setItem('zerotour.location', 'yes');
    vi.stubGlobal('localStorage', storage);
  });

  test('requests enableHighAccuracy: true, captures speed in memory, never writes coordinates to localStorage', async () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback, _err?: PositionErrorCallback | null, _opts?: PositionOptions) =>
      ok(makePos(41.6488, -0.8891, { accuracy: 12, speed: 15.5 })),
    );
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });

    const h = new Here(null);
    const fix = await h.locate(true);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(getCurrentPosition.mock.calls[0]![2]).toMatchObject({ enableHighAccuracy: true });
    expect(fix).toMatchObject({ lat: 41.6488, lng: -0.8891, accuracy: 12, speed: 15.5 });
    expect(h.track).toHaveLength(1);
    // Privacy check: no coordinates anywhere in localStorage.
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      expect(localStorage.getItem(k)).not.toContain('41.6488');
    }
  });

  test('falls back once to coarse accuracy on TIMEOUT, and normalizes negative speed to null', async () => {
    const getCurrentPosition = vi
      .fn()
      .mockImplementationOnce((_ok: PositionCallback, err: PositionErrorCallback) => err({ code: 3 } as GeolocationPositionError))
      .mockImplementationOnce((ok: PositionCallback) => ok(makePos(41.65, -0.89, { accuracy: 120, speed: -1 })));
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });

    const h = new Here(null);
    const fix = await h.locate(true);
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(getCurrentPosition.mock.calls[0]![2]).toMatchObject({ enableHighAccuracy: true });
    expect(getCurrentPosition.mock.calls[1]![2]).toMatchObject({ enableHighAccuracy: false });
    expect(fix?.speed).toBeNull();
  });

  test('does not retry on PERMISSION_DENIED', async () => {
    const getCurrentPosition = vi.fn((_ok: PositionCallback, err: PositionErrorCallback) => err({ code: 1 } as GeolocationPositionError));
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });

    const h = new Here(null);
    const fix = await h.locate(true);
    expect(fix).toBeNull();
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(h.denied).toBe(true);
  });
});

describe('Here.watchWhileVisible foreground lifecycle', () => {
  let visibility: DocumentVisibilityState = 'visible';
  let watchCallbacks: Array<{ id: number; ok: PositionCallback; err?: PositionErrorCallback }> = [];
  let nextWatchId = 0;
  let watchPosition: ReturnType<typeof vi.fn>;
  let clearWatch: ReturnType<typeof vi.fn>;
  let getCurrentPosition: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    visibility = 'visible';
    watchCallbacks = [];
    nextWatchId = 0; // Intentionally start at 0 to verify watchId === 0 works!
    const { storage } = fakeStorage();
    storage.setItem('zerotour.location', 'yes');
    vi.stubGlobal('localStorage', storage);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });

    watchPosition = vi.fn((ok: PositionCallback, err?: PositionErrorCallback) => {
      const id = nextWatchId++;
      watchCallbacks.push({ id, ok, err });
      return id;
    });
    clearWatch = vi.fn();
    getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition, watchPosition, clearWatch } });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('starts watchPosition while visible, pauses on hidden/pagehide, restarts on visible/pageshow, cleans up on stop', () => {
    const h = new Here(null);
    const seen: TimedFix[] = [];
    const stop = h.watchWhileVisible((f) => seen.push(f));

    expect(watchPosition).toHaveBeenCalledTimes(1);
    expect(watchPosition.mock.calls[0]![2]).toMatchObject({ enableHighAccuracy: true });
    expect(h.watching).toBe(true);

    // Emit a fix while visible (including watchId === 0).
    watchCallbacks[0]!.ok(makePos(41.65, -0.89, { accuracy: 15, speed: 12 }));
    expect(seen).toHaveLength(1);
    expect(h.track).toHaveLength(1);

    // Going hidden stops watchPosition immediately (zero background tracking).
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(clearWatch).toHaveBeenCalledWith(0);
    expect(h.watching).toBe(false);

    // Returning visible restarts watchPosition.
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(watchPosition).toHaveBeenCalledTimes(2);
    expect(h.watching).toBe(true);

    // pagehide stops it; BFCache pageshow restarts it.
    window.dispatchEvent(new Event('pagehide'));
    expect(clearWatch).toHaveBeenCalledWith(1);
    expect(h.watching).toBe(false);

    const ps = new Event('pageshow') as Event & { persisted?: boolean };
    ps.persisted = true;
    window.dispatchEvent(ps);
    expect(watchPosition).toHaveBeenCalledTimes(3);
    expect(h.watching).toBe(true);

    // Unmount / cleanup stops watch immediately.
    stop();
    expect(clearWatch).toHaveBeenCalledWith(2);
    expect(h.watching).toBe(false);

    // Further visibility events after cleanup do nothing.
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(watchPosition).toHaveBeenCalledTimes(3);
  });

  test('does not start watchPosition when document starts hidden', () => {
    visibility = 'hidden';
    const h = new Here(null);
    const stop = h.watchWhileVisible(() => {});
    expect(watchPosition).not.toHaveBeenCalled();
    expect(h.watching).toBe(false);
    stop();
  });

  test('stops watching on PERMISSION_DENIED but keeps watching on TIMEOUT', () => {
    const h = new Here(null);
    const stop = h.watchWhileVisible(() => {});
    expect(h.watching).toBe(true);

    watchCallbacks[0]!.err?.({ code: 3 } as GeolocationPositionError);
    expect(h.watching).toBe(true);
    expect(clearWatch).not.toHaveBeenCalled();

    watchCallbacks[0]!.err?.({ code: 1 } as GeolocationPositionError);
    expect(h.watching).toBe(false);
    expect(h.denied).toBe(true);
    expect(clearWatch).toHaveBeenCalledWith(0);
    stop();
  });

  test('falls back to foreground locate() polling when watchPosition is unavailable', async () => {
    vi.useFakeTimers();
    getCurrentPosition = vi.fn((ok: PositionCallback) => ok(makePos(41.65, -0.89, { accuracy: 20, speed: 10 })));
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });

    const h = new Here(null);
    const seen: TimedFix[] = [];
    const stop = h.watchWhileVisible((f) => seen.push(f), { fallbackMs: 30_000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(seen).toHaveLength(2);

    // Hidden stops fallback polling too.
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen).toHaveLength(2);
    stop();
  });
});
