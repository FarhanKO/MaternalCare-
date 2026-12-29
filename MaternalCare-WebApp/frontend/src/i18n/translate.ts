import { en } from '@/i18n/en';

/** Keys are whatever English defines; every other language is a partial of it. */
export type TKey = keyof typeof en;

/** `{name}` and `{count}` style holes, filled from a plain object. */
export type Vars = Record<string, string | number>;

/** What `useT()` hands out as `t`, for the helpers that are not components. */
export type TFn = (key: TKey, vars?: Vars) => string;

export function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, key) => (
    vars[key] === undefined ? whole : String(vars[key])
  ));
}

/** For what is always written in English, such as the lines a clinician reads. */
export const inEnglish: TFn = (key, vars) => interpolate(en[key], vars);

/**
 * Names that are saved in English and shown in her language.
 *
 * A topic, a relation, a mood or a ready-made reminder title is a value in the
 * database: the doctor reads it, posts are filtered by it, and changing the
 * language must not change it. So the English is what is kept, and this is
 * where it is turned into her own word for the screen. Anything not in the
 * list — what she typed herself — comes back exactly as it was written.
 */
const SAVED: TKey[] = [
  'mood.Happy', 'mood.Calm', 'mood.Loved', 'mood.Neutral', 'mood.Tired', 'mood.Anxiety', 'mood.Sad', 'mood.Stress', 'mood.Angry',
  'reminders.medicine', 'reminders.doctorAppointment', 'reminders.test', 'reminders.exercise', 'reminders.vaccination2',
  'reminders.prenatalVitamin', 'reminders.ironTablet', 'reminders.folicAcid', 'reminders.calcium',
  'reminders.doctorCheckUp', 'reminders.growthScan', 'reminders.consultantReview', 'reminders.antiDInjection',
  'reminders.glucoseScreening', 'reminders.bloodTest', 'reminders.urineSample', 'reminders.ultrasound',
  'reminders.prenatalYoga', 'reminders.walk20Minutes', 'reminders.pelvicFloorExercises', 'reminders.swimming',
  'reminders.whoopingCoughTdap', 'reminders.fluVaccine', 'reminders.covidBooster',
  'sos.guardianApp2', 'sos.noAppYet', 'care.nagad', 'care.card',
  'sos.justNow', 'sos.husband', 'sos.mother', 'sos.father', 'sos.sister', 'sos.brother', 'sos.motherInLaw', 'sos.friend', 'sos.neighbour',
  'topics.planning', 'topics.pregnancy', 'topics.firstTrimester', 'topics.secondTrimester', 'topics.thirdTrimester',
  'topics.birthPrep', 'topics.newMother', 'topics.babyCare', 'topics.sleep', 'topics.nutrition', 'topics.symptoms', 'topics.feelings',
];
const LISTED = (Object.keys(en) as TKey[]).filter((k) => /^name\.\d+$/.test(k));
const BY_ENGLISH = new Map<string, TKey>([...LISTED, ...SAVED].map((k) => [en[k], k]));
/** The same with a number in it, as the server writes a dose or a time. */
const NUMBERED: [RegExp, (m: RegExpMatchArray) => TKey][] = [
  [/^Dose (\d+)$/, () => 'name.doseN'],
  [/^Round (\d+)$/, () => 'name.roundN'],
  [/^Week (\d+) dose$/, () => 'name.weekDose'],
  [/^(\d+) y (\d+) months$/, () => 'age.yearsMonths'],
  [/^(\d+) months$/, () => 'age.months'],
  [/^([<>]?\d+)(?:st|nd|rd|th)$/, () => 'age.ordinal'],
  [/^(\d+) ([mhdw]) ago$/, (m) => `ago.${m[2] as 'm' | 'h' | 'd' | 'w'}`],
];

export const savedName = (t: TFn, text: string): string => {
  const key = BY_ENGLISH.get(text);
  if (key) return t(key);
  for (const [re, which] of NUMBERED) {
    const m = text.match(re);
    if (m) return t(which(m), { n: m[1], m: m[2] ?? '' });
  }
  return text;
};
