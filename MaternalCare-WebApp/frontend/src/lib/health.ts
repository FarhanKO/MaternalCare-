import {
  atLeast, burden, judge, rhNegative, SCORE_CAP, urgency, worst, youngRule, type JudgeContext, type Level,
} from '@clinical';
import { judgeSymptom, nameIn, type Symptom } from '@/data/symptoms';
import { inEnglish, savedName, type TFn, type TKey } from '@/i18n/translate';

/** Risk tone scale used by every message box in the dashboard. */
export type Tone = 'danger' | 'warn' | 'info' | 'good';

export const TONE_CLASS: Record<Tone, string> = {
  danger: 'bg-rose-500/12 text-rose-700 ring-rose-500/25',
  warn: 'bg-amber-500/12 text-amber-700 ring-amber-500/25',
  info: 'bg-brand-500/10 text-brand-700 ring-brand-500/20',
  good: 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20',
};

export const TONE_DOT: Record<Tone, string> = {
  danger: '#e5484d', warn: '#f6b93b', info: '#3f66f0', good: '#2fbf9b',
};

/** The colour of a message, from how fast it needs a clinician. */
export const toneOf = (level: Level): Tone => (
  atLeast(level, 'today') ? 'danger' : atLeast(level, 'soon') ? 'warn' : 'info'
);

export const GLASS_ML = 0.25;
export const WATER_GOAL = 2.0;
export const glassesFor = (litres: number) => Math.floor(litres / GLASS_ML);

/* ---------------- per-metric messages ---------------- */

/** From this week a baby's movements have a pattern worth watching. */
export const MOVEMENT_WEEK = 24;

/** What "no movement today" means at this week, by the same rule as the symptom. */
export const noMovementLevel = (week: number): Level =>
  (week >= MOVEMENT_WEEK ? judge('Baby not moving', { stage: 'pregnant', week }).level : 'none');

/**
 * The count beside her kicks, for the week she is in.
 *
 * Zero at week 10 used to read "No movements logged. If you feel none in 2
 * hours, contact your care team", when there is nothing to feel yet. And at
 * week 30 the same line told her to wait two hours first.
 */
export function kickStatus(n: number | null, week: number, t: TFn): { tone: Tone; text: string } {
  if (week < MOVEMENT_WEEK) {
    return n
      ? { tone: 'good', text: t('health.feltTodayNoNeed', { n }) }
      : { tone: 'info', text: t('health.mostPeopleFirstFeel') };
  }
  if (n === null) return { tone: 'info', text: t('health.notCountedYetToday') };
  if (n === 0) return { tone: 'danger', text: t('health.noMovementFeltToday') };
  if (n < 10) return { tone: 'info', text: t('health.soFarIfThis', { n }) };
  // deliberately no target number: what matters is her baby's own pattern
  return { tone: 'good', text: t('health.todayAChangeFrom', { n }) };
}

/**
 * The daily counters that replace the kick count once there is no pregnancy.
 *
 * Each stage gets the one number that is actually worth entering every day at
 * that stage, and each is a column that already exists — her water, her baby's
 * feeds, her child's sleep. None of them invent a measurement.
 */
export function waterTone(l: number | null, t: TFn): { tone: Tone; text: string } {
  if (l === null) return { tone: 'info', text: t('health.nothingLoggedYetToday') };
  if (l >= WATER_GOAL) return { tone: 'good', text: t('health.goalReachedEnoughFluid') };
  if (l >= 1.4) return { tone: 'info', text: t('health.lToGoNearly', { x: (WATER_GOAL - l).toFixed(1) }) };
  return { tone: 'warn', text: t('health.lToGoLow', { x: (WATER_GOAL - l).toFixed(1) }) };
}

/** Feeds in 24 hours, for a newborn. */
export function feedsTone(n: number, t: TFn): { tone: Tone; text: string } {
  if (n === 0) return { tone: 'info', text: t('health.nothingCountedYetToday') };
  if (n < 8) return { tone: 'info', text: t('health.soFarMostNewborns', { n }) };
  if (n <= 12) return { tone: 'good', text: t('health.feedsInTheUsual', { n }) };
  return { tone: 'info', text: t('health.feedsFrequentDaysHappen', { n }) };
}

/** A young child's sleep across the day and night. */
export function childSleepTone(h: number, ageMonths: number | null | undefined, t: TFn): { tone: Tone; text: string } {
  if (h === 0) return { tone: 'info', text: t('health.nothingLoggedYetToday') };
  const [lo, hi] = usualSleep(ageMonths);
  if (h < lo - 2) return { tone: 'info', text: t('health.hoursSoFarChildren', { h, lo, hi }) };
  if (h <= hi + 1) return { tone: 'good', text: t('health.hoursCloseToThe', { h, lo, hi }) };
  return { tone: 'warn', text: t('health.hoursIsALot', { h }) };
}

/** Usual hours of sleep by age, naps included (NSF and AAP ranges). */
export const usualSleep = (ageMonths?: number | null): [number, number] => {
  const m = ageMonths ?? 24;
  return m < 4 ? [14, 17] : m < 12 ? [12, 16] : m < 36 ? [11, 14] : m < 72 ? [10, 13] : [9, 12];
};

export function moodTone(name: string): Tone {
  if (['Happy', 'Loved'].includes(name)) return 'good';
  if (['Calm', 'Neutral'].includes(name)) return 'info';
  if (['Sad'].includes(name)) return 'danger';
  return 'warn';
}

/* ---------------- persistence ---------------- */

export type Stage = 'new' | 'ongoing' | 'persistent' | 'prolonged';

export function stageFor(daysPresent: number): Stage {
  if (daysPresent >= 14) return 'prolonged';
  if (daysPresent >= 7) return 'persistent';
  if (daysPresent >= 3) return 'ongoing';
  return 'new';
}

/** What to do about something mild, by how long it has been there. */
const LASTING: Record<Stage, { tone: Tone; note: TKey }> = {
  new: { tone: 'info', note: 'health.keepAnEyeOn' },
  ongoing: { tone: 'info', note: 'health.hereForSeveralDays' },
  persistent: { tone: 'warn', note: 'health.aWeekOrMore' },
  prolonged: { tone: 'warn', note: 'health.twoWeeksOrMore' },
};

export interface Advice {
  /** what the journal stores */
  name: string;
  /** the name in her language */
  title: string;
  daysPresent: number;
  stage: Stage;
  level: Level;
  tone: Tone;
  urgent: boolean;
  /** how fast, and what to do: always the first thing to read */
  stageNote: string;
  /** what to do right now, in Bangla, when that is her language */
  now?: string;
  causes: string[];
  relief: string[];
  private: boolean;
}

/** Words the library does not know. Nothing here says it is safe to leave. */
const UNKNOWN: { causes: TKey[]; relief: TKey[] } = {
  causes: ['health.weDontRecogniseThis'],
  relief: ['health.writeDownWhenIt', 'health.showItToA', 'health.goNowIfIt'],
};

/**
 * What each entry could be, what helps, and how fast it needs someone.
 *
 * How fast comes from the clinical library, for this stage, week, strength and
 * number of days. It used to come from a fixed list of names, and everything
 * else read "self-care first" however it had been described.
 */
function adviceFor(s: Symptom, ctx: JudgeContext, who: 'mother' | 'child', lang: string, t: TFn): Advice {
  const j = judgeSymptom(s, ctx, who);
  const sign = j.lead?.sign;
  const stage = stageFor(s.daysPresent);
  const urgent = atLeast(j.level, 'today');
  const act = urgency(j.level, lang);
  const mild = !atLeast(j.level, 'soon');
  const young = who === 'child' && sign && urgent && youngRule(sign, ctx.ageMonths) ? sign.young : undefined;
  return {
    name: s.name,
    title: nameIn(s.name, lang, who),
    daysPresent: s.daysPresent,
    stage,
    level: j.level,
    tone: mild ? LASTING[stage].tone : toneOf(j.level),
    urgent,
    stageNote: mild ? t(LASTING[stage].note)
      : [`${act.label}${lang === 'bn' ? '।' : '.'} ${act.text}`, lang === 'bn' ? undefined : young].filter(Boolean).join(' '),
    now: lang === 'bn' ? sign?.doBn : undefined,
    causes: sign ? sign.causesByStage?.[ctx.stage ?? ''] ?? sign.causes : UNKNOWN.causes.map((k) => t(k)),
    relief: sign ? sign.relief : UNKNOWN.relief.map((k) => t(k)),
    private: j.signs.some((x) => x.sign.private),
  };
}

const byUrgency = (a: Advice, b: Advice) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level);
const LEVELS: Level[] = ['none', 'watch', 'soon', 'check', 'today', 'emergency'];

export const buildAdvice = (symptoms: Symptom[], ctx: JudgeContext, lang = 'en', t: TFn = inEnglish): Advice[] =>
  symptoms.map((s) => adviceFor(s, ctx, 'mother', lang, t)).sort(byUrgency);

/** The same for a child, where age decides most of it. */
export const buildChildAdvice = (symptoms: Symptom[], ageMonths?: number | null, lang = 'en', t: TFn = inEnglish): Advice[] =>
  symptoms.map((s) => adviceFor(s, { ageMonths }, 'child', lang, t)).sort(byUrgency);

export interface Handover { tone: Tone; lines: string[]; headline: string }

const HANDOVER: Record<Level, string> = {
  emergency: 'Needs hospital now.',
  today: 'Needs assessment today.',
  check: 'Not recognised by the app. Please ask about it.',
  soon: 'To be seen this week.',
  watch: 'Watching at home.',
  none: 'Watching at home.',
};
const STILL: Partial<Record<Stage, string>> = {
  ongoing: 'Not eased yet. Raise it at the next visit.',
  persistent: 'A week or more despite self-care. Ask for a review this week.',
  prolonged: 'Two weeks or more unchanged. Ask for a review this week.',
};

/** Lines to read out or hand to a clinician. Always in English, for the clinician. */
function handover(symptoms: Symptom[], ctx: JudgeContext, who: 'mother' | 'child', empty: string): Handover {
  if (!symptoms.length) return { tone: 'good', headline: 'Nothing to report', lines: [empty] };
  const rows = (who === 'child' ? buildChildAdvice(symptoms, ctx.ageMonths) : buildAdvice(symptoms, ctx))
    .map((a) => ({ a, s: symptoms.find((x) => x.name === a.name)! }));
  const top = worst(rows.map((r) => r.a.level));
  const lasting = rows.some((r) => r.a.stage !== 'new');
  return {
    lines: rows.map(({ a, s }) => `${a.name} (${s.intensity}), day ${a.daysPresent}. ${
      atLeast(a.level, 'soon') ? HANDOVER[a.level] : STILL[a.stage] ?? HANDOVER.watch}`),
    tone: atLeast(top, 'soon') ? toneOf(top) : lasting ? 'warn' : 'info',
    headline: atLeast(top, 'soon') ? urgency(top, 'en').label
      : lasting ? 'Raise these at the next visit' : 'Watching at home',
  };
}

export const doctorReport = (symptoms: Symptom[], ctx: JudgeContext) =>
  handover(symptoms, ctx, 'mother', 'No symptoms logged. Nothing outstanding for your care team.');

export const childDoctorReport = (symptoms: Symptom[], ageMonths?: number | null, name?: string) =>
  handover(symptoms, { ageMonths }, 'child', `No symptoms logged for ${name?.trim() || 'your child'}.`);

/* ---------------- what's ahead (forecast, not an echo of inputs) ---------------- */

export interface Prediction { label: string; value: string; note: string }
export interface Milestone { window: string; title: string; detail: string; status: 'due' | 'soon' | 'later' }

export interface Forecast {
  predictions: Prediction[];
  milestones: Milestone[];
}

/**
 * Care that belongs to a span of weeks: [from, to, title, detail, for whom].
 *
 * It was five fixed rows that read the same at week 6 and week 39, so a woman
 * a month past the glucose test was told its window was "open now".
 */
const CARE: { from: number; to: number; title: TKey; detail: TKey; rh?: boolean }[] = [
  { from: 4, to: 12, title: 'health.firstCheckUpAnd', detail: 'health.bloodGroupHaemoglobinBlood' },
  { from: 10, to: 24, title: 'health.ultrasoundScan', detail: 'health.oneScanBefore24' },
  { from: 24, to: 28, title: 'health.glucoseScreening', detail: 'health.checksForDiabetesOf' },
  { from: 28, to: 30, title: 'health.antiDInjection', detail: 'health.forANegativeBlood', rh: true },
  { from: 27, to: 36, title: 'health.tetanusVaccineAndWhooping', detail: 'health.finishTheTetanusDoses' },
  { from: 30, to: 36, title: 'health.birthPlan', detail: 'health.chooseWhereToGive' },
  { from: 36, to: 37, title: 'health.whichWayIsThe', detail: 'health.aBottomFirstBaby' },
  { from: 40, to: 42, title: 'health.ifLabourHasNot', detail: 'health.arrangeACheckUp' },
];

/** Projections and upcoming care for the current week — information she hasn't entered herself. */
export function buildForecast(week: number, dueLabel: string, bloodGroup: string | undefined, t: TFn): Forecast {
  const wk = (n: number) => (n === 1 ? t('health.in1Week') : t('health.inWeeks', { n }));
  const until = (at: number) => (week < at ? wk(at - week) : week === at ? t('health.thisWeek') : t('health.sinceWeek', { at }));

  const predictions: Prediction[] = [
    { label: t('health.usualBirthWeight'), value: t('health.254Kg'), note: t('health.theNormalRangeFor') },
    week < 14
      ? { label: t('health.secondTrimester'), value: until(14), note: '' }
      : { label: t('health.thirdTrimester'), value: until(28), note: '' },
    { label: t('health.fullTerm'), value: until(37), note: t('health.dueOnlyAbout1', { dueLabel }) },
  ];

  const positive = /[+]|pos/i.test(bloodGroup ?? '');
  const milestones: Milestone[] = CARE
    .filter((c) => !(c.rh && positive))
    // a month past its weeks it is history; until then, ask for it late
    .filter((c) => week <= c.to + 4)
    .map((c) => ({
      window: c.from <= 4 ? t('health.byWeek', { to: c.to }) : t('health.weeks', { from: c.from, to: c.to }),
      title: c.rh && !rhNegative(bloodGroup ?? '') ? t('health.ifYourBloodGroup', { title: t(c.title) }) : t(c.title),
      detail: week > c.to ? t('health.ifYouHaveNot', { detail: t(c.detail) }) : t(c.detail),
      status: week < c.from ? (c.from - week <= 4 ? 'soon' as const : 'later' as const) : 'due' as const,
    }))
    .slice(0, 5);

  return { predictions, milestones };
}

/* ---------------- combined health report ---------------- */

export interface Factor { label: string; value: string; score: number; tone: Tone }
export interface Insight { title: string; detail: string; tone: Tone }

export interface HealthReport {
  /** null when nothing has been logged today: there is nothing to score */
  score: number | null;
  band: { label: string; tone: Tone };
  factors: Factor[];
  alerts: Insight[];
  report: Handover;
}

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
const toneFor = (v: number): Tone => (v >= 85 ? 'good' : v >= 65 ? 'info' : v >= 45 ? 'warn' : 'danger');

/**
 * Her day in one number, from what she logged and nothing else.
 *
 * Three things were wrong with it. It averaged: a woman bleeding heavily who
 * had slept well and drunk her water scored 84, "Doing well". It invented: the
 * page started her at 12 kicks, 1.4 litres and "Calm", and scored those. And
 * it counted kicks at week 10. Now anything urgent caps the score, whatever
 * was not logged is left out, and movement counts from week 24.
 */
export function buildReport({
  water, kicks, moodName, symptoms, sleepAvg, week, ctx, urgent = 'none', t, lang,
}: {
  t: TFn;
  /** her language, for the wording that comes from the clinical library */
  lang: string;
  /** null for each of these means she has not logged it today */
  water: number | null; kicks: number | null; moodName: string | null; symptoms: Symptom[];
  /** her mean across the nights she has logged; undefined when there are none */
  sleepAvg?: number;
  /** her week, or null when there is no pregnancy */
  week: number | null;
  ctx: JudgeContext;
  /** the most urgent thing on her whole record: readings, symptoms, both together */
  urgent?: Level;
}): HealthReport {
  const moves = week !== null && week >= MOVEMENT_WEEK && kicks !== null;
  const knowSleep = typeof sleepAvg === 'number' && Number.isFinite(sleepAvg);
  const judged = symptoms.map((s) => ({ s, level: judgeSymptom(s, ctx).level }));

  const hydration = water === null ? null : clamp((water / WATER_GOAL) * 100);
  // no target number: some movement is some movement, and none is an alarm
  const movement = !moves ? null : kicks === 0 ? 0 : kicks! < 10 ? 75 : 100;
  const mood = moodName === null ? null : { good: 100, info: 78, warn: 52, danger: 30 }[moodTone(moodName)];
  const sleep = knowSleep ? clamp((sleepAvg / 8) * 100) : null;
  const load = clamp(100 - judged.reduce((a, { s, level }) => a + burden(s.intensity, s.daysPresent, level), 0));

  const row = (label: string, value: string, score: number | null): Factor => ({
    label, value: score === null ? t('health.notLogged') : value, score: score ?? 0, tone: score === null ? 'info' : toneFor(score),
  });
  const longest = symptoms.reduce((m, s) => Math.max(m, s.daysPresent), 0);
  const factors: Factor[] = [
    row(t('health.hydration'), `${(water ?? 0).toFixed(1)} / ${WATER_GOAL.toFixed(1)} L`, hydration),
    ...(week !== null && week >= MOVEMENT_WEEK ? [row(t('health.babyMovement'), t('health.felt', { kicks: kicks ?? 0 }), movement)] : []),
    row(t('health.emotionalWellbeing'), moodName ? savedName(t, moodName) : '', mood),
    row(t('health.sleep'), t('health.hAvg', { x: (sleepAvg ?? 0).toFixed(1) }), sleep),
    row(t('health.symptomLoad'), symptoms.length ? t('health.logged', { n: symptoms.length, x: longest > 2 ? t('health.dLongest', { longest }) : '' }) : t('health.noneLogged'), load),
  ];

  const noMovement = moves && kicks === 0 ? noMovementLevel(week!) : 'none';
  const top = worst([urgent, noMovement, ...judged.map((j) => j.level)]);

  /* weighted over what she logged, so a gap never moves her score either way */
  const parts = ([[hydration, 0.2], [movement, 0.25], [mood, 0.15], [sleep, 0.15], [load, 0.25]] as [number | null, number][])
    .filter((p): p is [number, number] => p[0] !== null);
  const nothing = !symptoms.length && hydration === null && movement === null && mood === null && top === 'none';
  const score = nothing ? null
    : Math.min(SCORE_CAP[top], clamp(parts.reduce((a, [v, w]) => a + v * w, 0) / parts.reduce((a, [, w]) => a + w, 0)));

  const band: HealthReport['band'] = score === null ? { label: t('health.logYourDay'), tone: 'info' }
    : atLeast(top, 'today') ? { label: urgency(top, lang).label, tone: 'danger' }
    : atLeast(top, 'soon') || score < 50 ? { label: t('health.needsAttention'), tone: 'warn' }
    : score >= 85 ? { label: t('health.thriving'), tone: 'good' }
    : score >= 70 ? { label: t('health.doingWell'), tone: 'info' }
    : { label: t('health.takeItEasy'), tone: 'warn' };

  /* --- alerts: what the red card above the page does not already say --- */
  const alerts: Insight[] = [];
  for (const { s, level } of judged) {
    if (atLeast(level, 'today')) continue;
    if (atLeast(level, 'soon')) {
      const act = urgency(level, lang);
      alerts.push({ tone: 'warn', title: `${nameIn(s.name, lang)}: ${act.label.toLowerCase()}`, detail: act.text });
    } else if (s.daysPresent >= 7) {
      alerts.push({ tone: 'warn', title: t('health.day2', { name: nameIn(s.name, lang), daysPresent: s.daysPresent }), detail: t(LASTING[stageFor(s.daysPresent)].note) });
    }
  }
  return { score, band, factors, alerts, report: doctorReport(symptoms, ctx) };
}
