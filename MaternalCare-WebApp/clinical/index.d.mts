/** Types for the app. The library itself is plain JavaScript so the server can read it as it is. */

export type Level = 'none' | 'watch' | 'soon' | 'check' | 'today' | 'emergency';
export type Intensity = 'mild' | 'mid' | 'high' | 'severe';
export type Who = 'mother' | 'child';
export type Lang = 'en' | 'bn';
export type Stage = 'pregnant' | 'planning' | 'new-mother' | 'parent' | 'loss' | 'general';

export interface Sign {
  id: string;
  /** the English name, which is what the journal stores */
  label: string;
  bn: string;
  level: Level;
  src: string;
  effect: string;
  causes: string[];
  causesByStage?: Partial<Record<string, string[]>>;
  relief: string[];
  /** what to do, in Bangla */
  doBn?: string;
  /** why a baby this young is treated more seriously */
  young?: string;
  /** never shown to a guardian */
  private?: boolean;
}

export interface Match { sign: Sign; intensity: Intensity; days: number | null; text: string }
export interface Readings { systolic?: number; diastolic?: number; temp_c?: number }
export interface Read {
  matches: Match[];
  /** ids of signs she said she does not have */
  denied: string[];
  unmatched: boolean;
  readings: Readings;
  aboutChild: boolean;
}

export interface JudgeContext {
  stage?: string;
  week?: number | null;
  postpartumDays?: number | null;
  ageMonths?: number | null;
}
export interface JudgedSign { sign: Sign; intensity: Intensity; level: Level }
export interface Judged { name: string; known: boolean; level: Level; signs: JudgedSign[]; lead: JudgedSign | null }

export interface Finding {
  id: string;
  kind: 'vital' | 'symptom' | 'together' | 'week';
  level: Level;
  title: string;
  text: string;
  src: string | null;
  private?: boolean;
  metric?: string;
  value?: string | number | null;
}
export interface Action { label: string; text: string }

export interface PersonInput {
  stage?: string;
  week?: number | null;
  postpartumDays?: number | null;
  ageYears?: number | null;
  conditions?: string;
  bloodGroup?: string;
  vitals?: Record<string, number | string | null | undefined>;
  symptoms?: { name: string; intensity?: string; daysPresent?: number; loggedAt?: string }[];
  history?: Record<string, unknown>;
  /** movements counted today; 0 means she counted and felt none, null that she has not counted */
  kicksToday?: number | null;
  today?: string | Date;
}
export interface PersonAssessment {
  level: 'low' | 'medium' | 'high' | 'unknown';
  score: number;
  urgency: Level;
  action: Action;
  findings: Finding[];
  factors: { id: string; band: string; points: number }[];
}

export interface ChildInput {
  ageMonths?: number | null;
  symptoms?: PersonInput['symptoms'];
  log?: { tempC?: number; feeds?: number; wetNappies?: number; breaths?: number; soFar?: boolean };
  today?: string | Date;
}
export interface ChildAssessment { urgency: Level; action: Action; findings: Finding[] }

export const RANK: Record<Level, number>;
export const SCORE_CAP: Record<Level, number>;
export const INTENSITY_ORDER: Intensity[];
export const HELPLINES: { id: string; number: string; en: string; bn: string }[];
export const MOTHER_COMMON: string[];
export const CHILD_COMMON: string[];
export const ACCEPT: Record<'systolic' | 'diastolic' | 'sugar' | 'weight_kg' | 'temp_c' | 'fetal_bpm' | 'heart_bpm', { min: number; max: number; unit: string }>;
export const SOURCES: Record<string, { name: string; url: string | null; read: boolean }>;

export function worst(levels: Level[]): Level;
export function atLeast(level: Level, floor: Level): boolean;
/** advice without an opening that only repeats the heading above it */
export function afterHeading(text: string): string;
export function urgency(level: Level, lang?: string): Action;
export function burden(intensity: Intensity, days: number, level: Level): number;
export function allSigns(who?: Who): Sign[];
export function signById(id: string, who?: Who): Sign | null;
export function signByLabel(label: string, who?: Who): Sign | null;
export function readText(raw: string, who?: Who): Read;
export function readingsIn(raw: string): Readings;
export function stageOf(ctx?: JudgeContext): Stage;
export function youngRule(sign: Sign, ageMonths?: number | null): boolean;
export function resolve(name: string, who?: Who): Match[];
export function judge(
  entry: string | { name: string; intensity?: Intensity; daysPresent?: number }, ctx?: JudgeContext, who?: Who,
): Judged;
export function assessPerson(input?: PersonInput, lang?: string): PersonAssessment;
export function assessChild(input?: ChildInput, lang?: string): ChildAssessment;
export function rhNegative(group?: string | null): boolean;
export function conditionsIn(text: string, ctx?: { pregnant?: boolean; stage?: string }): { id: string; en: string; bn: string; past?: boolean; private?: boolean }[];

/** How often a thing is worth logging (cadence.mjs). */
export type CadenceKey = 'bp' | 'weight' | 'sugar' | 'water' | 'sleep' | 'mood' | 'kicks' | 'feeds' | 'wetNappies';
export interface Cadence { key: CadenceKey; every: number }
/** `days` since it was last logged, null when it never was */
export interface Due extends Cadence { days: number | null; due: boolean }
export type LastLogged = Partial<Record<CadenceKey, string | null>>;
export const CHILD_ASKED: { feeds: number; wetNappies: number };
export function cadenceFor(person: PersonInput, child?: { childMonths?: number | null }): Cadence[];
export function dueFrom(cadence: Cadence[], last: LastLogged, today: string): Due[];
export function remindOn(cadence: Cadence[], last: LastLogged, day: string, since?: string | null): Due[];
export function dayAfter(iso: string, n: number): string;
export function howOften(every: number, lang?: Lang): string;
export function dueNote(item: Due, lang?: Lang): { title: string; body: string };
export function dailyNote(items: Due[], lang?: Lang): { title: string; body: string };
export function reminderText(items: Due[], lang?: Lang): { title: string; body: string } | null;
export function dueLine(items: Due[], lang?: Lang): string | null;
