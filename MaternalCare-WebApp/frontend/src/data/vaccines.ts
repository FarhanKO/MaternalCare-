/**
 * The tailored vaccine plan, as the server sends it.
 *
 * The list used to be built here, on the client, from life stage alone — so a
 * woman at week 6 was shown Tdap as due, a two-year-old was offered a birth
 * dose of BCG, and nothing on her vaccination record was taken into account.
 * The rules now run on the server (models/vaccinePlanModel.js), where her
 * pregnancy week, every child's date of birth, the record, her answers and a
 * clinician's decisions are all available. This file only describes the shape.
 *
 * AI never decides anything in this plan. It explains it, separately
 * (VaccineAdvice), and the screen labels that text as AI-written.
 */
import type { TKey } from '@/i18n/translate';

export type VaccineStatus =
  | 'overdue' | 'due' | 'unrecorded' | 'needs-info' | 'discuss'
  | 'upcoming' | 'done' | 'not-allowed' | 'not-needed';

export interface PlanDose {
  label: string;
  shown?: string;
  /** YYYY-MM-DD — the dose can be given from this day */
  from: string;
  /** YYYY-MM-DD — the end of the on-time window, when there is one */
  to: string | null;
  state: 'done' | 'due' | 'upcoming' | 'overdue';
  doneOn?: string;
}

export interface PlanItem {
  id: string;
  /** unique within the plan: the vaccine, plus the child it is for */
  key: string;
  name: string;
  /** the name in her language; `name` is the English one */
  shown?: string;
  short: string;
  given: 'mother' | 'child';
  childId: string | null;
  childName: string | null;
  protects: string;
  detail: string;
  caution: string | null;
  forBaby: boolean;
  live: boolean;
  status: VaccineStatus;
  /** the rule's own explanation — always shown, whether or not AI is on */
  reason: string;
  doses: PlanDose[];
  nextDose: { label: string; shown?: string; from: string; to: string | null } | null;
  /** question ids (or 'pregnancy') that would make this item more precise */
  needs: string[];
  clinician: {
    decision: 'recommend' | 'not-needed' | 'postpone' | 'given';
    note: string | null;
    until: string | null;
    by: string | null;
    on: string | null;
  } | null;
}

export interface PlanQuestion {
  id: string;
  text: string;
  hint: string | null;
  options: { value: string; label: string }[];
  answer: string | null;
}

export interface VaccinePlan {
  today: string;
  schedule: string;
  context: {
    stage: string;
    pregnancyWeek: number | null;
    dueDate: string | null;
    olderChildren: number;
  };
  mother: PlanItem[];
  children: { id: string; name: string; dob: string; age: string; items: PlanItem[] }[];
  questions: PlanQuestion[];
  missing: string[];
  counts: Partial<Record<VaccineStatus, number>>;
}

export interface VaccineAdvice {
  summary: string | null;
  /** keyed by PlanItem.key */
  items: Record<string, string>;
  askClinician: string[];
  model: string;
  language: string;
}

/** How each status reads, and its colour. One table so every screen agrees. */
export const STATUS: Record<VaccineStatus, { label: TKey; tone: string; bg: string }> = {
  overdue: { label: 'vax.overdue', tone: 'text-rose-700', bg: 'bg-rose-500/12' },
  due: { label: 'vax.dueNow', tone: 'text-emerald-700', bg: 'bg-emerald-500/15' },
  unrecorded: { label: 'vax.checkRecord', tone: 'text-amber-700', bg: 'bg-amber-500/15' },
  'needs-info': { label: 'vax.needsAnAnswer', tone: 'text-amber-700', bg: 'bg-amber-500/15' },
  discuss: { label: 'vax.askYourClinician', tone: 'text-violet-700', bg: 'bg-violet-500/12' },
  upcoming: { label: 'vax.upcoming', tone: 'text-sky-700', bg: 'bg-sky-500/12' },
  done: { label: 'vax.done', tone: 'text-emerald-700', bg: 'bg-emerald-500/10' },
  'not-allowed': { label: 'vax.notNow', tone: 'text-rose-700', bg: 'bg-rose-500/10' },
  'not-needed': { label: 'vax.notNeeded', tone: 'text-ink-muted', bg: 'bg-ink/[0.06]' },
};

/** Worth acting on — the rest go in a quieter "covered / not for you" group. */
export const ACTIVE: VaccineStatus[] = ['overdue', 'due', 'unrecorded', 'needs-info', 'discuss', 'upcoming'];

export const STAGE_LABEL: Record<string, TKey> = {
  planning: 'vax.planningAPregnancy',
  pregnant: 'community.expecting',
  'new-mother': 'vax.aNewMother',
  parent: 'vax.aParentOfA',
  loss: 'vax.recoveringAfterALoss',
  general: 'vax.lookingAfterYourHealth',
};

export const fmtDay = (day: string, locale?: string) => new Date(`${day}T00:00:00`)
  .toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
