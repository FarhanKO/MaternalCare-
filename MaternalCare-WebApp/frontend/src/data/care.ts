/** Shapes returned by the care endpoints (doctors + appointment requests). */
import type { TKey } from '@/i18n/translate';

export type DoctorStatus = 'open' | 'busy' | 'full' | 'away';

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  qualification: string;
  years: number;
  /** null until they have been rated — new is not the same as bad */
  rating: number | null;
  /** requests they have already answered, and how long they took on average */
  answered: number;
  replyHours: number | null;
  /** patients currently on their list */
  panel: number;
  capacity: number;
  openings: number;
  /** unanswered requests already sitting with them */
  queue: number;
  /** what one paid visit with them costs, in taka */
  feeBdt: number;
  /** how long that visit is; null when they have not said */
  visitMinutes: number | null;
  /** what messaging with them adds on top, and for how many days */
  chatFeeBdt: number;
  chatDays: number;
  /** 0–1 */
  load: number;
  status: DoctorStatus;
  /** false when on leave, the list is full, or the licence is not yet verified */
  bookable: boolean;
  /** an admin checks the licence before mothers can book */
  verification?: 'verified' | 'pending' | 'rejected';
  /** why an admin could not verify — only on the clinician's own record */
  rejectionNote?: string | null;
  /* present only on the clinician's own record (GET /me/doctor) */
  email?: string | null;
  phone?: string | null;
  licenseNo?: string | null;
  licenseCountry?: string;
  licenseCouncil?: string | null;
  licenseExpiresOn?: string | null;
  register?: DoctorRegister | null;
  registerCheck?: RegisterCheck | null;
  /** a new name, specialty or years that an admin has not accepted yet; `refused` says why not */
  proposed?: { name?: string; specialty?: string; years?: number; refused?: string } | null;
  /** false while the charges are the ones worked out for them */
  feesSet?: boolean;
  degrees?: DoctorDegree[];
  proofs?: DoctorProof[];
  /** accepting new patients */
  available?: boolean;
}

/* ------------------------------------------- checking a clinician */

/** What similar doctors charge; `peers` is null while too few have set a price. */
export interface FeeHint {
  /** what we would charge for them: one visit, or a month of messaging */
  start: number;
  peers: {
    who: 'like-you' | 'specialty'; anyTime: boolean; doctors: number;
    usual: { low: number; high: number };
  } | null;
}

/** How a country's register is asked: by us, by a person, or by letter. */
export type RegisterWay = 'auto' | 'manual' | 'letter';
export interface RegisterOption { code: string; country: string; council: string | null; label: string; example: string; check: RegisterWay }
export interface DoctorRegister { country: string; council: string | null; label: string; url: string | null; check: RegisterWay; search: string | null }

export interface RegisterCheck {
  at: string;
  result: 'match' | 'other-name' | 'not-found' | 'inactive' | 'bad-number' | 'by-hand' | 'unavailable';
  says: string;
  found?: { name: string; credential: string | null; specialties: string[]; licences: string[] };
}

export type DegreeLevel = 'basic' | 'diploma' | 'doctorate' | 'fellowship' | 'other';
export type ProofKind = 'certificate' | 'business-card' | 'licence-card' | 'id-card' | 'selfie';
export interface DoctorProof { id: string; kind: ProofKind; mime: string; size: number; uploadedAt: string; url: string }
export interface DoctorDegree {
  id: string; title: string; institution: string | null; level: DegreeLevel;
  status: 'claimed' | 'confirmed' | 'refused';
  /** where an admin saw it, or why it was refused */
  note: string | null;
  file: DoctorProof | null;
  /* admins only */
  warning?: string | null;
  source?: { name: string; url: string } | null;
}

export interface RankedDoctor extends Doctor {
  /** 0 = right specialty and free, 1 = free but different specialty, 2 = cannot take her */
  tier: 0 | 1 | 2;
  relevant: boolean;
  score: number;
  breakdown: { qualification: number; availability: number; rating: number; response: number };
  /** plain-language why, shown on the card */
  reasons: string[];
}

export type AppointmentStatus =
  | 'requested' | 'accepted' | 'declined' | 'cancelled' | 'completed';

export interface Appointment {
  id: string;
  doctorId: string;
  doctorName: string;
  /**
   * Who the appointment is for. The server has always sent it; the type
   * omitted it because until now only the mother's side read this shape, and
   * there the patient is always herself. The clinic diary needs it to name
   * the person in each slot.
   */
  patientId?: string;
  /** whether this clinician has an account here to start a video call from */
  doctorCanCall?: boolean;
  specialty: string;
  qualification: string;
  date: string;
  time: string;
  reason: string;
  status: AppointmentStatus;
  /** the doctor's message when they answered */
  note?: string;
  requestedAt?: string;
  respondedAt?: string;
  /** why it was cancelled, and by whom — absent unless it was */
  cancellation?: {
    by: 'mother' | 'doctor';
    reason: string;
    reasonLabel: string;
    note?: string;
    at: string;
  };
  /** how many times it has been moved, and the slot it last came from */
  moves: number;
  movedFrom?: string;
  /** how many unanswered requests sit ahead of hers */
  queuePosition: number;
  waitingDays: number;
  /** present only on appointments bought outright from the booking page */
  payment?: Payment;
  plan?: Plan;
  /** how long the visit she paid for is, when the clinician said */
  visitMinutes?: number;
  /** the day her messaging runs out, on a chat plan */
  chatUntil?: string;
}

export type PayMethod = 'bkash' | 'nagad' | 'card';

/** The consultation alone, or the consultation plus some days of messaging. */
export type Plan = 'visit' | 'visit-plus-chat';

/** What a message carries. Only a clinician may send 'call-link'. */
export type MessageKind = 'text' | 'image' | 'call-request' | 'call-link';

export interface Payment {
  /** what she pays, with any plan discount already off */
  feeBdt: number;
  discountBdt?: number;
  method: PayMethod;
  /** the reference the clinic can be asked about */
  reference: string;
  paidAt: string;
}

export const PAY_METHODS: { key: PayMethod; label: string; tint: string }[] = [
  { key: 'bkash', label: 'bKash', tint: '#e2136e' },
  { key: 'nagad', label: 'Nagad', tint: '#ec1c24' },
  { key: 'card', label: 'Card', tint: '#3f66f0' },
];

/** Taka, grouped the way a Bangladeshi clinic writes a fee. */
export const taka = (n: number) => `৳${n.toLocaleString('en-BD')}`;

export interface SlotOffer { date: string; time: string }

/* ------------------------------------------------------------- messaging */

export interface Message {
  id: string;
  doctorId: string;
  patientId: string;
  sender: 'mother' | 'doctor';
  body: string;
  sentAt: string;
  /** true once the other side has opened the thread */
  read: boolean;
  kind: MessageKind;
  /** path on the API host where a sent photograph lives */
  imageUrl?: string;
}

/** A doctor the mother is entitled to write to. */
export interface CareTeamMember {
  doctorId: string;
  doctorName: string;
  specialty: string;
  qualification: string;
  unread: number;
  /** true while a paid month of messaging with them is still running */
  chatOpen?: boolean;
  chatUntil?: string;
  /** false once the visit and the message days are over: she can read, and no longer write */
  careOpen?: boolean;
}

export interface MotherThread {
  doctorId: string;
  doctorName: string;
  specialty: string;
  qualification: string;
  lastMessage: Message | null;
  total: number;
  unread: number;
}

/** A confirmed visit about to start, for the clinician's meeting-link nudge. */
export interface UpcomingVisit {
  id: string;
  patientId: string;
  patientName: string;
  date: string;
  time: string;
  reason: string;
  /** 'YYYY-MM-DDTHH:mm' in clinic-local time */
  startsAt: string;
}

export interface DoctorThread {
  patientId: string;
  patientName: string;
  lastMessage: Message | null;
  total: number;
  unread: number;
}

/* --------------------------------------------- prescriptions & reports */

export type DocumentKind = 'prescription' | 'report';

export interface CareDocument {
  id: string;
  patientId: string;
  kind: DocumentKind;
  title: string;
  note?: string;
  originalName?: string;
  mime: string;
  size: number;
  /** the date the document is about, not when it was uploaded */
  takenOn: string;
  uploadedAt: string;
  uploadedBy: string;
  /** set when this document is the card evidencing a vaccination dose */
  vaccinationId?: string;
  /** path on the API host where the bytes live */
  url: string;
  /**
   * Whether the file behind this row is still on the server. False means the
   * metadata outlived the bytes — the row is real, the photograph is not.
   */
  available?: boolean;
}

export const DOC_META: Record<DocumentKind, { label: TKey; plural: TKey; hint: TKey }> = {
  prescription: {
    label: 'care.prescription', plural: 'care.prescriptions',
    hint: 'care.whatYouWerePrescribed',
  },
  report: {
    label: 'care.report', plural: 'care.reports',
    hint: 'care.bloodWorkScansAnd',
  },
};

export interface DayGroup { day: string; label: string; items: CareDocument[] }
export interface MonthGroup { key: string; label: string; days: DayGroup[]; count: number }
export interface YearGroup { year: string; months: MonthGroup[]; count: number }

/**
 * Group documents into year → month → day, newest first at every level.
 * This is how a paper file reads, and it is the only way a long history
 * stays navigable.
 */
export function groupByDate(docs: CareDocument[], locale = 'en-GB'): YearGroup[] {
  const years = new Map<string, Map<string, Map<string, CareDocument[]>>>();

  for (const d of [...docs].sort((a, b) => b.takenOn.localeCompare(a.takenOn))) {
    const [y, m] = d.takenOn.split('-');
    if (!years.has(y)) years.set(y, new Map());
    const months = years.get(y)!;
    if (!months.has(m)) months.set(m, new Map());
    const days = months.get(m)!;
    if (!days.has(d.takenOn)) days.set(d.takenOn, []);
    days.get(d.takenOn)!.push(d);
  }

  return [...years.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([year, months]) => {
      const monthGroups: MonthGroup[] = [...months.entries()]
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([m, days]) => {
          const dayGroups: DayGroup[] = [...days.entries()]
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([day, items]) => ({ day, label: prettyDate(day, locale), items }));
          return {
            key: `${year}-${m}`,
            label: new Date(Number(year), Number(m) - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
            days: dayGroups,
            count: dayGroups.reduce((n, g) => n + g.items.length, 0),
          };
        });
      return {
        year,
        months: monthGroups,
        count: monthGroups.reduce((n, g) => n + g.count, 0),
      };
    });
}

const SIZE_UNITS = ['bytes', 'KB', 'MB'] as const;
export function prettySize(bytes: number) {
  if (!bytes) return '0 bytes';
  const i = Math.min(SIZE_UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${Number.parseFloat((bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1))} ${SIZE_UNITS[i]}`;
}

/** "09:14" today, "Tue 09:14" this week, "12 Aug" beyond that. */
export function messageStamp(isoTs: string, locale?: string) {
  const d = new Date(isoTs);
  const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const ageDays = (Date.now() - d.getTime()) / 86400000;
  if (d.toDateString() === new Date().toDateString()) return time;
  if (ageDays < 7) return `${d.toLocaleDateString(locale, { weekday: 'short' })} ${time}`;
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

/** Thrown by the client when the server refuses a request it can explain. */
export class RequestRefused extends Error {
  code: 'SLOT_TAKEN' | 'NOT_BOOKABLE' | 'PRICE_CHANGED';
  alternatives: SlotOffer[];
  constructor(message: string, code: RequestRefused['code'], alternatives: SlotOffer[] = []) {
    super(message);
    this.code = code;
    this.alternatives = alternatives;
  }
}

export const STATUS_META: Record<DoctorStatus, { label: TKey; tint: string; ring: string }> = {
  open: { label: 'care.takingPatients', tint: '#2fbf9b', ring: 'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25' },
  busy: { label: 'care.nearlyFull', tint: '#f6b93b', ring: 'bg-amber-500/12 text-amber-700 ring-amber-500/25' },
  full: { label: 'care.listFull', tint: '#e5484d', ring: 'bg-rose-500/12 text-rose-700 ring-rose-500/25' },
  away: { label: 'care.onLeave', tint: '#9aa3ba', ring: 'bg-ink/8 text-ink-muted ring-ink/15' },
};

export const APPT_META: Record<AppointmentStatus, { label: TKey; ring: string }> = {
  requested: { label: 'care.waitingForAnAnswer', ring: 'bg-amber-500/12 text-amber-700 ring-amber-500/25' },
  accepted: { label: 'care.confirmed', ring: 'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25' },
  declined: { label: 'care.declined', ring: 'bg-rose-500/12 text-rose-700 ring-rose-500/25' },
  cancelled: { label: 'care.cancelled', ring: 'bg-ink/8 text-ink-muted ring-ink/15' },
  completed: { label: 'care.seen', ring: 'bg-brand-500/10 text-brand-700 ring-brand-500/20' },
};

/** "Tue 18 Aug" from an ISO date, without pulling in a date library. */
export function prettyDate(iso: string, locale?: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale, {
    weekday: 'short', day: 'numeric', month: 'short',
  });
}

/** Server slots are 24h ("14:40"); legacy seed rows are already "02:40 PM". */
export function prettyTime(t: string) {
  if (!/^\d{2}:\d{2}$/.test(t)) return t;
  const [h, m] = t.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}


/* ------------------------------------------- rescheduling & endings */

/** One move an appointment has been through. */
export interface AppointmentChange {
  id: string;
  movedBy: 'mother' | 'doctor';
  from: { date: string; time: string | null };
  to: { date: string; time: string | null };
  reason?: string;
  at: string;
}

/** A reason offered for cancelling or for ending the arrangement. */
export interface CareReason {
  key: string;
  label: string;
  hint?: string;
}

/** Ending the arrangement between a mother and a clinician. */
export interface CareEnding {
  id: string;
  userId: string;
  doctorId: string;
  patientName?: string;
  doctorName?: string;
  endedBy: 'mother' | 'doctor';
  reason: string;
  reasonLabel: string;
  note?: string;
  at: string;
  resumedAt: string | null;
  /** false once the pair have started again */
  active: boolean;
  /** returned on the ending itself: what it took down with it */
  cancelledAppointments?: number;
  chatClosed?: number;
}

/** What a clinician sees about why patients have left them. */
export interface CareEndingSummary {
  endings: CareEnding[];
  leftByPatients: number;
  endedByYou: number;
  topReasons: { label: string; count: number }[];
}
