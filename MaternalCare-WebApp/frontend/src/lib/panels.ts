/**
 * The notification panels on her phone.
 *
 * Android draws them itself (android/…/Panels.java), so they come with the
 * app closed and without a network. This side decides what there is to show
 * and when, and hands it over as one list whenever something changes: her
 * reminders, and four check-ins that each have a switch.
 *
 *   water      twice a day        how many glasses, one press each
 *   mood       in the evening     five faces, and a kind word back
 *   readings   when one is due    opens the form; clinical/cadence.mjs says which and when
 *   week       as a week begins   only while she is expecting
 *
 * Nothing is shown at night, and one she has already answered today is
 * skipped. This file does not know the server: lib/api.ts calls forgetPanels.
 */
import { registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { PANEL_WORDS, type PanelMood } from '@/i18n/panels';
import type { Lang } from '@/i18n';
import type { Pregnancy } from '@/data/records';
import type { Reminder } from '@/data/reminders';
import { isNative, serverUrl } from '@/lib/native';
import { todayISO } from '@/lib/checkin';
import { dayAfter, reminderText, remindOn, type Cadence, type Due, type LastLogged } from '@clinical';

/** What one glass counts as; the server uses the same (models/dailyLogModel.js). */
const GLASS_LITRES = 0.25;
const MINUTE = 60_000;
const DAY = 86_400_000;

interface PanelItem {
  id: number;
  kind: string;
  label: string;
  title: string;
  /** epoch ms of the first time; `repeat` says how it comes round */
  at: number;
  repeat: 'once' | 'daily' | 'weekly';
  url: string;
  [more: string]: unknown;
}

export interface Logged { date: string; glasses?: number; mood?: string; readings?: boolean }

interface PanelsPlugin {
  sync(o: { user: string; api: string | null; items?: PanelItem[]; words: Record<string, string>; logged?: Logged }): Promise<void>;
  flush(): Promise<void>;
  show(o: { item: Record<string, unknown> }): Promise<void>;
  phone(): Promise<{ token: string | null }>;
  forget(): Promise<void>;
  addListener(event: 'open', on: (e: { url: string }) => void): Promise<{ remove: () => Promise<void> }>;
}
const Panels = registerPlugin<PanelsPlugin>('Panels');

/* ------------------------------------------------------ the four switches */

export type CheckIn = 'water' | 'mood' | 'readings' | 'week';
const SHOW_KEY = 'panels.show';
const ALL: Record<CheckIn, boolean> = { water: true, mood: true, readings: true, week: true };

export async function checkIns(): Promise<Record<CheckIn, boolean>> {
  try {
    const { value } = await Preferences.get({ key: SHOW_KEY });
    return value ? { ...ALL, ...(JSON.parse(value) as Partial<typeof ALL>) } : ALL;
  } catch {
    return ALL;
  }
}

export async function setCheckIn(which: CheckIn, on: boolean): Promise<Record<CheckIn, boolean>> {
  const next = { ...(await checkIns()), [which]: on };
  await Preferences.set({ key: SHOW_KEY, value: JSON.stringify(next) });
  return next;
}

/* --------------------------------------------------------------- the list */

export interface PanelInput {
  userId: string;
  lang: Lang;
  reminders: Reminder[];
  /** null unless she is expecting now */
  pregnancy: Pregnancy | null;
  /** undefined until today's log has been read */
  logged?: Logged;
  /** how often each reading is asked for, and when it was last logged; undefined until that is known */
  rhythm?: { cadence: Cadence[]; last: LastLogged };
}

/** Water and mood have a panel of their own. */
const inReadings = (d: Pick<Due, 'key'>) => d.key !== 'water' && d.key !== 'mood';
/** Nothing left for today's readings panel to ask. */
export const readingsDone = (due: Due[]) => !due.some((d) => d.due && inReadings(d));
/** How far ahead the phone is told. She who has not opened the app for longer is left alone. */
const DAYS_AHEAD = 14;

/** The next time the clock shows this, today or tomorrow. */
function nextAt(hour: number, minute: number, now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  if (d <= now) d.setDate(d.getDate() + 1);
  return d;
}

/** A stable positive int for a reminder id ("42", "v-1726…"); Android wants ints. */
function idFor(id: string): number {
  let h = 5381;
  for (let i = 0; i < id.length; i += 1) h = ((h * 33) ^ id.charCodeAt(i)) >>> 0;
  return 1000 + (h % 2_000_000_000);
}

const LATER: Partial<Record<Reminder['kind'], number>> = { medicine: 10 * MINUTE, exercise: 90 * MINUTE, test: DAY, vaccination: DAY };

export function reminderItem(r: Pick<Reminder, 'id' | 'kind' | 'title' | 'note' | 'at' | 'repeat'>, lang: Lang): PanelItem {
  const w = PANEL_WORDS[lang];
  const k = w.kinds[r.kind];
  return {
    id: idFor(r.id), kind: r.kind, label: k.label, title: r.title, sub: r.note || k.sub,
    at: Date.parse(r.at), repeat: r.repeat ?? 'once', url: '/mother?tab=reminders',
    yes: k.yes, no: k.no, done: k.done, again: k.again, undo: w.undo, laterMs: LATER[r.kind],
    // the server can only mark what it keeps: its ids are numbers
    ...(/^\d+$/.test(r.id) ? { ref: r.id } : {}),
    ...(r.kind === 'doctor' ? { yesUrl: '/mother?tab=reminders', noUrl: '/mother?tab=care' } : {}),
  };
}

const article = (s: string) => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s.toLowerCase()}`;

export function buildItems(input: PanelInput, on: Record<CheckIn, boolean>, now = new Date()): PanelItem[] {
  const w = PANEL_WORDS[input.lang];
  const items = input.reminders.filter((r) => !Number.isNaN(Date.parse(r.at))).map((r) => reminderItem(r, input.lang));
  if (on.water) {
    for (const [h, m] of [[10, 30], [15, 30]]) {
      items.push({
        id: 101, kind: 'water', label: w.water.label, title: w.water.title, tips: w.water.tips, yes: w.water.yes, no: w.water.no,
        at: nextAt(h, m, now).getTime(), repeat: 'daily', url: '/mother',
      });
    }
  }
  if (on.mood) {
    const faces = Object.fromEntries((Object.keys(FACES) as PanelMood[]).map((m) => [m, {
      ...w.mood.faces[m], face: FACES[m], mood: m[0].toUpperCase() + m.slice(1), ask: m === 'sad' || m === 'angry',
    }]));
    items.push({
      id: 102, kind: 'mood', label: w.mood.label, title: w.mood.title, faces, change: w.mood.change, doctor: w.mood.doctor,
      at: nextAt(20, 0, now).getTime(), repeat: 'daily', url: '/mother',
    });
  }
  if (on.readings && input.rhythm) {
    const { cadence, last } = input.rhythm;
    const today = todayISO(now);
    for (let n = 0; n < DAYS_AHEAD; n += 1) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 19, 0);
      const text = at > now ? reminderText(remindOn(cadence, last, dayAfter(today, n), today).filter(inReadings), input.lang) : null;
      if (text) {
        items.push({
          id: 103, kind: 'readings', label: w.readings.label, title: text.title, sub: text.body, yes: w.readings.yes,
          yesUrl: '/mother?log=today', at: at.getTime(), repeat: 'once', url: '/mother?log=today',
        });
      }
    }
  } else if (on.readings) {
    // offline since the app was opened: the plain weekly one
    const d = nextAt(9, 30, now);
    while (d.getDay() !== 6) d.setDate(d.getDate() + 1);          // Saturday, the week's first working day here
    items.push({
      id: 103, kind: 'readings', label: w.readings.label, title: w.readings.title, sub: w.readings.sub, yes: w.readings.yes,
      yesUrl: '/mother?log=today', at: d.getTime(), repeat: 'weekly', url: '/mother?log=today',
    });
  }
  const p = input.pregnancy;
  if (on.week && p && p.week < 40) {
    // a new week begins on the weekday of the first day of her last period
    const [y, m, day] = p.lmp.slice(0, 10).split('-').map(Number);
    const start = new Date(y, m - 1, day, 8, 30);
    const lmpMs = new Date(y, m - 1, day).getTime();
    while (start <= now) start.setDate(start.getDate() + 7);
    const [ey, em, ed] = p.edd.slice(0, 10).split('-').map(Number);
    const eddMs = new Date(ey, em - 1, ed).getTime();
    items.push({
      id: 104, kind: 'week', label: w.week.label, title: w.week.title, sub: w.week.sub, plain: w.week.plain,
      sizes: Object.fromEntries(Object.entries(p.sizes ?? {}).map(([wk, fruit]) => [wk, article(fruit)])),
      lmpMs, eddMs, until: eddMs + DAY, at: start.getTime(), repeat: 'weekly', url: '/mother',
    });
  }
  return items;
}

const FACES: Record<PanelMood, string> = { happy: '😊', calm: '😌', tired: '😴', sad: '😢', angry: '😠' };

/* ------------------------------------------------------------- the phone */

/** `items` left out keeps the list that is there; an empty one clears it. */
export async function syncPanels(input: PanelInput, items?: PanelItem[]): Promise<void> {
  if (!isNative) return;
  await Panels.sync({ user: input.userId, api: serverUrl(), items, words: PANEL_WORDS[input.lang].phone, logged: input.logged });
}

/** Today's log as the phone keeps it. */
export function loggedToday(date: string, water: number | null, mood: string | null, readings: boolean): Logged {
  return { date, glasses: Math.min(8, Math.round((water ?? 0) / GLASS_LITRES)), readings, ...(mood ? { mood } : {}) };
}

/** Send what was pressed without a connection, before the app reads today's log. */
export const flushPanels = async (): Promise<void> => { if (isNative) await Panels.flush().catch(() => { /* next time */ }); };

export const showPanel = (item: Record<string, unknown>) => Panels.show({ item });

/** An example of a reminder, for "Send a test". */
export const showTestPanel = (lang: Lang) => {
  const title = lang === 'bn' ? 'আয়রন ট্যাবলেট' : 'Iron tablet';
  return showPanel({ ...reminderItem({ id: 'test', kind: 'medicine', title, note: PANEL_WORDS[lang].test, at: new Date().toISOString() }, lang) });
};

/** Where Firebase finds this phone, or null when the app was built without it. */
export const phoneToken = async (): Promise<string | null> => (isNative ? (await Panels.phone().catch(() => ({ token: null }))).token : null);

/** Signed out: no panels, no alarms, and the server's messages have nowhere to go. */
export const forgetPanels = async (): Promise<void> => { if (isNative) await Panels.forget().catch(() => { /* nothing was set */ }); };

/** Where a pressed panel wants the app to go. */
export function onPanelOpen(go: (url: string) => void): () => void {
  if (!isNative) return () => {};
  const handle = Panels.addListener('open', (e) => go(e.url));
  return () => { void handle.then((h) => h.remove()); };
}
