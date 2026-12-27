/**
 * Where she is, for an SOS.
 *
 * No website and no app may switch a phone's location on by itself: Android and
 * iOS keep that for the person holding it. What the app can do is ask for it
 * every time, put Android's own "turn on location" box in front of her when the
 * phone's switch is off, never let the alert wait for the answer, and keep
 * trying after the alert has gone.
 */
import { registerPlugin } from '@capacitor/core';
import { isNative } from '@/lib/native';

export interface Fix { lat: number; lng: number; accuracy?: number }
export type LocationNote = 'denied' | 'timeout' | 'unavailable';
export type Located = Partial<Fix> & { locationNote?: LocationNote };

interface LocationSwitchPlugin {
  /** Android's one-tap box, when the phone's location is off */
  turnOn(): Promise<{ on: boolean }>;
  /** the app's own page in Android's settings, for a permission refused for good */
  openSettings(): Promise<void>;
}
const plugin = registerPlugin<LocationSwitchPlugin>('LocationSwitch');

const supported = () => typeof navigator !== 'undefined' && Boolean(navigator.geolocation);
const asFix = (p: GeolocationPosition): Fix => ({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
const asNote = (err: GeolocationPositionError): LocationNote => (
  err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.TIMEOUT ? 'timeout' : 'unavailable'
);

/** Asks for the phone's location switch. An app installed before this has no such box. */
async function switchOn(): Promise<void> {
  if (!isNative) return;
  try { await plugin.turnOn(); } catch { /* the fix below says how it is */ }
}

/** Longer than this and the alert goes without it; `followLocation` sends it later. */
const WAIT_MS = 9000;

/** One fix, at most nine seconds. Never rejects: an alert without a location still goes. */
export function locate(): Promise<Located> {
  if (!supported()) return Promise.resolve({ locationNote: 'unavailable' });
  const fix = switchOn().then(() => new Promise<Located>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(asFix(p)),
      (err) => resolve({ locationNote: asNote(err) }),
      { enableHighAccuracy: true, timeout: WAIT_MS, maximumAge: 15000 },
    );
  }));
  const late = new Promise<Located>((resolve) => { window.setTimeout(() => resolve({ locationNote: 'timeout' }), WAIT_MS); });
  return Promise.race([fix, late]);
}

/** Her tap on "Turn on location". After a refusal for good, only the settings can undo it. */
export async function askForLocation(): Promise<Located> {
  const where = await locate();
  if (isNative && where.locationNote === 'denied') {
    try { await plugin.openSettings(); } catch { /* older app */ }
  }
  return where;
}

const RETRY_MS = 5000;
const metres = (a: Fix, b: Fix) => {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * 6371000;
};

/**
 * While an alert is open: every place worth sending, starting with the first.
 * A refusal or a lost signal is tried again every few seconds, so allowing it
 * late is enough. `send` answers false when the alert is closed.
 */
export function followLocation(send: (fix: Fix) => Promise<boolean>): () => void {
  if (!supported()) return () => {};
  let stopped = false;
  let sending = false;
  let watch: number | null = null;
  let retry: number | null = null;
  let last: Fix | null = null;
  let lastAt = 0;

  const clear = () => {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    if (retry !== null) window.clearTimeout(retry);
    watch = null;
    retry = null;
  };
  const again = () => { clear(); if (!stopped) retry = window.setTimeout(start, RETRY_MS); };
  const stop = () => { stopped = true; clear(); };

  const worth = (fix: Fix) => {
    if (!last) return true;
    if (Date.now() - lastAt < 5000) return false;
    return metres(last, fix) > 20 || (fix.accuracy ?? Infinity) < (last.accuracy ?? Infinity) / 2;
  };

  function start() {
    retry = null;
    watch = navigator.geolocation.watchPosition(async (p) => {
      const fix = asFix(p);
      if (stopped || sending || !worth(fix)) return;
      sending = true;
      try {
        if (!(await send(fix))) { stop(); return; }
        last = fix;
        lastAt = Date.now();
      } catch {
        again();   // no connection: a phone lying still would not report again by itself
      } finally { sending = false; }
    }, again, { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 });
  }
  start();
  return stop;
}
