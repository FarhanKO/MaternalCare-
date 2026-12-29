import { ACCEPT, cadenceFor, dueFrom, type Cadence, type CadenceKey, type Due, type LastLogged, type PersonInput } from '@clinical';
import type { ChildLogEntry, DailyLogEntry, VitalReading } from '@/data/records';
import type { TKey } from '@/i18n/translate';

/**
 * What the mother is asked to record each day, and how far behind she is.
 *
 * Until now only kicks, mood and water could be entered from the dashboard —
 * the other three charts drew hardcoded arrays because nothing collected them.
 * This is the single list both the check-in sheet and the notification bell
 * read from, so the two can never disagree about what is outstanding.
 */

/** Where a field is stored — the two writes go to different endpoints. */
export type Store = 'vitals' | 'log';

export interface Metric {
  key: MetricKey;
  label: TKey;
  /** what a single number means, shown next to the value */
  unit: string;
  hint: TKey;
  store: Store;
  step: number;
  min: number;
  max: number;
  /** decimals to render */
  dp: number;
  /** a sensible starting point when she has never logged this */
  fallback: number;
  /**
   * True when this only means something during a pregnancy.
   *
   * The baby's heartbeat used to be a row here. Only a clinic can measure it,
   * so it is no longer asked: it reaches her record from a test report.
   */
  pregnancyOnly?: boolean;
  /** the first week it can be answered in */
  fromWeek?: number;
  /** what clinical/cadence.mjs calls it; without one it is only offered, never asked for */
  cadence?: CadenceKey;
  /** offered only for this reason, shown where the others say how often */
  only?: TKey;
}

export type MetricKey =
  | 'weightKg' | 'systolic' | 'diastolic' | 'sugar' | 'tempC' | 'heartBpm'
  | 'sleepHours' | 'kicks' | 'waterLitres';

/** What the server will store, so the form never turns away a true reading. */
const limits = (k: keyof typeof ACCEPT) => ({ min: ACCEPT[k].min, max: ACCEPT[k].max });

export const METRICS: Metric[] = [
  {
    key: 'weightKg',
    cadence: 'weight',
    label: 'checkin.weight',
    unit: 'kg',
    hint: 'checkin.weighYourselfAtThe',
    store: 'vitals',
    step: 0.5,
    ...limits('weight_kg'),
    dp: 1,
    fallback: 60,
  },
  {
    key: 'systolic',
    cadence: 'bp',
    label: 'checkin.bloodPressureUpper',
    unit: 'mmHg',
    hint: 'checkin.theFirstLargerNumber',
    store: 'vitals',
    step: 1,
    ...limits('systolic'),
    dp: 0,
    fallback: 120,
  },
  {
    key: 'diastolic',
    cadence: 'bp',
    label: 'checkin.bloodPressureLower',
    unit: 'mmHg',
    hint: 'checkin.theSecondSmallerNumber',
    store: 'vitals',
    step: 1,
    ...limits('diastolic'),
    dp: 0,
    fallback: 80,
  },
  {
    key: 'sugar',
    cadence: 'sugar',
    label: 'checkin.bloodSugar',
    unit: 'mg/dL',
    hint: 'checkin.fastingBeforeYouHave',
    store: 'vitals',
    step: 1,
    ...limits('sugar'),
    dp: 0,
    fallback: 90,
  },
  {
    key: 'tempC',
    label: 'checkin.temperature2',
    unit: '°C',
    hint: 'checkin.takeItIfYou',
    store: 'vitals',
    step: 0.1,
    ...limits('temp_c'),
    dp: 1,
    fallback: 36.8,
    only: 'checkin.onlyIfUnwell',
  },
  {
    key: 'heartBpm',
    label: 'checkin.yourPulse',
    unit: 'bpm',
    hint: 'checkin.ifYourCuffShows',
    store: 'vitals',
    step: 1,
    ...limits('heart_bpm'),
    dp: 0,
    fallback: 80,
  },
  {
    key: 'sleepHours',
    cadence: 'sleep',
    label: 'checkin.sleepLastNight',
    unit: 'hours',
    hint: 'checkin.roughlyIncludingNapsYou',
    store: 'log',
    step: 0.5,
    min: 0,
    max: 24,
    dp: 1,
    fallback: 7,
  },
  {
    key: 'kicks',
    cadence: 'kicks',
    label: 'checkin.babyKicks',
    unit: 'movements',
    hint: 'checkin.countedSoFarToday',
    pregnancyOnly: true,
    fromWeek: 16,
    store: 'log',
    step: 1,
    min: 0,
    max: 200,
    dp: 0,
    fallback: 0,
  },
  {
    key: 'waterLitres',
    cadence: 'water',
    label: 'checkin.water2',
    unit: 'litres',
    hint: 'checkin.howMuchYouHave',
    store: 'log',
    step: 0.25,
    min: 0,
    max: 10,
    dp: 2,
    fallback: 0,
  },
];

/**
 * The rows to show someone at this stage.
 *
 * Gated on whether there is a pregnancy rather than on the stage label,
 * because the pregnancy is what the two hidden rows are measurements of. And
 * kicks not before week 16: nobody can feel them yet, and a 0 would be alarming.
 */
export const metricsFor = (expecting: boolean, week?: number | null): Metric[] =>
  METRICS.filter((m) => (expecting || !m.pregnancyOnly)
    && !(m.fromWeek && week != null && week < m.fromWeek));

/** Mood is a choice rather than a number, so it sits outside METRICS. */
export const MOOD_CHOICES = [
  'Happy', 'Calm', 'Loved', 'Neutral', 'Tired', 'Anxiety', 'Sad', 'Stress', 'Angry',
] as const;

/** Everything the sheet can send, all optional. */
export type CheckInDraft = Partial<Record<MetricKey, number>> & { mood?: string };

const pad = (n: number) => String(n).padStart(2, '0');
/** Her local calendar day, matching how the server decides "today". */
export const todayISO = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** True when a daily-log row actually carries something. */
export const logHasAnything = (e: DailyLogEntry | undefined) =>
  !!e && (isNum(e.kicks) || isNum(e.waterLitres) || isNum(e.sleepHours) || !!e.mood);

/**
 * What is already recorded for today, across both stores.
 *
 * A vitals reading counts only if it was taken today — yesterday's blood
 * pressure does not answer today's question.
 */
export function todaysValues(
  today: DailyLogEntry | undefined,
  readings: VitalReading[],
): CheckInDraft {
  const iso = todayISO();
  const out: CheckInDraft = {};

  if (today && today.date === iso) {
    if (isNum(today.kicks)) out.kicks = today.kicks;
    if (isNum(today.waterLitres)) out.waterLitres = today.waterLitres;
    if (isNum(today.sleepHours)) out.sleepHours = today.sleepHours;
    if (today.mood) out.mood = today.mood;
  }

  // later rows win, so the most recent reading of the day is the one shown
  for (const r of readings) {
    if (r.date !== iso) continue;
    if (isNum(r.weightKg)) out.weightKg = r.weightKg;
    if (isNum(r.systolic)) out.systolic = r.systolic;
    if (isNum(r.diastolic)) out.diastolic = r.diastolic;
    if (isNum(r.sugar)) out.sugar = r.sugar;
    if (isNum(r.tempC)) out.tempC = r.tempC;
    if (isNum(r.heartBpm)) out.heartBpm = r.heartBpm;
  }

  return out;
}

/** The most recent value ever recorded, used to seed a stepper. */
export function lastKnown(readings: VitalReading[], key: MetricKey): number | undefined {
  for (let i = readings.length - 1; i >= 0; i -= 1) {
    const v = (readings[i] as unknown as Record<string, unknown>)[key];
    if (isNum(v)) return v;
  }
  return undefined;
}

/** What she is asked for, how often, and which of it is due today. */
export function rhythmFor({
  person, readings, logHistory, today, childMonths = null, childLogs = [],
}: {
  person: PersonInput;
  readings: VitalReading[];
  logHistory: DailyLogEntry[];
  today: DailyLogEntry | undefined;
  childMonths?: number | null;
  /** oldest first, today's included */
  childLogs?: Partial<ChildLogEntry>[];
}): { cadence: Cadence[]; last: LastLogged; due: Due[] } {
  const last: LastLogged = {};
  const seen = (key: CadenceKey, date: string | undefined, there: boolean) => {
    if (there && date && !(last[key] && last[key]! > date)) last[key] = date;
  };
  for (const r of readings) {
    seen('bp', r.date, isNum(r.systolic));
    seen('weight', r.date, isNum(r.weightKg));
    seen('sugar', r.date, isNum(r.sugar));
  }
  for (const e of [...logHistory, ...(today?.date ? [today] : [])]) {
    seen('water', e.date, isNum(e.waterLitres));
    seen('sleep', e.date, isNum(e.sleepHours));
    seen('mood', e.date, Boolean(e.mood));
    seen('kicks', e.date, isNum(e.kicks));
  }
  for (const e of childLogs) {
    seen('feeds', e.date, isNum(e.feeds));
    seen('wetNappies', e.date, isNum(e.wetNappies));
  }
  const cadence = cadenceFor(person, { childMonths });
  return { cadence, last, due: dueFrom(cadence, last, todayISO()) };
}

export interface CheckInStatus {
  /** the rows counted today: what is due, and what was due and is now logged */
  asked: Metric[];
  done: number;
  total: number;
  /** whole days since the last day with anything logged; 0 if today has something */
  daysSinceLog: number;
}

/**
 * How far along today is. A weight that is not due until Friday is on the form
 * and is not counted against her.
 */
export function checkInStatus(
  today: DailyLogEntry | undefined,
  logHistory: DailyLogEntry[],
  readings: VitalReading[],
  /** the rows she is shown */
  metrics: Metric[],
  due: Due[],
): CheckInStatus {
  const values = todaysValues(today, readings);
  const isDue = (key?: CadenceKey) => due.some((d) => d.key === key && (d.due || d.days === 0));
  const asked = metrics.filter((m) => m.cadence && isDue(m.cadence));
  const mood = isDue('mood');
  const total = asked.length + (mood ? 1 : 0);
  const done = asked.filter((m) => values[m.key] !== undefined).length + (mood && values.mood ? 1 : 0);

  const iso = todayISO();
  const logged = new Set(logHistory.filter(logHasAnything).map((e) => e.date));
  for (const r of readings) {
    if (r.systolic ?? r.diastolic ?? r.weightKg ?? r.fetalBpm ?? r.sugar ?? r.tempC ?? r.heartBpm) logged.add(r.date);
  }
  if (logHasAnything(today)) logged.add(iso);

  // walked back day by day, so one logged day inside a quiet week counts
  let daysSinceLog = 0;
  const cursor = new Date(`${iso}T12:00:00`);
  while (daysSinceLog < 14 && !logged.has(todayISO(cursor))) {
    daysSinceLog += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { asked, done, total, daysSinceLog };
}
