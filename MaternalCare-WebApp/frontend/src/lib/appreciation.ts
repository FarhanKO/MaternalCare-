/**
 * Which appreciation notes apply to her today, in the order she should see
 * them. The popup pages through the list; the widgets show the first.
 *
 *   1. anything urgent: an emergency or critical reading, or an urgent symptom
 *   2. a reading in the warning band, or a hard symptom day
 *   3. a milestone: her pregnancy week, or something her child just did
 *   4. today's weather, if she has shared her location
 *   5. an everyday note, a different one each day
 *
 * Everything here runs in the browser from what the dashboard already
 * holds; nothing about her health leaves the device for this.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  CHILD_MILESTONE, EVERYDAY_NOTES, LOSS_NOTES, SYMPTOM_GENERIC, SYMPTOM_NOTES, URGENT_CARE,
  VITAL_GENERIC, VITAL_NOTES, WEATHER_NOTES, WEEK_MILESTONES,
  type NoteKind, type NoteTemplate, type NoteTone, type WeatherCondition,
} from '@/data/appreciation';
import type { MessageIcon } from '@/data/sweetMessages';
import { isPrivate, isUrgent, type JudgeContext, type Symptom } from '@/data/symptoms';
import type { Milestone as ChildMilestone, VitalAlert } from '@/data/records';
import { api, type Weather } from '@/lib/api';

export interface NoteContext {
  name: string;
  lang: 'en' | 'bn';
  /** her gestational week, only while she is expecting */
  week?: number | null;
  vitalAlerts?: VitalAlert[];
  symptoms?: Symptom[];
  /** stage, week and days since a birth: what makes a symptom urgent */
  person?: JudgeContext;
  /** the red card is showing for some other reason, such as a kick count of 0 */
  urgent?: boolean;
  childMilestones?: ChildMilestone[];
  weather?: Weather | null;
  now?: Date;
}

/** A note with its words filled in, ready to show. */
export interface Note {
  id: string;
  kind: NoteKind;
  tone: NoteTone;
  emoji: string;
  sparkles: string[];
  icon: MessageIcon;
  title: string;
  text: string;
}

const DAY_MS = 86_400_000;
const dayIndex = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60_000) / DAY_MS);

function fill(t: NoteTemplate, lang: 'en' | 'bn', vars: Record<string, string | number>): Note {
  const sub = (s: string) => s.replace(/\{(\w+)\}/g, (whole, k) => (k in vars ? String(vars[k]) : whole));
  return {
    id: t.id, kind: t.kind, tone: t.tone, emoji: t.emoji, sparkles: t.sparkles, icon: t.icon,
    title: sub(t.title[lang]), text: sub(t.text[lang]),
  };
}

/** Bangla digits for Bangla text; the numbers stay as they are in English. */
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const digits = (v: number | string, lang: 'en' | 'bn') =>
  lang === 'bn' ? String(v).replace(/\d/g, (d) => BN_DIGITS[Number(d)]) : String(v);

export function notesFor(ctx: NoteContext): Note[] {
  const now = ctx.now ?? new Date();
  const today = dayIndex(now);
  const first = ctx.name.trim().split(/\s+/)[0] || '';
  const vars: Record<string, string | number> = {
    name: first || (ctx.lang === 'bn' ? 'প্রিয়' : 'friend'),
    week: digits(ctx.week ?? '', ctx.lang),
    temp: ctx.weather ? digits(ctx.weather.tempC, ctx.lang) : '',
  };
  const out: NoteTemplate[] = [];
  const childVars: Record<string, string> = {};

  /* 1–2: readings and symptoms */
  const alerts = ctx.vitalAlerts ?? [];
  const symptoms = ctx.symptoms ?? [];
  const urgentReading = alerts.some((a) => a.level === 'emergency' || a.level === 'critical'
    // a baby's heart rate out of range is never a "keep an eye on it"
    || /fetal/i.test(a.metric));
  const urgentSymptom = symptoms.some((s) => isUrgent(s, ctx.person ?? {}));
  if (ctx.urgent || urgentReading || urgentSymptom) {
    out.push(URGENT_CARE);
  } else {
    const warning = alerts.find((a) => a.level === 'warning');
    if (warning) out.push(VITAL_NOTES.find((v) => v.match.test(warning.metric))?.note ?? VITAL_GENERIC);
    const hard = symptoms
      // a note goes to the home screen too, where anyone can read it
      .filter((s) => !isPrivate(s))
      .filter((s) => s.intensity === 'high' || s.intensity === 'severe' || s.daysPresent >= 3)
      .sort((a, b) => b.daysPresent - a.daysPresent)[0];
    if (hard) out.push(SYMPTOM_NOTES.find((v) => v.match.test(hard.name))?.note ?? SYMPTOM_GENERIC);
  }

  /* 3: milestones */
  if (ctx.week != null && WEEK_MILESTONES[ctx.week]) out.push(WEEK_MILESTONES[ctx.week]);
  const recent = (ctx.childMilestones ?? [])
    .filter((m) => m.achieved && m.achievedOn && now.getTime() - Date.parse(m.achievedOn) < 7 * DAY_MS)
    .sort((a, b) => Date.parse(b.achievedOn!) - Date.parse(a.achievedOn!))[0];
  if (recent) {
    out.push(CHILD_MILESTONE);
    childVars.milestone = recent.title;
  }

  /* 4: weather */
  if (ctx.weather) {
    const pool = WEATHER_NOTES[ctx.weather.condition as WeatherCondition] ?? [];
    if (pool.length) out.push(pool[today % pool.length]);
  }

  /* 5: an everyday note, a different one each day */
  const everyday = ctx.person?.stage === 'loss' ? LOSS_NOTES : EVERYDAY_NOTES;
  out.push(everyday[today % everyday.length]);

  return out.map((t) => fill(t, ctx.lang, t.id === 'child' ? { ...vars, ...childVars } : vars));
}

/* ------------------------------------------------ showing it once a day */

const SEEN_KEY = 'note.seen';

/** A key for today and the note at the top, so a new milestone or a new alert still opens it. */
const seenKey = (notes: Note[], now = new Date()) => `${dayIndex(now)}:${notes[0]?.id ?? ''}`;

export function shouldAutoOpen(notes: Note[]): boolean {
  if (!notes.length || typeof window === 'undefined') return false;
  try { return window.localStorage.getItem(SEEN_KEY) !== seenKey(notes); } catch { return false; }
}

export function markSeen(notes: Note[]): void {
  try { window.localStorage.setItem(SEEN_KEY, seenKey(notes)); } catch { /* private mode */ }
}

/* -------------------------------------------------------------- weather */

const WEATHER_CACHE = 'note.weather';
const WEATHER_TTL = 30 * 60 * 1000;

function positionNow(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { reject(new Error('no geolocation')); return; }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false, maximumAge: 60 * 60 * 1000, timeout: 10_000,
    });
  });
}

async function permission(): Promise<PermissionState | 'unknown'> {
  try {
    const p = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return p.state;
  } catch {
    return 'unknown';
  }
}

/**
 * Today's weather where she is. It only asks the browser for her location
 * when she taps to share it (`enable`); after that, while the permission
 * stands, it refreshes quietly. Coordinates are rounded again on the server.
 */
export function useWeather() {
  const [weather, setWeather] = useState<Weather | null>(() => {
    try {
      const raw = window.sessionStorage.getItem(WEATHER_CACHE);
      if (!raw) return null;
      const saved = JSON.parse(raw) as { at: number; value: Weather };
      return Date.now() - saved.at < WEATHER_TTL ? saved.value : null;
    } catch { return null; }
  });
  const [state, setState] = useState<'idle' | 'asking' | 'ready' | 'denied' | 'unavailable'>(weather ? 'ready' : 'idle');

  const load = useCallback(async () => {
    setState('asking');
    try {
      const pos = await positionNow();
      const value = await api.getWeather(pos.coords.latitude, pos.coords.longitude);
      setWeather(value);
      setState('ready');
      try { window.sessionStorage.setItem(WEATHER_CACHE, JSON.stringify({ at: Date.now(), value })); } catch { /* fine */ }
    } catch (e) {
      const denied = typeof GeolocationPositionError !== 'undefined' && e instanceof GeolocationPositionError
        && e.code === e.PERMISSION_DENIED;
      setState(denied ? 'denied' : 'unavailable');
    }
  }, []);

  // already allowed (for SOS, say): refresh without asking again
  useEffect(() => {
    if (weather) return;
    let cancelled = false;
    void permission().then((p) => { if (!cancelled && p === 'granted') void load(); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { weather, state, enable: load };
}
