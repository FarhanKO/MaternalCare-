import {
  Activity, BellRing, CalendarClock, ClipboardList, Pill, RefreshCw, Siren, TestTube,
  type LucideIcon,
} from 'lucide-react';
import type { Reminder } from '@/data/reminders';
import { nameIn, shownNames, type Symptom } from '@/data/symptoms';
import type { VitalAlert } from '@/data/records';
import { countdown } from '@/data/reminders';
import { dailyNote, dueNote, type CadenceKey, type Due, type Lang } from '@clinical';
import { savedName, type TFn } from '@/i18n/translate';

/**
 * Everything the bell has to say, in one ranked list.
 *
 * Built from what the dashboard has already loaded — no extra requests. The
 * ordering is the point: a blood pressure over the safe limit must not sit
 * below a reminder to drink water, so each source declares a tone and the
 * list sorts on it.
 */

export type Tone = 'critical' | 'warn' | 'info';

/** What pressing a notification should open. The page owns the handlers. */
export type NoteAction = 'sos' | 'checkin' | 'symptoms' | 'reminders' | 'prescription' | 'report';

export interface Note {
  id: string;
  tone: Tone;
  icon: LucideIcon;
  title: string;
  body: string;
  action?: NoteAction;
  /** a reading that is due: pressing the note puts it away until it comes round again */
  puts?: { key: CadenceKey; every: number }[];
  /** short right-aligned label — a time, a count */
  meta?: string;
}

const RANK: Record<Tone, number> = { critical: 0, warn: 1, info: 2 };

/** vitalModel emits emergency / critical / warning. */
const toneForVital = (level: string): Tone =>
  (level === 'emergency' || level === 'critical' ? 'critical' : 'warn');

export interface NoteSources {
  /** an SOS alert is currently open */
  sosActive: boolean;
  /** threshold breaches on her latest reading */
  vitalAlerts: VitalAlert[];
  /** symptoms carried over from a previous day, not yet confirmed today */
  pendingSymptoms: Symptom[];
  /** upcoming reminders, soonest first */
  reminders: Reminder[];
  /** what is due to be logged, without what she has already put away */
  due: Due[];
  /** taken from a prescription and not looked at yet; in her language already */
  prescription?: { title: string; body: string } | null;
  /** a test report has been read and waits for her to check it */
  report?: { title: string; body: string } | null;
}

export function buildNotes(sources: NoteSources, t: TFn, lang = 'en'): Note[] {
  // the bell renders on first paint, before any of these have loaded — a
  // missing source must degrade to "nothing to say", never to a crash that
  // takes the whole dashboard down with it
  const sosActive = sources.sosActive ?? false;
  const vitalAlerts = sources.vitalAlerts ?? [];
  const pendingSymptoms = sources.pendingSymptoms ?? [];
  const reminders = sources.reminders ?? [];
  const due = (sources.due ?? []).filter((d) => d.due);

  const notes: Note[] = [];

  if (sosActive) {
    notes.push({
      id: 'sos',
      tone: 'critical',
      icon: Siren,
      title: t('bell.yourEmergencyAlertIs'),
      body: t('bell.yourGuardiansAndYour'),
      action: 'sos',
    });
  }

  for (const [i, a] of vitalAlerts.entries()) {
    notes.push({
      id: `vital-${i}`,
      tone: toneForVital(a.level),
      icon: Activity,
      title: `${savedName(t, a.metric)}: ${a.value}`,
      body: a.message ?? t('bell.thisReadingIsOutside'),
      action: 'checkin',
    });
  }

  if (sources.prescription) {
    notes.push({ id: 'prescription', tone: 'info', icon: Pill, ...sources.prescription, action: 'prescription' });
  }
  if (sources.report) {
    notes.push({ id: 'report', tone: 'info', icon: TestTube, ...sources.report, action: 'report' });
  }

  // overdue first, then the next two coming up
  const overdue = reminders.filter((r) => countdown(r.at, t).overdue);
  const soon = reminders.filter((r) => !countdown(r.at, t).overdue).slice(0, 2);

  for (const r of overdue) {
    notes.push({
      id: `late-${r.id}`,
      tone: 'warn',
      icon: CalendarClock,
      title: savedName(t, r.title),
      body: t('bell.thisWasDueAnd'),
      action: 'reminders',
      meta: countdown(r.at, t).text,
    });
  }

  if (pendingSymptoms.length) {
    // the bell opens over anyone's shoulder, so what she said in private is only counted
    const names = shownNames(pendingSymptoms).map((n) => nameIn(n, lang));
    const more = pendingSymptoms.length - Math.min(3, names.length);
    notes.push({
      id: 'symptoms',
      tone: 'info',
      icon: RefreshCw,
      title: t('bell.areTheseStillWith'),
      body: t('bell.carriedOverFromYour', { x: [...names.slice(0, 3), ...(more > 0 ? [t('bell.more', { more })] : [])].join(', ') }),
      action: 'symptoms',
      meta: `${pendingSymptoms.length}`,
    });
  }

  /*
   * "Good to update". One line for each reading that comes round now and then,
   * saying how long it has been, and one line for all the daily ones together.
   */
  for (const d of due.filter((x) => x.every > 1)) {
    notes.push({
      id: `due-${d.key}`, tone: 'info', icon: ClipboardList, ...dueNote(d, lang as Lang), action: 'checkin', puts: [d],
    });
  }
  const daily = due.filter((x) => x.every === 1);
  if (daily.length) {
    notes.push({
      id: 'due-daily', tone: 'info', icon: ClipboardList, ...dailyNote(daily, lang as Lang), action: 'checkin', puts: daily,
      meta: `${daily.length}`,
    });
  }

  for (const r of soon) {
    notes.push({
      id: `soon-${r.id}`,
      tone: 'info',
      icon: BellRing,
      title: savedName(t, r.title),
      body: t('bell.comingUpTapTo'),
      action: 'reminders',
      meta: countdown(r.at, t).text,
    });
  }

  return notes.sort((a, b) => RANK[a.tone] - RANK[b.tone]);
}

export const TONE_STYLE: Record<Tone, { chip: string; icon: string }> = {
  critical: { chip: 'bg-rose-500/12 text-rose-700', icon: 'bg-rose-500/12 text-rose-600' },
  warn: { chip: 'bg-amber-500/15 text-amber-700', icon: 'bg-amber-500/15 text-amber-600' },
  info: { chip: 'bg-brand-500/10 text-brand-700', icon: 'bg-brand-500/12 text-brand-600' },
};
