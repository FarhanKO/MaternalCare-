import { api, type CallCapability } from '@/lib/api';
import { isNative } from '@/lib/native';

/**
 * Turning this person's own words into text during a call.
 *
 * Only their own microphone, never the other person's voice: each side's
 * browser does its own, so who said what is known.
 *
 *   'server'   a few seconds of sound at a time go to our server, which has a
 *              speech-to-text service turn them into words and drops the sound
 *   'browser'  Chrome and Edge on a computer do it themselves (their maker's
 *              service hears it); used when the server has no service
 *   null       neither is possible here
 */
export type SpeechLang = 'bn' | 'en';
export type SpeechRoute = 'server' | 'browser';

interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean;
  start: (track?: MediaStreamTrack) => void; stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
const recognitionClass = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export function speechRoute(cap: Pick<CallCapability, 'speech'> | null): SpeechRoute | null {
  if (cap?.speech && typeof MediaRecorder !== 'undefined') return 'server';
  // on a phone the recogniser takes the microphone away from the call
  const phone = isNative || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  return !phone && recognitionClass() ? 'browser' : null;
}

/* ------------------------------------------- the last words, after hanging up */

const settling = new Map<string, Promise<unknown>>();

/** Resolves when everything said on this device's side of the call is saved (or gave up waiting). */
export async function speechSettled(callId: string, maxMs = 20_000) {
  const p = settling.get(callId);
  if (!p) return false;
  await Promise.race([p, new Promise((r) => { window.setTimeout(r, maxMs); })]);
  settling.delete(callId);
  return true;
}

export interface Listener { stop: () => void }

interface Options {
  callId: string;
  track: MediaStreamTrack;
  lang: SpeechLang;
  onHeard: () => void;
  onTrouble: (fatal: boolean) => void;
}

/** Keep what is in flight, so the summary can wait for it. */
function hold(callId: string, job: Promise<unknown>) {
  const before = settling.get(callId);
  settling.set(callId, Promise.allSettled([before, job]));
}

export function listen(route: SpeechRoute, options: Options): Listener {
  return route === 'server' ? listenWithServer(options) : listenWithBrowser(options);
}

/* ---------------------------------------------------------- the browser's own */

function listenWithBrowser({ callId, track, lang, onHeard, onTrouble }: Options): Listener {
  const Recogniser = recognitionClass();
  if (!Recogniser) { onTrouble(true); return { stop: () => {} }; }
  let on = true;
  let startedAt = 0;
  let quickEnds = 0;
  let retry = 0;
  // newer Chrome listens to the call's own microphone track; older ones take the default microphone
  let useTrack = true;
  let ended: () => void = () => {};
  const rec = new Recogniser();
  rec.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
  rec.continuous = true;
  rec.interimResults = false;

  const begin = () => {
    startedAt = Date.now();
    try {
      if (useTrack) rec.start(track); else rec.start();
    } catch {
      useTrack = false;
      try { rec.start(); } catch { /* already running */ }
    }
  };
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i += 1) {
      const said = e.results[i].isFinal ? e.results[i][0]?.transcript.trim() : '';
      if (said) {
        quickEnds = 0;
        onHeard();
        hold(callId, api.sendCallSpeech(callId, { text: said }).catch(() => onTrouble(false)));
      }
    }
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') {
      on = false;
      onTrouble(true);
    }
  };
  // it stops by itself after a silence, or every minute or so: start it again
  rec.onend = () => {
    if (!on) { ended(); return; }
    quickEnds = Date.now() - startedAt < 1000 ? quickEnds + 1 : 0;
    if (quickEnds > 2) useTrack = false;
    if (quickEnds > 6) { on = false; onTrouble(true); ended(); return; }
    retry = window.setTimeout(begin, 250 * (quickEnds + 1));
  };
  begin();

  return {
    stop: () => {
      if (!on) return;
      on = false;
      window.clearTimeout(retry);
      hold(callId, new Promise<void>((resolve) => { ended = resolve; window.setTimeout(resolve, 4000); }));
      try { rec.stop(); } catch { ended(); }
    },
  };
}

/* ------------------------------------------------------- our server's service */

const TICK_MS = 100;
const MIN_PIECE_MS = 9_000;
const MAX_PIECE_MS = 24_000;
/** a pause this long is a good place to cut */
const PAUSE_MS = 600;
/** someone who says little: her words are sent after this long all the same, to keep their place */
const MAX_WAIT_MS = 20_000;
/** a silence longer than this is left out of the recording */
const CROP_AFTER_MS = 1_000;
/** the recorder hears this much late, so it is running again before the next word starts */
const LEAD_MS = 300;
/** less speech than this in a piece is a cough or a door */
const MIN_VOICE_MS = 350;

function recorderType() {
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
    .find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

/**
 * Records in pieces of nine to twenty-four seconds, cut in a pause so no word
 * is split. Silence is left out: the recorder pauses, and nothing has to be cut
 * out of the sound afterwards. Pieces with nobody speaking are never sent.
 */
function listenWithServer({ callId, track, lang, onHeard, onTrouble }: Options): Listener {
  const mimeType = recorderType();
  const audio = new AudioContext();
  const source = audio.createMediaStreamSource(new MediaStream([track]));
  const meter = audio.createAnalyser();
  meter.fftSize = 1024;
  source.connect(meter);
  // the meter hears it at once, the recorder a moment later
  const late = audio.createDelay(1);
  late.delayTime.value = LEAD_MS / 1000;
  const recorded = audio.createMediaStreamDestination();
  source.connect(late).connect(recorded);
  const wave = new Float32Array(meter.fftSize);

  let on = true;
  let floor = 0.004;
  let voice = 0;
  /** since the last word, and since the last sound that might have been one */
  let quiet = 0;
  let still = 0;
  let began = 0;
  /** how much is in this piece */
  let taken = 0;
  let last = performance.now();
  let failures = 0;
  let rec: MediaRecorder | null = null;

  const send = async (blob: Blob, startedAt: number) => {
    const body = { audio: await asDataUrl(blob), lang };
    for (let tries = 0; tries < 3; tries += 1) {
      try {
        const { text } = await api.sendCallSpeech(callId, { ...body, ago: performance.now() - startedAt });
        failures = 0;
        if (text) onHeard();
        return;
      } catch {
        await new Promise((r) => { window.setTimeout(r, 1500 * (tries + 1)); });
      }
    }
    failures += 1;
    onTrouble(failures >= 3);
  };

  const begin = () => {
    voice = 0; quiet = 0; taken = 0; began = performance.now();
    const startedAt = began;
    const parts: Blob[] = [];
    rec = new MediaRecorder(recorded.stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
    let keep = false;
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const done = new Promise<void>((resolve) => {
      rec!.onstop = () => {
        if (!keep || !parts.length) { resolve(); return; }
        void send(new Blob(parts, { type: parts[0].type || mimeType || 'audio/webm' }), startedAt).finally(resolve);
      };
    });
    cut = () => {
      keep = voice >= MIN_VOICE_MS;
      if (keep) hold(callId, done);
      if (rec?.state !== 'inactive') rec?.stop();
      return keep ? done : undefined;
    };
    rec.start();
    if (still > CROP_AFTER_MS) rec.pause();
  };
  let cut: () => Promise<void> | undefined = () => undefined;

  const tick = () => {
    const now = performance.now();
    const dt = Math.min(now - last, 1500);
    last = now;
    meter.getFloatTimeDomainData(wave);
    let sum = 0;
    for (let i = 0; i < wave.length; i += 1) sum += wave[i] * wave[i];
    const level = Math.sqrt(sum / wave.length);
    // the room's own noise, followed slowly upwards and quickly downwards
    floor = level < floor ? floor * 0.8 + level * 0.2 : Math.min(floor * 1.002, 0.02);
    if (level > Math.max(0.01, floor * 3)) { voice += dt; quiet = 0; } else quiet += dt;
    // a soft voice counts here, and a page in the background ticks too slowly to catch a first word
    if (level > Math.max(0.004, floor * 1.8) || document.hidden || dt > LEAD_MS - TICK_MS) still = 0; else still += dt;
    if (rec?.state === 'recording') taken += dt;
    if (still > CROP_AFTER_MS) { if (rec?.state === 'recording') rec.pause(); } else if (rec?.state === 'paused') rec.resume();
    const pause = quiet > PAUSE_MS;
    if ((pause && (taken > MIN_PIECE_MS || now - began > MAX_WAIT_MS)) || taken > MAX_PIECE_MS) { cut(); begin(); }
  };

  void audio.resume().catch(() => {});
  try { begin(); } catch { onTrouble(true); }
  const timer = window.setInterval(tick, TICK_MS);

  return {
    stop: () => {
      if (!on) return;
      on = false;
      window.clearInterval(timer);
      // the last words are still on their way to the recorder
      hold(callId, new Promise<void>((resolve) => {
        window.setTimeout(() => {
          let sent: Promise<void> | undefined;
          try { sent = cut(); } catch { /* the microphone went first */ }
          source.disconnect();
          void audio.close().catch(() => {});
          resolve(sent);
        }, LEAD_MS + 50);
      }));
    },
  };
}
