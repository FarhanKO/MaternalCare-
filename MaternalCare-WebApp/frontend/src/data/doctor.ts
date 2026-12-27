import type { CareDocument } from '@/data/care';
import type { Intensity } from '@/data/symptoms';
import type { Level } from '@clinical';

/** `unknown`: no recent blood pressure, so she cannot be called low risk. */
export type RiskLevel = 'low' | 'moderate' | 'high' | 'unknown';

export interface Patient {
  id: string;
  name: string;
  /** null when she has not given it */
  age: number | null;
  /** gestational week; null when there is no pregnancy date */
  week: number | null;
  /** her life stage — three of the four are not a pregnancy */
  stage?: 'pregnant' | 'new-mother' | 'parent' | 'planning' | 'loss' | 'general';
  /** her expected delivery date; null unless she is pregnant now */
  due?: { date: string | null; byDoctor: boolean; doctor: string | null; own: string | null } | null;
  risk: RiskLevel;
  /** how fast something on her record needs a clinician */
  urgency?: Level;
  urgencyLabel?: string;
  bloodGroup: string;
  lastVisit: string;
  nextVisit: string;
  /** most recent blood pressure reading; null until she logs one */
  bp: { sys: number; dia: number } | null;
  /** flags raised by the mother's own logging */
  flags: string[];
  /** the same findings with how fast each needs someone and when she logged it */
  concerns?: { title: string; urgency: Level; when: string | null }[];
  conditions: string[];
  /** as she told the questionnaire; null when none recorded */
  allergies: string | null;
  /** her questionnaire answers for her stage — obstetric history, mood, the child */
  history: { id: string; label: string; value: string; tone: 'neutral' | 'info' | 'warn' }[];
  /** wellbeing score carried over from her dashboard */
  score: number;
  /** systolic trend across recent visits — drawn as a sparkline */
  trend: number[];
}

/* ------------------------------------------------- her record, day by day */

export type TimelineShow = 'all' | 'symptoms' | 'files' | 'readings' | 'care';

/** One day on her roadmap. Only what happened that day is present. */
export interface TimelineDay {
  date: string;
  /** pregnancy week on that day; null outside of one */
  week: number | null;
  symptoms?: { name: string; intensity: Intensity; dayNumber: number; child: string | null }[];
  readings?: {
    systolic: number | null; diastolic: number | null; sugar: number | null;
    weightKg: number | null; tempC: number | null; fetalBpm: number | null;
    /** which of them are outside their safe range */
    outside: string[];
  }[];
  logs?: { mood: string | null; kicks: number | null; waterLitres: number | null; sleepHours: number | null }[];
  childLogs?: {
    child: string; feeds: number | null; wetNappies: number | null; sleepHours: number | null;
    tempC: number | null; mood: string | null; note: string | null;
  }[];
  growth?: { child: string; weightKg: number | null; heightCm: number | null; headCm: number | null }[];
  milestones?: { child: string; title: string }[];
  files?: CareDocument[];
  photos?: { id: string; url: string; from: 'mother' | 'doctor'; caption: string; at: string }[];
  visits?: { id: string; time: string | null; reason: string; status: 'accepted' | 'completed' | 'cancelled'; note: string; doctor: string }[];
  calls?: { id: string; kind: 'video' | 'audio'; status: string; at: string; seconds: number | null; summary: string | null }[];
  care?: { id: string; kind: string; title: string; note: string; repeat: 'once' | 'daily' | 'weekly'; by: string; at: string }[];
  vaccines?: { name: string; dose: string; child: string | null }[];
  sos?: { at: string; status: 'active' | 'safe' | 'cancelled' }[];
}

export interface TimelineOverview {
  since: string | null;
  counts: { symptomDays: number; files: number; visits: number; calls: number };
  symptoms: { name: string; days: number; last: string; worst: Intensity }[];
  bloodPressure: { date: string; systolic: number; diastolic: number }[];
}

export interface Timeline {
  days: TimelineDay[];
  /** pass as `before` for the page after this one; null at the start of her record */
  next: string | null;
  /** on the first page only */
  overview: TimelineOverview | null;
}

export const RISK_META: Record<RiskLevel, { label: string; color: string; ring: string }> = {
  low: { label: 'Low', color: '#2fbf9b', ring: 'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25' },
  moderate: { label: 'Moderate', color: '#f6b93b', ring: 'bg-amber-500/12 text-amber-700 ring-amber-500/25' },
  high: { label: 'High', color: '#e5484d', ring: 'bg-rose-500/12 text-rose-700 ring-rose-500/25' },
  unknown: { label: 'Not known', color: '#8a93a8', ring: 'bg-ink/[0.06] text-ink-soft ring-ink/10' },
};

/*
 * The clinician screens used to import three fixtures from here: PATIENTS,
 * TODAY_SLOTS and ALERTS — six invented women with gestational weeks, risk
 * levels and blood pressures, a day of appointments, and four open alerts.
 * They were rendered to every clinician whose real data was empty, with
 * nothing on screen saying they were placeholders.
 *
 * The types remain, because the real data is shaped the same. The fixtures
 * are gone; Doctor.tsx derives all three from the caseload and the
 * appointments table.
 */
export interface Slot {
  id: string;
  time: string;
  patient: string;
  reason: string;
  kind: 'scan' | 'checkup' | 'result' | 'urgent';
  done?: boolean;
}

export const KIND_META: Record<Slot['kind'], { label: string; color: string }> = {
  scan: { label: 'Scan', color: '#3f66f0' },
  checkup: { label: 'Check-up', color: '#22b8c4' },
  result: { label: 'Results', color: '#8b7bf3' },
  urgent: { label: 'Urgent', color: '#e5484d' },
};

export interface Alert {
  id: string;
  patientId: string;
  patient: string;
  title: string;
  detail: string;
  /** emergency: now. today: a clinician today. watch: at the next chance */
  severity: 'emergency' | 'today' | 'watch';
  ago: string;
}

/*
 * Four practice-analytics fixtures lived here and have been deleted:
 *
 *   CLINIC_WEEK      61 appointments seen against 69 booked across Mon–Sat.
 *                    The database held fourteen appointments in total.
 *   TRIMESTER_SPLIT  9 / 17 / 12 — thirty-eight pregnancies, against six.
 *   SCREENING        completion rates of 82%, 94%, 68%, 100% and 76% for an
 *                    anomaly scan, a glucose screening and three others the
 *                    application has never recorded anywhere.
 *   OUTCOMES         a hundred and twenty term and fourteen preterm births
 *                    over six months. There is no births table. There never
 *                    was one.
 *
 * The first three are now computed per clinician in models/analyticsModel.js
 * and served from GET /api/analytics. The fourth cannot be computed from
 * anything this application stores, so the chart was removed rather than
 * estimated — invented birth outcomes on a clinician's screen are worse than
 * an empty panel, not better.
 */

export const STAGE_WORD: Record<string, string> = {
  'new-mother': 'New mother',
  parent: 'Parent',
  planning: 'Planning',
  loss: 'After a loss',
  general: 'General',
};

/** "week 29", "Parent", or "Pregnant · no dates yet" — never an invented week. */
export function stageLine(p: Pick<Patient, 'week' | 'stage'>): string {
  if (p.week != null) return `week ${p.week}`;
  if (!p.stage || p.stage === 'pregnant') return 'Pregnant · no dates yet';
  return STAGE_WORD[p.stage] ?? p.stage;
}

/** "28 yrs", or nothing when she has not said. */
export function ageLine(p: Pick<Patient, 'age'>): string {
  return p.age != null ? `${p.age} yrs` : '';
}

/** "120/80", or "No readings yet" — the fallback 118/76 read as a real reading. */
export function bpLine(p: Pick<Patient, 'bp'>): string {
  return p.bp ? `${p.bp.sys}/${p.bp.dia}` : 'No readings yet';
}

/** Parts joined with " · ", leaving out the empty ones. */
export const joinParts = (...parts: (string | null | undefined | false)[]) =>
  parts.filter(Boolean).join(' · ');
