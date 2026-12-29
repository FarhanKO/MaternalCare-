import { ACCEPT } from '@clinical';
import type { DailyLogEntry, VitalReading } from '@/data/records';
import type { TFn, TKey } from '@/i18n/translate';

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
   * "Update all" asked every mother for her baby's heartbeat and her kick
   * count, including a woman planning a pregnancy and the mother of a
   * two-year-old — two rows nobody outside pregnancy can fill in, sitting in
   * the middle of the form they do have to fill in.
   */
  pregnancyOnly?: boolean;
  /** the first week it can be answered in */
  fromWeek?: number;
  /** offered, never counted as missing */
  optional?: boolean;
}

export type MetricKey =
  | 'weightKg' | 'systolic' | 'diastolic' | 'sugar' | 'tempC' | 'heartBpm' | 'fetalBpm'
  | 'sleepHours' | 'kicks' | 'waterLitres';

/** What the server will store, so the form never turns away a true reading. */
const limits = (k: keyof typeof ACCEPT) => ({ min: ACCEPT[k].min, max: ACCEPT[k].max });

export const METRICS: Metric[] = [
  {
    key: 'weightKg',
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
    optional: true,
  },
  {
    key: 'fetalBpm',
    label: 'checkin.babysHeartbeat',
    unit: 'bpm',
    hint: 'checkin.fromADopplerOr',
    pregnancyOnly: true,
    store: 'vitals',
    step: 1,
    ...limits('fetal_bpm'),
    dp: 0,
    fallback: 140,
  },
  {
    key: 'sleepHours',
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
    if (isNum(r.fetalBpm)) out.fetalBpm = r.fetalBpm;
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

export interface CheckInStatus {
  /** metrics with no value for today */
  missing: Metric[];
  /** true when mood has not been picked today */
  moodMissing: boolean;
  /** how many of the asked-for items are done */
  done: number;
  total: number;
  /** whole days since the last day with anything logged; 0 if today has something */
  daysSinceLog: number;
  /** nothing at all recorded today */
  nothingToday: boolean;
  /** what she is asked for, in words, for the reminder */
  asked: string;
}

/**
 * How far behind she is.
 *
 * `daysSinceLog` walks back through the daily-log history rather than
 * subtracting two dates, so a gap of one logged day inside a quiet week does
 * not read as a clean streak.
 */
export function checkInStatus(
  today: DailyLogEntry | undefined,
  logHistory: DailyLogEntry[],
  readings: VitalReading[],
  /** the rows she is shown: asking for a heartbeat she cannot measure kept the bell lit for good */
  metrics: Metric[],
  t: TFn,
): CheckInStatus {
  const values = todaysValues(today, readings);
  const wanted = metrics.filter((m) => !m.optional);
  const missing = wanted.filter((m) => values[m.key] === undefined);
  const moodMissing = !values.mood;

  const total = wanted.length + 1; // + mood
  const done = total - missing.length - (moodMissing ? 1 : 0);

  const iso = todayISO();
  const logged = new Set(
    logHistory.filter(logHasAnything).map((e) => e.date),
  );
  for (const r of readings) {
    if (r.systolic ?? r.diastolic ?? r.weightKg ?? r.fetalBpm ?? r.sugar ?? r.tempC ?? r.heartBpm) {
      logged.add(r.date);
    }
  }
  if (logHasAnything(today)) logged.add(iso);

  let daysSinceLog = 0;
  const cursor = new Date(`${iso}T12:00:00`);
  // cap the walk — past a fortnight the exact number stops being useful
  while (daysSinceLog < 14 && !logged.has(todayISO(cursor))) {
    daysSinceLog += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    missing,
    moodMissing,
    done,
    total,
    daysSinceLog,
    nothingToday: done === 0,
    asked: wanted.map((m) => (m.key === 'systolic' ? t('checkin.bloodPressure') : t(m.label).toLowerCase()))
      .filter((_, i) => wanted[i].key !== 'diastolic').join(', '),
  };
}

/** The sentence the bell shows. */
export function nudgeText(s: CheckInStatus, t: TFn): { title: string; body: string } | null {
  if (s.done === s.total) return null;

  if (s.daysSinceLog >= 2) {
    return {
      // the walk stops at a fortnight, so past that report the cap, not a count
      title: s.daysSinceLog >= 14
        ? t('checkin.nothingLoggedInOver')
        : t('checkin.nothingLoggedForDays2', { daysSinceLog: s.daysSinceLog }),
      body: t('checkin.yourTrendChartsHave'),
    };
  }
  if (s.nothingToday) {
    return {
      title: t('checkin.youHaventCompletedYour'),
      body: t('checkin.whateverYouCanAnd', { asked: s.asked }),
    };
  }
  return {
    title: t('checkin.yourDailyCheckIn'),
    body: t('checkin.left', { done: s.total - s.done, x: [
      ...s.missing.map((m) => t(m.label).toLowerCase()),
      ...(s.moodMissing ? [t('checkin.mood')] : []),
    ].slice(0, 3).join(', '), x2: s.total - s.done > 3 ? '…' : '' }),
  };
}
