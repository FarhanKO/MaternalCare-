import type { TFn, TKey } from '@/i18n/translate';

export type ReminderKind = 'medicine' | 'doctor' | 'test' | 'exercise' | 'vaccination';

export interface Reminder {
  id: string;
  kind: ReminderKind;
  title: string;
  note?: string;
  /** ISO timestamp of when it is due */
  at: string;
  /** how often it comes round again, when it does */
  repeat?: 'daily' | 'weekly' | 'once';
  /** set when a clinician put this on her schedule rather than she did */
  assignedBy?: string;
  /** that clinician's id; set by the server, never sent by the client */
  assignedDoctorId?: string;
  /**
   * From the server: a clinician assigned it and is still caring for her, so
   * only they can remove it. Once that care ends it is hers to remove.
   */
  locked?: boolean;
  /** clinician view only: this clinician assigned it, so may remove it */
  mine?: boolean;
  /** when she last pressed "Taken" or "Done" on its notification */
  doneAt?: string;
  /** shared by every day of one multi-day reminder (chosen days or a date range) */
  seriesId?: string;
}

/**
 * May she delete it herself? Her own always; a clinician's only once the
 * server says it is no longer locked. Unknown (an older cached copy) counts
 * as locked, so the button never offers something the server will refuse.
 */
export const canRemoveOwn = (r: Reminder) => !r.assignedBy || r.locked === false;

export const KIND_LABEL: Record<ReminderKind, TKey> = {
  medicine: 'reminders.medicine',
  doctor: 'reminders.doctorAppointment',
  test: 'reminders.test',
  exercise: 'reminders.exercise',
  vaccination: 'reminders.vaccination2',
};

export const KIND_SHORT: Record<ReminderKind, TKey> = {
  medicine: 'reminders.medicine',
  doctor: 'reminders.doctor',
  test: 'reminders.test',
  exercise: 'reminders.exercise',
  vaccination: 'reminders.vaccine',
};

export const KIND_COLOR: Record<ReminderKind, string> = {
  medicine: '#8b7bf3',
  doctor: '#3f66f0',
  test: '#22b8c4',
  exercise: '#2fbf9b',
  vaccination: '#f6b93b',
};

/** The order the groups read in — soonest-acting first. */
export const KIND_ORDER: ReminderKind[] = ['doctor', 'test', 'medicine', 'exercise', 'vaccination'];

/**
 * What the quick-add offers for each kind.
 *
 * These are suggestions she picks from, not entries written on her behalf —
 * nothing here reaches the database until she taps one.
 */
export const KIND_SUGGESTIONS: Record<ReminderKind, string[]> = {
  medicine: ['Prenatal vitamin', 'Iron tablet', 'Folic acid', 'Calcium'],
  doctor: ['Doctor check-up', 'Growth scan', 'Consultant review', 'Anti-D injection'],
  test: ['Glucose screening', 'Blood test', 'Urine sample', 'Ultrasound'],
  exercise: ['Prenatal yoga', 'Walk 20 minutes', 'Pelvic floor exercises', 'Swimming'],
  vaccination: ['Whooping cough (Tdap)', 'Flu vaccine', 'Anti-D injection', 'COVID booster'],
};

/*
 * seedReminders() used to live here.
 *
 * It returned eight reminders — a prenatal vitamin, an iron tablet, calcium,
 * a growth ultrasound noted "Dr. Lena Ortiz · Room 204", a glucose screening,
 * prenatal yoga, a walk and a whooping cough dose — and the dashboard hook did
 * two things with them. It showed them while the real list loaded, and if the
 * real list came back empty it WROTE all eight to her account through the API.
 *
 * Every one of them describes a pregnancy. Twenty-four such rows were found
 * on three accounts that had none: a woman planning a pregnancy had been given
 * a whooping cough date, which is administered between weeks 27 and 36 of one,
 * and the mother of a two-and-a-half-year-old had a growth ultrasound booked
 * in a room number that does not exist.
 *
 * A reminder is a promise that something is scheduled. Her schedule starts
 * empty and fills with what she or her clinician actually put in it.
 */

const pad2 = (n: number) => String(n).padStart(2, '0');

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear()
  && a.getMonth() === b.getMonth()
  && a.getDate() === b.getDate();

export function formatTime(d: Date) {
  const h = d.getHours();
  return `${h % 12 === 0 ? 12 : h % 12}:${pad2(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

export function formatDay(d: Date, locale?: string) {
  return d.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** How long until it is due, in the coarsest unit that still reads naturally. */
export function countdown(at: string, t: TFn, now = new Date()) {
  const ms = new Date(at).getTime() - now.getTime();
  if (ms < -60_000) return { text: t('reminders.overdue'), overdue: true, ms };
  if (ms < 60_000) return { text: t('reminders.now'), overdue: false, ms };

  const mins = Math.round(ms / 60_000);
  if (mins < 60) return { text: t('reminders.inMin', { mins }), overdue: false, ms };

  const hours = Math.round(mins / 60);
  if (hours < 24) return { text: t('reminders.inHour', { hours, x: hours === 1 ? '' : 's' }), overdue: false, ms };

  const days = Math.round(hours / 24);
  if (days < 7) return { text: t('reminders.inDay', { days, x: days === 1 ? '' : 's' }), overdue: false, ms };

  const weeks = Math.round(days / 7);
  return { text: t('reminders.inWeek', { weeks, x: weeks === 1 ? '' : 's' }), overdue: false, ms };
}

const bySoonest = (a: Reminder, b: Reminder) =>
  new Date(a.at).getTime() - new Date(b.at).getTime();

/**
 * What is still ahead, soonest first.
 *
 * An hour of grace, so something that has only just passed stays visible
 * rather than vanishing from her list at the moment she looks for it.
 */
export function upcoming(list: Reminder[], now = new Date()) {
  const cutoff = now.getTime() - 60 * 60 * 1000;
  return list.filter((r) => new Date(r.at).getTime() >= cutoff).sort(bySoonest);
}

export { startOfDay };

/* ---------------------------------------------------------------- series */

/** A new id for the days of one multi-day reminder. */
export const newSeriesId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** The most days one reminder may be set for — matches the server. */
export const SERIES_MAX = 120;

/** What a list row shows: a single reminder, or a series folded into its next day. */
export interface ReminderEntry extends Reminder {
  series?: {
    /** days still ahead, this one included */
    count: number;
    lastAt: string;
    ids: string[];
  };
}

/**
 * Fold every series into one row — its soonest day ahead — so ten days of
 * an iron tablet read as one entry, not ten. `list` should already be the
 * upcoming list, soonest first.
 */
export function collapseSeries(list: Reminder[]): ReminderEntry[] {
  const out: ReminderEntry[] = [];
  const bySeries = new Map<string, ReminderEntry>();
  for (const r of list) {
    if (!r.seriesId) { out.push(r); continue; }
    const seen = bySeries.get(r.seriesId);
    if (seen && seen.series) {
      seen.series.count += 1;
      seen.series.ids.push(r.id);
      if (r.at > seen.series.lastAt) seen.series.lastAt = r.at;
      continue;
    }
    const entry: ReminderEntry = { ...r, series: { count: 1, lastAt: r.at, ids: [r.id] } };
    bySeries.set(r.seriesId, entry);
    out.push(entry);
  }
  return out;
}

/** "12 days · until 3 Jan", or null for a single reminder. */
export function seriesLabel(e: ReminderEntry, t: TFn, locale: string) {
  if (!e.series || e.series.count < 2) return null;
  const last = new Date(e.series.lastAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  return t('reminders.daysUntil', { n: e.series.count, last });
}

/** Every day from `start` to `end` inclusive whose weekday (0 = Sun) is in `weekdays`. */
export function daysInRange(start: Date, end: Date, weekdays: Set<number>) {
  const out: Date[] = [];
  const from = startOfDay(start <= end ? start : end);
  const to = startOfDay(start <= end ? end : start);
  for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
    if (weekdays.has(d.getDay())) out.push(new Date(d));
    if (out.length > SERIES_MAX) break;
  }
  return out;
}
