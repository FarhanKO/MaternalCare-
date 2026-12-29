/**
 * The tailored exercise plan, as the server sends it.
 *
 * Rules on the server (models/exercisePlanModel.js) decide what is safe for
 * her — stage, pregnancy week, weeks since the birth, vitals, symptoms,
 * conditions, BMI, check-ins and her answers. The AI layer only picks from
 * what the rules allowed (ExerciseAi), and the screen labels it as AI.
 */
import type { TFn, TKey } from '@/i18n/translate';

export type Intensity = 'none' | 'gentle' | 'light' | 'moderate' | 'vigorous';

export interface ExerciseItem {
  id: string;
  name: string;
  /** the name in her language; `name` is the English one */
  shown?: string;
  category: string;
  intensity: Exclude<Intensity, 'none'>;
  minutes: number;
  /** 0 = Sun … 6 = Sat; null = every day */
  days: number[] | null;
  /** HH:MM */
  time: string;
  benefit: string;
  steps: string[];
  /** why the rules chose it for her — the first is the main one */
  reasons: string[];
  cautions: string[];
  score: number;
}

export interface ExerciseAlert {
  level: 'stop' | 'warn' | 'info';
  title: string;
  text: string;
}

export interface ExerciseQuestion {
  id: string;
  text: string;
  hint: string | null;
  options: { value: string; label: string }[];
  answer: string | null;
}

export interface ExercisePlan {
  today: string;
  status: 'ok' | 'caution' | 'paused';
  ceiling: Intensity;
  ceilingLabel: string;
  ceilingWhy: string;
  alerts: ExerciseAlert[];
  items: ExerciseItem[];
  more: ExerciseItem[];
  avoid: { id: string; name: string; shown?: string; why: string }[];
  weekly: { target: number; planned: number; text: string };
  /** YYYY-MM-DD — when her suggestions change on their own; a good end for a series */
  reviewOn: string;
  factors: string[];
  context: {
    stage: string;
    pregnant: boolean;
    pregnancyWeek: number | null;
    trimester: number | null;
    postpartumWeeks: number | null;
    delivery: 'vaginal' | 'csection' | null;
    bmi: number | null;
    bmiBand: string | null;
    age: number | null;
  };
  questions: ExerciseQuestion[];
  /** question ids, or 'pregnancy' | 'baby' | 'bp' | 'size' for data she could add */
  missing: string[];
}

export interface ExerciseAi {
  summary: string | null;
  picks: { id: string; why: string | null }[];
  tips: string[];
  model: string;
  language: string;
}

export const INTENSITY_LABEL: Record<Exclude<Intensity, 'none'>, TKey> = {
  gentle: 'exercise.gentle', light: 'exercise.light', moderate: 'exercise.moderate', vigorous: 'exercise.vigorous',
};

export const INTENSITY_TONE: Record<Exclude<Intensity, 'none'>, string> = {
  gentle: 'bg-sky-500/12 text-sky-700',
  light: 'bg-emerald-500/12 text-emerald-700',
  moderate: 'bg-amber-500/15 text-amber-700',
  vigorous: 'bg-rose-500/12 text-rose-700',
};

const DAY: TKey[] = ['exercise.sun2', 'exercise.mon2', 'exercise.tue2', 'exercise.wed2', 'exercise.thu2', 'exercise.fri2', 'exercise.sat2'];

/** "Every day", "Mon, Wed, Fri" */
export const daysText = (days: number[] | null, t: TFn) =>
  (!days || days.length === 7 ? t('exercise.everyDay') : days.map((d) => t(DAY[d])).join(', '));

/** "7:00 AM" from "07:00" */
export function timeText(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** What a missing piece of data is, in her words, for the nudge card. */
export const MISSING_TEXT: Record<string, TKey> = {
  pregnancy: 'exercise.addTheFirstDay',
  baby: 'exercise.addYourBabysDate',
  bp: 'exercise.logABloodPressure',
  size: 'exercise.addYourHeightAnd',
};
