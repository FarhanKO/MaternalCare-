/**
 * The mother's symptom journal, as the app sees it.
 *
 * The symptoms themselves, how urgent each one is and how a sentence is read
 * all live in the clinical library (`/clinical`), which the server reads too.
 * This file used to hold its own list of nineteen, and a woman who typed "my
 * waters broke" was told to rest and mention it at her next appointment.
 */
import {
  allSigns, atLeast, judge, MOTHER_COMMON, readText, urgency,
  type Intensity, type Judged, type JudgeContext, type Level, type Read, type Who,
} from '@clinical';

export type { Intensity, JudgeContext, Level };

export const INTENSITIES: Intensity[] = ['mild', 'mid', 'high', 'severe'];
export const INTENSITY_LABEL: Record<Intensity, string> = {
  mild: 'Mild', mid: 'Mid', high: 'High', severe: 'Severe',
};

export interface Symptom {
  id: string;
  name: string;
  intensity: Intensity;
  /** consecutive days this symptom has been reported as still present */
  daysPresent: number;
  /** confirmed as still present during the current logging session */
  confirmedToday?: boolean;
  /** captured from the voice transcript */
  fromVoice?: boolean;
  /** the day it was last confirmed, from the server */
  loggedAt?: string;
}

export const COMMON_SYMPTOMS = MOTHER_COMMON;

/** One journal entry, judged for this person. */
export const judgeSymptom = (s: Symptom, ctx: JudgeContext = {}, who: Who = 'mother'): Judged =>
  judge({ name: s.name, intensity: s.intensity, daysPresent: s.daysPresent }, ctx, who);

/** Needs a clinician today or sooner. */
export const isUrgent = (s: Symptom, ctx?: JudgeContext, who?: Who) =>
  atLeast(judgeSymptom(s, ctx, who).level, 'today');

/** Not for a screen somebody else may be looking at: violence, self-harm. */
export const isPrivate = (s: Symptom, who: Who = 'mother') =>
  judgeSymptom(s, {}, who).signs.some((x) => x.sign.private);

/** Names safe to print on the dashboard and in the bell. */
export const shownNames = (list: Symptom[]) => list.filter((s) => !isPrivate(s)).map((s) => s.name);

/** The name in her language; what she typed herself stays as she typed it. */
export function nameIn(name: string, lang: string, who: Who = 'mother'): string {
  if (lang !== 'bn') return name;
  return allSigns(who).find((s) => s.label === name)?.bn ?? name;
}

export interface Heard {
  symptoms: Symptom[];
  read: Read;
}

let serial = 0;
/** What a spoken or typed sentence says is wrong. Rules, not a model. */
export function hear(raw: string, who: Who, fromVoice: boolean): Heard {
  const read = readText(raw, who);
  serial += 1;
  return {
    read,
    symptoms: read.matches.map((m, i) => ({
      id: `${who === 'child' ? 'c-' : ''}${m.sign.id}-${Date.now()}-${serial}-${i}`,
      name: m.sign.label,
      intensity: m.intensity,
      daysPresent: m.days ?? 1,
      confirmedToday: true,
      ...(fromVoice ? { fromVoice: true } : {}),
    })),
  };
}

/** "Be seen today", in her language. */
export const levelLabel = (level: Level, lang = 'en') => urgency(level, lang).label;
