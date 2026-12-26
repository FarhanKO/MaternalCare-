/**
 * Everything the app knows about her, handed to the clinical library in the
 * shape it asks for. Built from what the dashboard has already loaded, so the
 * answer is there at once and without a connection, and it is the same answer
 * the server gives her doctor.
 */
import {
  assessChild, assessPerson, type ChildAssessment, type PersonAssessment, type PersonInput,
} from '@clinical';
import type { ChildState, HistoryLine, Pregnancy, VitalReading } from '@/data/records';
import type { Symptom } from '@/data/symptoms';

const MEASURES = [
  ['systolic', 'systolic'], ['diastolic', 'diastolic'], ['sugar', 'sugar'], ['tempC', 'temp_c'],
  ['heartBpm', 'heart_bpm'], ['fetalBpm', 'fetal_bpm'],
] as const;

/**
 * The newest value of each measurement and the day it was taken. Not the
 * newest row: a row holding only a weight used to hide a dangerous blood
 * pressure from an hour before.
 */
export function newestVitals(readings: VitalReading[]): NonNullable<PersonInput['vitals']> {
  const out: NonNullable<PersonInput['vitals']> = {};
  for (const r of readings) { // oldest first
    for (const [from, to] of MEASURES) {
      if (typeof r[from] !== 'number') continue;
      out[to] = r[from];
      out[`${to}_on`] = r.date;
    }
  }
  return out;
}

/** What the questionnaire recorded, back into the flags the rules use. */
function historyFlags(lines: HistoryLine[] = []): Record<string, unknown> {
  const said = (id: string) => lines.find((l) => l.id === id)?.value ?? '';
  const past = said('complications');
  return {
    hadPreeclampsia: /pre-?eclampsia/i.test(past),
    hadGdm: /gestational diabetes/i.test(past),
    hadPreterm: /preterm/i.test(past),
    hadCsection: /c-section|caesarean/i.test(past),
    hadStillbirth: /stillb/i.test(past),
    multiples: { Twins: 'twins', 'Triplets or more': 'triplets' }[said('multiples')] ?? null,
    previousPregnancies: Number(said('prev')) || null,
  };
}

const daysSince = (iso?: string | null) => {
  const t = iso ? Date.parse(`${iso.slice(0, 10)}T12:00:00`) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 86_400_000)) : null;
};

export function personFrom({
  stage, details, pregnancy, child, readings, symptoms = [], kicksToday = null,
}: {
  stage: string;
  details: { age: number | null; bloodGroup: string; conditions: string; history: HistoryLine[] };
  /** only while she is expecting */
  pregnancy: Pregnancy | null;
  child: ChildState['child'] | null;
  readings: VitalReading[];
  symptoms?: Symptom[];
  /** null until she has counted today */
  kicksToday?: number | null;
}): PersonInput {
  return {
    stage,
    week: pregnancy?.week ?? null,
    postpartumDays: daysSince(child?.dob),
    ageYears: details.age,
    conditions: details.conditions,
    bloodGroup: details.bloodGroup,
    vitals: newestVitals(readings),
    symptoms,
    history: historyFlags(details.history),
    kicksToday,
  };
}

export type { ChildAssessment, PersonAssessment, PersonInput };
export { assessChild, assessPerson };
