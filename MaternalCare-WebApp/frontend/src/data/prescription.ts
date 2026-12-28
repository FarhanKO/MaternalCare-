import { KIND_ORDER, type ReminderKind } from '@/data/reminders';

/** One line as AI read it off the paper, for her to check. */
export interface ReadItem {
  kind: ReminderKind;
  name: string;
  note: string;
  /** "08:00" */
  times: string[];
  /** 1 every day, 2 every other day, 7 once a week */
  every: number;
  /** days that are left; null when the paper does not say, or the course is over */
  days: number | null;
  ongoing: boolean;
  asNeeded: boolean;
  /** for a test, a vaccine or a visit */
  date: string | null;
  /** its days, or its date, have passed */
  ended: boolean;
  /** she already has a reminder with this name */
  already: boolean;
  /** hard to read on the paper */
  unclear: boolean;
}

export type ReadingName = 'bloodPressure' | 'weightKg' | 'temperatureC' | 'pulse' | 'haemoglobin' | 'bloodSugar';
export interface PaperReading { name: ReadingName; value: string }

export interface ReadPrescription {
  /** the date on the paper, when there is one */
  writtenOn: string | null;
  items: ReadItem[];
  /** `profile`: it also goes to her health conditions */
  conditions: { name: string; profile: boolean }[];
  complaints: string[];
  readings: PaperReading[];
}

/** What she left on the list. */
export interface TakenItem extends Omit<ReadItem, 'ended' | 'already' | 'unclear'> { remind: boolean }
export interface Taken {
  items: TakenItem[];
  conditions: string[];
  complaints: string[];
  readings: PaperReading[];
  /** from the server: the ones that were new on her profile */
  addedConditions?: string[];
}

/**
 *   ok           it can be read
 *   consent      she has not been asked, or said no
 *   plan         not on her plan
 *   limit        this month's are used
 *   age | quiet | off   nothing is offered
 *   nothing | too-long | unavailable   what became of one paper
 */
export type RxStatus = 'ok' | 'consent' | 'plan' | 'limit' | 'age' | 'quiet' | 'off' | 'nothing' | 'too-long' | 'unavailable';

export interface TakenPaper {
  documentId: string;
  title: string;
  takenOn: string;
  confirmedAt: string;
  /** how many of its lines have a reminder */
  reminders: number;
  taken: Taken;
}
export interface RxState { status: RxStatus; left: number; waiting: TakenPaper[] }

/** A line while she is checking it. */
export interface DraftItem extends ReadItem { key: number; remind: boolean }

export const isDaily = (kind: ReminderKind) => kind === 'medicine' || kind === 'exercise';

/**
 * The list she starts from. A reminder is on only when the paper says when and
 * for how long; what was hard to read, is over, or is only "if needed" waits
 * for her to turn it on.
 */
export function draftOf(read: ReadPrescription): DraftItem[] {
  return read.items
    .map((i, key) => {
      const times = i.times.length ? i.times : isDaily(i.kind) ? (i.kind === 'exercise' ? ['17:00'] : []) : ['10:00'];
      const known = isDaily(i.kind) ? times.length > 0 && Boolean(i.days || i.ongoing) : Boolean(i.date);
      return { ...i, times, key, remind: known && !i.asNeeded && !i.ended && !i.already && !i.unclear };
    })
    .sort((a, b) => KIND_ORDER_RX.indexOf(a.kind) - KIND_ORDER_RX.indexOf(b.kind));
}
/** Medicines first here: they are what a prescription is mostly about. */
const KIND_ORDER_RX: ReminderKind[] = ['medicine', ...KIND_ORDER.filter((k) => k !== 'medicine')];

export type Missing = 'name' | 'time' | 'days' | 'date' | 'past';

/** What still has to be filled in before this line can be saved. */
export function missingIn(i: DraftItem): Missing | null {
  if (!i.name.trim()) return 'name';
  if (!i.remind) return null;
  if (!i.times.length) return 'time';
  if (isDaily(i.kind)) return i.days || i.ongoing ? null : 'days';
  if (!i.date) return 'date';
  return new Date(`${i.date}T${i.times[0]}`).getTime() <= Date.now() ? 'past' : null;
}

export const PRESCRIPTION_SAVED = 'prescription-saved';
