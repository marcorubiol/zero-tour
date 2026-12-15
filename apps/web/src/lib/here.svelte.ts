/**
 * WHERE THE PHONE IS, ONLY WHILE ZERØ TOUR IS OPEN AND VISIBLE (ADR-297).
 * One question for everything (the departure and «Comer»), asked once and
 * explained; the answer (`zerotour.location`) and per-trip/day boolean flags
 * (`zerotour.depart.near.<id>.<day>`) are kept on this device, while positions
 * NEVER are: each fix lives strictly in memory for the comparison, foreground
 * movement tracking and «Cerca de aquí», and vanishes when the tab closes.
 * Nothing in the background: no service worker; foreground `watchPosition`
 * stops immediately on `visibilitychange` (`hidden`), `pagehide` or unmount.
 *
 * The browser's own permission is followed too (ADR-314): already granted,
 * Zerø Tour does not ask and counts it as the yes; denied, it does not ask; only
 * «prompt», or a browser that cannot tell, leaves the question.
 */

import { browser } from '$app/environment';
import {
  CONSENT_KEY,
  MAX_DISPLACEMENT_MS,
  NEAR_KEY_PREFIX,
  consentFrom,
  consentWith,
  followPermission,
  mayAsk,
  nearKey,
  type Consent,
  type Fix,
  type Permission,
} from './departure';

/** A fix with a guaranteed epoch ms timestamp, kept strictly in memory. */
export type TimedFix = Fix & { at: number };

/** A fix this recent is reused instead of asking the phone again. */
const FRESH_MS = 60_000;
/** Cap on in-memory rolling track fixes (15 min at 1 Hz). */
const MAX_TRACK_FIXES = 900;

function readConsent(): Consent {
  if (!browser) return 'unknown';
  try {
    return consentFrom(localStorage.getItem(CONSENT_KEY));
  } catch {
    return 'unknown';
  }
}

export class Here {
  /** The answer given in Zerø Tour, kept on this device. */
  consent = $state<Consent>(readConsent());
  /** What the browser says (Permissions API), live; null where it cannot tell. */
  perm = $state<Permission>(null);
  /** The browser has not answered yet: the question waits, so it does not flash for a granted phone. */
  checking = $state(false);
  /** The browser said no (or the person blocked it in its settings). */
  denied = $state(false);
  /** The last fix and when, in memory only. */
  fix = $state<TimedFix | null>(null);
  busy = $state(false);
  /** Trips (`id.day`) this phone was seen at the start of: boolean only, never coordinates. */
  readonly sawNear = new Set<string>();
  /** Recent fixes in memory only (never persisted) for foreground movement detection. */
  readonly track: TimedFix[] = [];

  private watchId: number | null = null;
  private listeners = new Set<(fix: TimedFix) => void>();

  constructor(perms?: Parameters<typeof followPermission>[0]) {
    const source = perms ?? (browser && typeof navigator !== 'undefined' ? navigator.permissions : undefined);
    if (!source) return;
    this.checking = true;
    void followPermission(source, (p) => this.setPerm(p)).finally(() => (this.checking = false));
  }

  setPerm(p: Permission) {
    this.perm = p;
    // The browser's word, when it has one, is the truth about a refusal.
    if (p) this.denied = p === 'denied';
    if (this.denied) {
      this.listeners.clear();
      this.stopNativeWatch();
    }
  }

  /** The answer that counts: Zerø Tour's, or the browser's grant standing in for it. */
  get answered(): Consent {
    return consentWith(this.consent, this.perm);
  }

  get api(): boolean {
    return browser && typeof navigator !== 'undefined' && 'geolocation' in navigator;
  }

  /** Zerø Tour may still ask its one question. */
  get askable(): boolean {
    return !this.checking && mayAsk(this.answered, { api: this.api, denied: this.denied });
  }

  /** The person may be located now: said yes and the browser did not refuse. */
  get on(): boolean {
    return this.answered === 'yes' && this.api && !this.denied;
  }

  /** Whether an active foreground `watchPosition` handle is currently running. */
  get watching(): boolean {
    return this.watchId !== null;
  }

  answer(v: 'yes' | 'no') {
    this.consent = v;
    if (v === 'no') {
      this.listeners.clear();
      this.stopNativeWatch();
    }
    try {
      localStorage.setItem(CONSENT_KEY, v);
    } catch {
      /* private window: the answer lasts this visit */
    }
  }

  /** Remember that this phone was seen near the trip's start today (boolean only; survives iOS PWA reloads). */
  markNear(tripId: string, day: string) {
    const seen = `${tripId}.${day}`;
    this.sawNear.add(seen);
    if (!browser) return;
    try {
      localStorage.setItem(nearKey(tripId, day), '1');
      this.pruneNear(day);
    } catch {
      /* private window: kept in memory for this visit */
    }
  }

  /** Whether this phone was seen near the trip's start today (RAM or persisted boolean). */
  hasSawNear(tripId: string, day: string): boolean {
    const seen = `${tripId}.${day}`;
    if (this.sawNear.has(seen)) return true;
    if (!browser) return false;
    try {
      if (localStorage.getItem(nearKey(tripId, day)) === '1') {
        this.sawNear.add(seen);
        return true;
      }
    } catch {
      /* ignore storage errors */
    }
    return false;
  }

  /** Remove stale `zerotour.depart.near.*` flags from earlier days. */
  private pruneNear(today: string) {
    if (
      typeof localStorage.length !== 'number' ||
      typeof localStorage.key !== 'function' ||
      typeof localStorage.removeItem !== 'function'
    ) {
      return;
    }
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(NEAR_KEY_PREFIX)) continue;
      const keyDay = k.slice(k.lastIndexOf('.') + 1);
      if (/^\d{4}-\d{2}-\d{2}$/.test(keyDay) && keyDay < today) stale.push(k);
    }
    for (const k of stale) localStorage.removeItem(k);
  }

  /** Record a geolocation reading strictly in memory (updates `fix` and rolling `track`). */
  private record(pos: GeolocationPosition): TimedFix {
    const now = Date.now();
    const rawSpeed = pos.coords.speed;
    const speed = typeof rawSpeed === 'number' && Number.isFinite(rawSpeed) && rawSpeed >= 0 ? rawSpeed : null;
    const rawAt = pos.timestamp;
    const at =
      typeof rawAt === 'number' && Number.isFinite(rawAt) && rawAt >= now - MAX_DISPLACEMENT_MS && rawAt <= now + 5_000
        ? rawAt
        : now;
    const fix: TimedFix = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      speed,
      at,
    };
    this.fix = fix;
    this.denied = false;
    const prev = this.track.at(-1);
    if (!prev || prev.at !== fix.at || prev.lat !== fix.lat || prev.lng !== fix.lng) {
      this.track.push(fix);
    }
    const cutoff = fix.at - MAX_DISPLACEMENT_MS;
    while (this.track.length > 0 && (this.track[0]!.at < cutoff || this.track.length > MAX_TRACK_FIXES)) {
      this.track.shift();
    }
    return fix;
  }

  private stopNativeWatch() {
    if (this.watchId === null) return;
    const id = this.watchId;
    this.watchId = null;
    try {
      navigator.geolocation?.clearWatch?.(id);
    } catch {
      /* ignore teardown errors */
    }
  }

  /**
   * Subscribe to a ref-counted high-accuracy `watchPosition`. Returns a cleanup
   * callback that clears the native watch as soon as the last subscriber leaves.
   */
  watch(onFix: (fix: TimedFix) => void): () => void {
    if (!this.on || typeof navigator.geolocation?.watchPosition !== 'function') return () => {};
    this.listeners.add(onFix);
    if (this.watchId === null) {
      try {
        const id = navigator.geolocation.watchPosition(
          (pos) => {
            const fix = this.record(pos);
            for (const fn of [...this.listeners]) fn(fix);
          },
          (err) => {
            if ((err as GeolocationPositionError)?.code === 1) {
              this.denied = true;
              if (this.perm === null) this.answer('no');
              this.listeners.clear();
              this.stopNativeWatch();
            }
          },
          { enableHighAccuracy: true, maximumAge: 5_000, timeout: 15_000 },
        );
        if (this.listeners.size === 0 || this.denied) {
          try {
            navigator.geolocation.clearWatch?.(id);
          } catch {
            /* ignore */
          }
        } else {
          this.watchId = id;
        }
      } catch {
        this.watchId = null;
      }
    }
    return () => {
      this.listeners.delete(onFix);
      if (this.listeners.size === 0) this.stopNativeWatch();
    };
  }

  /**
   * Foreground-only tracking (ADR-297): watches while the tab/PWA is visible,
   * stops immediately on `visibilitychange` (`hidden`), `pagehide` or cleanup,
   * and restarts on `visible` / `pageshow` (including iOS BFCache restores).
   * Falls back to foreground `locate()` polling if `watchPosition` is absent.
   */
  watchWhileVisible(onFix: (fix: TimedFix) => void, opts?: { fallbackMs?: number }): () => void {
    if (!browser || typeof document === 'undefined' || typeof window === 'undefined') return () => {};
    let stopWatch: (() => void) | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const fallbackMs = opts?.fallbackMs ?? 60_000;
    let active = true;

    const stop = () => {
      stopWatch?.();
      stopWatch = null;
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const poll = async (fresh: boolean) => {
      if (!active || document.visibilityState !== 'visible') return;
      const fix = await this.locate(fresh);
      if (active && fix && document.visibilityState === 'visible') onFix(fix);
    };

    const start = () => {
      if (!active || document.visibilityState !== 'visible' || stopWatch || pollTimer !== null) return;
      if (this.fix && Date.now() - this.fix.at < 30_000) {
        onFix(this.fix);
        if (!active) return;
      }
      stopWatch = this.watch(onFix);
      if (!this.watching) {
        stopWatch?.();
        stopWatch = null;
        if (this.on) {
          void poll(false);
          pollTimer = setInterval(() => void poll(true), fallbackMs);
        }
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };
    const onPageShow = (e: Event) => {
      if (document.visibilityState !== 'visible') return;
      if ((e as PageTransitionEvent).persisted) stop();
      start();
    };
    const onPageHide = () => stop();

    start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      active = false;
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pagehide', onPageHide);
    };
  }

  /** One fix, now (a recent one is reused unless `fresh`). High accuracy first, with a coarse fallback if GPS cannot lock indoors. */
  async locate(fresh = false): Promise<TimedFix | null> {
    if (!this.api || this.answered !== 'yes') return null;
    if (!fresh && this.fix && Date.now() - this.fix.at < FRESH_MS) return this.fix;
    this.busy = true;
    const ask = (enableHighAccuracy: boolean, timeout: number) =>
      new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy,
          timeout,
          maximumAge: fresh ? 0 : FRESH_MS,
        }),
      );
    try {
      let pos: GeolocationPosition;
      try {
        pos = await ask(true, 12_000);
      } catch (err) {
        if ((err as GeolocationPositionError)?.code === 1) throw err;
        pos = await ask(false, 8_000);
      }
      return this.record(pos);
    } catch (err) {
      // PERMISSION_DENIED: the browser's own no closes the question. Where
      // the browser can say it (`perm`), it carries the no and lifting it in
      // its settings brings the yes back; without it, the no is kept here.
      if ((err as GeolocationPositionError)?.code === 1) {
        this.denied = true;
        if (this.perm === null) this.answer('no');
      }
      return null;
    } finally {
      this.busy = false;
    }
  }

  /** «Sí»: the explicit yes, then the browser's own question. */
  async allow(): Promise<TimedFix | null> {
    this.answer('yes');
    return this.locate();
  }
}

export const here = new Here();
