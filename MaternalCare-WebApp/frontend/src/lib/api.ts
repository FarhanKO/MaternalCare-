/**
 * API client — talks to the Express MVC backend (routes/api.js).
 * The React app is a View layer; all persistence and domain rules live in
 * the server's Model layer.
 */
import type { Symptom } from '@/data/symptoms';
import type { Reminder } from '@/data/reminders';
import type { Patient, Timeline, TimelineShow } from '@/data/doctor';
import {
  RequestRefused, type Appointment, type AppointmentChange, type CareDocument,
  type CareEnding, type CareEndingSummary, type CareReason, type CareTeamMember,
  type DocumentKind, type Doctor, type DoctorThread, type Message, type MotherThread,
  type MessageKind, type PayMethod, type Plan, type RankedDoctor, type SlotOffer,
  type UpcomingVisit, type DegreeLevel, type DoctorDegree, type DoctorProof, type ProofKind, type RegisterOption, type FeeHint,
} from '@/data/care';
import type { Guardian, SosAlert } from '@/data/sos';
import type {
  AuthUser, CarePlan, ChildLogState, ChildState, DailyLogState, FetalSizePoint,
  Milestone, Pregnancy, ReportGroup, ReportReason,
  RiskView, ServerPost, ServerProfile, SignedInDevice, Vaccination, VaccinationStats, VitalAlert,
  VitalReading, WeightGain,
} from '@/data/records';
import {
  isNative, platform, serverUrl, sessionToken, setSessionToken,
} from '@/lib/native';
import { forgetPanels } from '@/lib/panels';
import type { ReportConfirm, ReportState, ReportTaken } from '@/data/reportReading';
import type { ReadPrescription, RxState, RxStatus, Taken, TakenPaper } from '@/data/prescription';
import type { VaccineAdvice, VaccinePlan } from '@/data/vaccines';
import type { ExerciseAi, ExercisePlan } from '@/data/exercise';

/*
 * Where the API is.
 *
 * In development the client is on :5173 and the API on :3000, so it needs the
 * whole address. In a build they are one origin — the Express process serves
 * this bundle — so a relative '/api' is correct and, unlike a baked-in host,
 * cannot be wrong for whatever domain it ends up deployed on.
 *
 * VITE_API_URL still overrides both, for a split deployment.
 *
 * Inside the app there is no "same origin" to fall back on — the page came
 * from the phone — so the address is whatever lib/native holds: the compiled
 * default, or what was typed on the sign-in screen. Asked each time rather
 * than read once, because it can change while the app is open.
 */
const WEB_BASE = import.meta.env.VITE_API_URL
  ?? (import.meta.env.DEV ? 'http://localhost:3000/api' : '/api');

const base = () => (isNative ? serverUrl() ?? '' : WEB_BASE);

/** Absolute URL for a document's bytes — the API host is a different origin in dev. */
export const fileUrl = (path: string) => `${base().replace(/\/api$/, '')}${path}`;

/** The app has no server address yet — the sign-in screen asks for one. */
export class NoServer extends Error {
  constructor() {
    super('Enter the address of your MaternalCare+ server to continue');
    this.name = 'NoServer';
  }
}

/**
 * One fetch for every call, so the two ways of being signed in live in one
 * place. A browser sends the session cookie (`credentials: 'include'` — the
 * API is a different origin from the dev server, and without it the browser
 * neither sends the cookie nor stores the one the login response sets).
 * The app sends its bearer token instead, names itself in X-Client, and
 * sends no cookie at all — the server would not read one from it anyway.
 */
export function send(path: string, init: RequestInit = {}): Promise<Response> {
  /*
   * A button pressed twice sends once: the second press waits for the first
   * one's answer. Not for a glass of water, where twice means two glasses.
   */
  const method = (init.method ?? 'GET').toUpperCase();
  if (method === 'GET' || path === '/daily-log/quick' || (init.body != null && typeof init.body !== 'string')) return sendNow(path, init);
  const key = `${method} ${path} ${init.body ?? ''}`;
  let first = onItsWay.get(key);
  if (!first) {
    first = sendNow(path, init).finally(() => onItsWay.delete(key));
    onItsWay.set(key, first);
  }
  // an answer can be read once, so each press reads its own copy
  return first.then((res) => res.clone());
}

const onItsWay = new Map<string, Promise<Response>>();

async function sendNow(path: string, init: RequestInit): Promise<Response> {
  if (isNative && !serverUrl()) throw new NoServer();
  const headers = new Headers(init.headers);
  if (isNative) {
    headers.set('X-Client', platform);
    const token = sessionToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(`${base()}${path}`, {
    ...init,
    headers,
    credentials: isNative ? 'omit' : 'include',
  });
}

/** Raised on any 401 — the session is missing or has expired. */
export class NotSignedIn extends Error {
  constructor() {
    super('Please sign in');
    this.name = 'NotSignedIn';
  }
}

/**
 * The server could not be reached at all — it is not running, the machine is
 * offline, or something between here and there dropped the connection.
 *
 * fetch() rejects with a bare "TypeError: Failed to fetch" for every one of
 * those. That is the browser narrating its own internals, and it tells the
 * person reading it nothing they can act on. This carries a sentence that does.
 */
export class ServerUnreachable extends Error {
  constructor() {
    super('Cannot reach the MaternalCare+ server. Check that it is running, then try again.');
    this.name = 'ServerUnreachable';
  }
}

/** An error the server blamed on one named answer. */
export class FieldError extends Error {
  field?: string;

  /** what kind of refusal, where a screen answers one differently */
  code?: string;

  constructor(message: string, field?: string, code?: string) {
    super(message);
    this.name = 'FieldError';
    this.field = field;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await send(path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers as Record<string, string> | undefined) },
    });
  } catch (err) {
    if (err instanceof NoServer) throw err;
    /*
     * fetch rejects only when the request never completed — nothing
     * listening, no network, connection dropped mid-flight. Every HTTP
     * status resolves, 500 included. So reaching here always means "could
     * not reach it", never "it answered and said no".
     */
    throw new ServerUnreachable();
  }

  /*
   * An expired or missing session is not an error the calling screen can do
   * anything about — it needs the sign-in page. Thrown as its own type so a
   * component can tell "you are signed out" from "that failed".
   */
  if (res.status === 401) {
    /*
     * A wrong password is a 401 too. It used to come out as "Please sign in"
     * on the sign-in form itself, so only a missing session gets that; any
     * other refusal says what the server said.
     */
    const body = await res.json().catch(() => null);
    if (body?.code !== 'NO_SESSION' && typeof body?.error === 'string') {
      throw new FieldError(body.error, typeof body.field === 'string' ? body.field : undefined);
    }
    /*
     * In the app the token is what was refused. It is not coming back — the
     * session expired, or was ended from another device — so forget it here
     * too, rather than presenting a dead token on every launch until she
     * signs in again.
     */
    if (isNative && sessionToken() && body?.code === 'NO_SESSION') void setSessionToken(null);
    throw new NotSignedIn();
  }
  if (!res.ok) {
    // the server explains itself ("That is not a dialable number"); showing
    // "PATCH /sos/emergency-number failed (400)" instead helps nobody
    let message = `${init?.method ?? 'GET'} ${path} failed (${res.status})`;
    let field: string | undefined;
    let code: string | undefined;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
      if (typeof body?.code === 'string') code = body.code;
      // a validation failure names the answer that was wrong, so a form can
      // point at that input rather than blaming the whole page
      if (typeof body?.field === 'string') field = body.field;
    } catch {
      /* not JSON — keep the generic message */
    }
    throw new FieldError(message, field, code);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

interface Envelope<T> { data: T }

/* ------------------------------------------------- video consultations */

export type CallKind = 'video' | 'audio';

export type CallStatus = 'ringing' | 'active' | 'ended' | 'missed' | 'declined' | 'cancelled';

/** Whether the mother's plan has this call analysed, that is, turned into a written summary. */
export interface CallAnalysis {
  /** 'plan': hers has none. 'limit': that month's are used. */
  state: 'ok' | 'plan' | 'limit';
  /** written without being asked; not for a call from before her plan began */
  auto: boolean;
  /** how many calls a month her plan has */
  perMonth: number;
}

/** A video call as one side sees it — the other person, never their notes. */
export interface VideoCall {
  id: string;
  kind: CallKind;
  status: CallStatus;
  role: 'doctor' | 'mother';
  appointmentId: string | null;
  with: { kind: 'doctor' | 'mother'; id: string; name: string; specialty?: string | null };
  createdAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  endedBy: 'doctor' | 'mother' | 'system' | null;
  /** seconds both were on the call; null if it never connected */
  durationSec: number | null;
  ringsUntil: string | null;
  hasNotes?: boolean;
  hasSummary?: boolean;
  /** in a list: the first points of this person's own summary */
  gist?: string[];
  /** in a list: the summary is being written right now */
  summaryComing?: boolean;
  /** in a list, and with the notes of one call */
  analysis?: CallAnalysis;
}

/** What the browser needs to enter the call's LiveKit room. */
export interface CallJoin {
  url: string;
  token: string;
  /** this call is analysed; when it is not, nobody's words are turned into text */
  analysis: boolean;
  /** the server turns speech into text on this call */
  speech: boolean;
  /** with a free service that keeps the sound, which the call screen must say: both are test accounts */
  speechTest: boolean;
}

export interface CallNotes {
  notes: string;
  summary: string;
  summarySource: 'ai' | 'draft' | 'own' | null;
  updatedAt: string | null;
}

export interface CallMessage { id: string; sender: 'doctor' | 'mother'; body: string; sentAt: string }
export interface CallLine { speaker: 'doctor' | 'mother'; body: string; saidAt: string }

/** A photo or whiteboard added on a call. 'note' stays with the call; the others are on her record. */
export interface CallPicture {
  id: string; sender: 'doctor' | 'mother'; kind: 'prescription' | 'report' | 'note';
  title: string; takenOn: string; addedAt: string; url: string; available: boolean;
}

/** What both sides of a call share: null notes on calls from before notes were shared. */
export interface CallShared {
  theirs: { notes: string; updatedAt: string | null } | null;
  messages: CallMessage[];
  pictures: CallPicture[];
}

/** One call in full: their own notes and summary, and what both share. */
export interface CallRecord extends CallNotes, CallShared { call: VideoCall; transcript: CallLine[] }

export interface CallDraft {
  summary: string;
  source: 'ai' | 'draft';
  /** null when the summary had already been written */
  from: { speech: number; messages: number; notes: number } | null;
}

export interface CallCapability {
  enabled: boolean;
  ringSeconds: number;
  aiSummary: boolean;
  /** whether a mother's next call is analysed; null for a doctor, where it goes by the patient */
  analysis: CallAnalysis['state'] | null;
  /** the server can turn speech into text; without it the browser may */
  speech: boolean;
  /** a test account: on a call with another one, CallJoin.speechTest is on */
  speechTest: boolean;
}

/** Today's weather near her, from /api/weather. */
export interface Weather {
  tempC: number;
  feelsC: number;
  humidity: number | null;
  condition: 'hot' | 'humid' | 'rain' | 'storm' | 'cold' | 'fog' | 'clear' | 'cloudy';
  isDay: boolean;
  updatedAt: string;
}

export type NewsSubject = 'pressure' | 'sugar' | 'iron' | 'mind' | 'vaccine' | 'sleep' | 'breathing' | 'food';

/** A mother's group for the day's news (server: newsModel GROUPS); no group means her stage in general. */
export type NewsGroup = 'pressure' | 'sugar' | 'food' | 'mind' | 'recovery' | 'newborn' | 'feeding' | 'illness' | 'vaccine' | 'growth' | 'herself' | 'sleep' | 'move';

export interface HealthNewsArticle {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedAt: string;
  image: string | null;
  provider: 'gnews' | 'newsdata';
  /** what in her own record brought it here */
  group?: NewsGroup;
}

/** A clinician as the admin page sees them, with contact details and licence. */
export interface AdminDoctor extends Doctor {
  degrees: DoctorDegree[];
  proofs: DoctorProof[];
  checks: { id: string; what: string; detail: string | null; at: string; by: string | null }[];
  verifiedAt: string | null;
  rejectedAt: string | null;
}

/** How the admin made sure the person here is the one on the register. */
export type IdentityWay = 'photo' | 'video' | 'workplace';

export type FeedbackKind = 'problem' | 'idea' | 'praise' | 'other';

/** One piece of feedback as the admin page sees it. */
/** What the rating form needs about the other person. */
export interface RatingForm {
  /** they have had an accepted visit or an answered call */
  mayRate: boolean;
  concerns: RatingConcern[];
  last: { stars: number; createdAt: string } | null;
}

export type RatingConcern = 'disrespectful' | 'harassment' | 'privacy' | 'unsafe' | 'misuse' | 'no-show';

/** One hidden rating, as only an admin sees it. */
export interface ConductRating {
  id: string;
  /** who wrote it; `about` is the other one */
  author: 'mother' | 'doctor';
  from: string;
  about: string;
  stars: number;
  concerns: { key: string; label: string; violation: boolean }[];
  violation: boolean;
  comment: string;
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewNote: string | null;
}

export interface ConductPerson {
  key: string;
  role: 'mother' | 'doctor';
  name: string;
  average: number;
  raters: number;
  concerns: number;
}

export interface FeedbackItem {
  id: string;
  kind: FeedbackKind;
  message: string;
  createdAt: string;
  readAt: string | null;
  from: { name: string; email: string | null; role: string };
}

/** `loss`: a pregnancy ended without a living baby. No week, no kicks, no baby advice. */
export type LifeStage = 'pregnant' | 'new-mother' | 'parent' | 'planning' | 'loss' | 'general';

/** A question the server has for her today: see askFor in models/stageModel.js. */
export interface ContactInfo { name: string; email: string | null; phone: string | null }

export interface StageAsk {
  kind: 'planning' | 'still' | 'near' | 'due' | 'birthday' | 'parent';
  /** where "yes" leads */
  to?: LifeStage;
  /** days past the due date, or left until it */
  past?: number;
  left?: number;
}
export interface StageState {
  ask: StageAsk | null;
  /** the last change, while it can still be taken back */
  undo: { from: LifeStage; to: LifeStage } | null;
  child: { name: string; dob: string; turnedOne: boolean } | null;
}
type NamedStage = Exclude<LifeStage, 'general'>;
export interface StageChangeBody {
  /** the stage this screen thinks she is in: another phone may have changed it */
  from: LifeStage;
  to: NamedStage;
  dates?: 'lmp' | 'due' | 'unknown';
  date?: string;
  birthDate?: string;
  name?: string;
  sex?: 'female' | 'male';
  delivery?: 'vaginal' | 'c-section';
}
export interface StageResult {
  from: LifeStage;
  /** decided by the birthday, so not always the one she pressed */
  to: NamedStage;
  carried: { readings: number; days: number; files: number; visits: number; reminders: number };
}

/** One suggestion in a merged panel, tagged with where it came from. */
export interface AiInsightItem {
  title: string;
  detail: string;
  tone: 'good' | 'info' | 'warn' | 'danger';
  source: 'rules' | 'ai' | 'infermedica';
  /** Infermedica's triage level, on its item only */
  level?: string;
}

export type InsightPanelKey = 'you' | 'other' | 'goodToKnow';

/** The panels after rules → AI → validate → merge, as the server answers them. */
export interface AiInsights {
  panels: Record<InsightPanelKey, AiInsightItem[]>;
  /** when the AI's items were written */
  generatedAt?: string;
}

export interface AiInsightStatus {
  /** 'ok', or why there is nothing from the AI: see insightsAiModel and aiPlanModel.gate */
  ai: 'ok' | 'off' | 'age' | 'plan' | 'consent' | 'limit' | 'budget' | 'few-days' | 'urgent' | 'quiet' | 'unavailable';
  infermedica: 'off' | 'ok' | 'unavailable' | 'none';
  /** a case for a doctor to look at, and she has none yet */
  noDoctor: boolean;
  reviews: MyReview[];
}

/** What she sees of a review: that it is with her doctor, then the doctor's own message. */
export interface MyReview {
  id: string;
  about: 'you' | 'child';
  status: 'waiting' | 'shared';
  message: string | null;
  doctor: string | null;
  at: string;
  overdue: boolean;
}

export type PlanId = 'free' | 'care' | 'care-plus';

export interface AiPlan {
  id: PlanId;
  name: string;
  priceBdt: number;
  everydayPerDay: number;
  reviewsPerMonth: number;
  explainPerDay: number;
  companionPerDay: number;
  /** prescriptions AI reads for her to check */
  prescriptionsPerMonth: number;
  /** test reports AI reads for her to check; only the dearer plan has them */
  reportsPerMonth: number;
  /** calls with her doctor turned into a written summary */
  callsPerMonth: number;
  /** off the visit in a paid booking, not off a month of chat */
  visitDiscount: { percent: number; perMonth: number; maxBdt: number } | null;
  comingSoon: boolean;
  /** she may ask for it now */
  open: boolean;
}

export interface CompanionMessage {
  id: string;
  who: 'her' | 'ai' | 'help';
  kind: 'crisis' | 'safety' | 'medical' | null;
  /** null for 'help': what she wrote then is not kept */
  text: string | null;
  at: string;
}

export type CompanionStatus = 'ok' | 'help' | 'resting' | 'quiet' | 'limit' | 'budget' | 'busy' | 'unavailable' | 'off' | 'age' | 'plan' | 'consent';

export interface CompanionState {
  status: CompanionStatus;
  left: number;
  perDay: number;
  until: string | null;
  messages: CompanionMessage[];
}

export interface CompanionReply {
  status: CompanionStatus;
  added: CompanionMessage[];
  /** what the app's own rules say about a symptom she mentioned */
  notes: { title: string; text: string }[];
  findings: { title: string; text: string }[];
  level: 'today' | 'emergency' | null;
  /** she asked something only a doctor should answer */
  medical?: boolean;
  left: number;
  until: string | null;
}

export interface VisitDiscount { percent: number; maxBdt: number; perMonth: number; left: number }

export interface AiPlanOverview {
  plans: AiPlan[];
  /** an AI key is set on the server and the tables are there */
  ready: boolean;
  /** the companion's own key is set */
  companionReady: boolean;
  /** Infermedica's keys are set */
  triage: boolean;
  adult: boolean;
  ageKnown: boolean;
  plan: PlanId;
  endsAt: string | null;
  consent: boolean;
  /** her separate yes to the companion */
  companionConsent: boolean;
  /** her separate yes to having photos of prescriptions read */
  prescriptionConsent: boolean;
  /** and to having test reports read */
  reportConsent: boolean;
  requested: PlanId | null;
  used: { everydayToday: number; reviewsThisMonth: number; prescriptionsThisMonth: number; reportsThisMonth: number; callsThisMonth: number };
  /** what her plan takes off a visit now; null when it has no discount */
  visitDiscount: VisitDiscount | null;
}

/** The very files the AI would be sent now. */
export interface AiFiles {
  /** goes along with each companion message; null when her plan has no companion */
  companion: unknown | null;
  everyday: unknown | null;
  why: 'urgent' | 'quiet' | 'few-days' | null;
  reviews: unknown[];
}

/** One case for a doctor to review: the rules' reasons, and Sonnet's draft when there is one. */
export interface DoctorReview {
  id: string;
  patientId: string;
  patientName: string;
  about: 'mother' | 'child';
  language: 'en' | 'bn';
  status: 'waiting' | 'shared' | 'closed';
  urgency: string;
  urgencyText: string;
  reasons: string[];
  draft: {
    summary: string;
    timeline: { date: string; what: string }[];
    patterns: string[];
    toConsider: { point: string; because: string }[];
    questions: string[];
    missing: string[];
    /** why the AI thinks she may need seeing sooner, or null */
    sooner: string | null;
    message: string;
    /** figures in the draft that are not in her record */
    check: string[];
  } | null;
  message: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface PlanBoard {
  plans: {
    id: string; plan: PlanId; status: 'requested' | 'active'; startsAt: string | null; endsAt: string | null; note: string | null; requestedAt: string;
    from: { name: string; email: string | null; phone: string | null };
  }[];
  /** what one month of each plan costs, in taka */
  prices: Record<string, number>;
  month: {
    ready: boolean; companionReady: boolean; budgetUsd: number; spentUsd: number;
    kinds: { kind: string; ok: number; failed: number; usd: number }[];
    discounts: { visits: number; bdt: number };
    lastError: { reason: string; at: string } | null;
  };
}

/* ------------------------------------------------------------- the admin page */

export type AdminRange = '7d' | '30d' | '90d' | '12m';
/** This period, and the same length of time just before it. */
export interface AdminPair { now: number; before: number }
export interface AdminPeriod { range: AdminRange; unit: 'day' | 'week' | 'month'; from: string; to: string; prevFrom: string; prevTo: string }
type AdminPoint<K extends string> = { start: string; end: string } & Record<K, number>;
type PaidPlan = 'care' | 'care-plus';

export interface AdminOverviewData extends AdminPeriod {
  demoAccounts: number;
  accounts: { mothers: number; doctors: number };
  paying: number; endingSoon: number; sosOpen: number;
  active: AdminPair; joined: AdminPair; visits: AdminPair; income: AdminPair;
  points: AdminPoint<'active' | 'mothers' | 'doctors' | 'visits' | 'income'>[];
  feed: { at: string; kind: 'joined' | 'plan' | 'payment' | 'visit' | 'feedback' | 'sos' | 'report' | 'left'; who: string | null; detail: string }[];
}
export interface AdminRevenueData extends AdminPeriod {
  demoAccounts: number;
  income: AdminPair; payments: AdminPair; fees: AdminPair; paidVisits: AdminPair;
  discounts: AdminPair & { visits: number }; refunds: { bdt: number; visits: number }; aiUsd: AdminPair;
  monthlyBdt: number; paying: { care: number; plus: number; share: number };
  points: AdminPoint<'care' | 'plus' | 'fees'>[];
  methods: { method: string; visits: number; fees: number }[];
  byDoctor: { id: string; name: string; visits: number; fees: number; discounts: number }[];
  asked: { plan: PaidPlan; asked: number; started: number; declined: number }[];
  ending: { id: string; userId: string; name: string; phone: string | null; email: string | null; plan: PaidPlan; endsAt: string }[];
  list: { id: string; paidAt: string; plan: PaidPlan; months: number; amountBdt: number; note: string | null; name: string | null; recordedBy: string | null }[];
}
export interface AdminBehaviourData extends AdminPeriod {
  demoAccounts: number;
  today: number; week: number; month: number; active: AdminPair; daysEach: number;
  points: AdminPoint<'active'>[];
  features: { key: string; times: number; people: number; before: number }[];
  weekdays: { dow: number; average: number }[];
  steps: { joined: number; logged: number; booked: number; guardian: number; paid: number; quiet: number };
  via: { key: 'web' | 'app'; n: number }[];
  stage: { key: string; n: number }[]; language: { key: string; n: number }[]; age: { key: string; n: number }[];
  weeks: number[];
  /** null where nobody of that month joined long enough ago to know */
  cohorts: { month: string; size: number; weeks: ({ of: number; came: number } | null)[] }[];
  left: { reasons: { key: string; n: number }[]; words: { text: string; at: string }[] };
}
export interface AdminVisitsData extends AdminPeriod {
  demoAccounts: number;
  booked: AdminPair; completed: number; open: number; lost: AdminPair;
  answer: { hours: number | null; n: number };
  calls: { all: number; answered: number; minutes: number | null };
  points: AdminPoint<'completed' | 'open' | 'lost'>[];
  reasons: { by: string; key: string; n: number }[];
  doctors: { id: string; name: string; specialty: string; verified: boolean; booked: number; completed: number; lost: number; waiting: number; hours: number | null; fees: number; stars: number | null }[];
  sos: { raised: number; safe: number; cancelled: number; open: number; reached: number; minutes: number | null };
  warnings: { emergency: number; today: number; people: number };
}
export interface AdminSystemData extends AdminPeriod {
  services: { email: boolean; ai: boolean; companion: boolean; triage: boolean; payments: boolean };
  ai: {
    spentUsd: number; budgetUsd: number;
    kinds: { kind: string; ok: number; failed: number; usd: number; ms: number | null }[];
    errors: { kind: string; error: string | null; n: number; last: string }[];
  };
  databaseBytes: number;
  leaving: { count: number; next: string | null };
  decisions: { at: string; what: string; about: string | null; admin: string | null }[];
}
export interface AdminTeam {
  admins: { id: string; name: string; email: string; addedAt: string | null; addedBy: string | null; lastLoginAt: string | null; removedAt: string | null }[];
  invites: { id: string; email: string; expiresAt: string; invitedBy: string }[];
}
export interface AdminWaiting { licences: number; plans: number; reported: number; conduct: number; feedback: number }
export interface AdminUserRow {
  id: string; name: string; email: string | null; phone: string | null; role: 'mother' | 'clinician' | 'admin'; stage: string; language: string | null;
  joinedAt: string | null; lastSeenAt: string | null; plan: PaidPlan | null; state: 'ok' | 'suspended' | 'leaving';
}
export interface AdminUserPage { users: AdminUserRow[]; total: number; page: number; pages: number }
export interface AdminUserDetail extends AdminUserRow {
  suspendedAt: string | null; suspendedReason: string | null; purgeAfter: string | null; termsVersion: string | null; termsAcceptedAt: string | null;
  doctor: { id: string; specialty: string; verification: 'verified' | 'rejected' | 'pending' } | null;
  counts: { days: number; entries: number; messages: number; posts: number; documents: number; feedback: number; reports: number };
  devices: number;
  visits: { id: string; date: string; time: string | null; status: string; feeBdt: number | null; method: string | null; ref: string | null; with: string }[];
  plans: { id: string; plan: PaidPlan; status: string; requestedAt: string; startsAt: string | null; endsAt: string | null }[];
  payments: { id: string; paidAt: string; plan: PaidPlan; months: number; amountBdt: number; note: string | null }[];
}
export interface AdminUserQuery { q?: string; role?: string; stage?: string; plan?: string; state?: string; sort?: string; page?: number; demo?: boolean }
interface AdminStats { overview: AdminOverviewData; revenue: AdminRevenueData; behaviour: AdminBehaviourData; visits: AdminVisitsData; system: AdminSystemData }

/** Practice analytics, every figure counted from the clinician's caseload. */
export interface DoctorAnalytics {
  clinicWeek: { d: string; booked: number; seen: number }[];
  trimesters: { first: number; second: number; third: number; total: number };
  /** `of` is the denominator, so "100%" of one dose cannot pass for "100%" of forty */
  vaccineCoverage: { name: string; done: number; of: number }[];
}

/**
 * The community sidebar's cohort figures, counted server-side.
 *
 * `week` is null when she has no pregnancy on file, in which case the cohort
 * is the whole board rather than a guessed week. `answeredPct` is null when
 * there are no posts to take a percentage of.
 */
export interface CommunityWeekGroup {
  week: number | null;
  spread: number;
  mothers: number;
  clinicians: number;
  posts: number;
  answeredPosts: number;
  answeredPct: number | null;
}

export const api = {
  /* ----------------------------------------------------------- auth */

  /** Who is signed in, or null. Never 401s — the app asks this on load. */
  getSession: () =>
    request<Envelope<{ user: AuthUser | null }>>('/auth/session').then((r) => r.data.user),

  /*
   * In the app the server answers sign-in with the session token in the body
   * (it sets no cookie for the app — controllers/api/authApiController.js),
   * and it is kept from here. A browser response has no `token` and there
   * is nothing to keep; the cookie was already set on the way in.
   */
  login: (email: string, password: string) =>
    request<Envelope<{ user: AuthUser; token?: string }>>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }).then(async (r) => {
      if (r.data.token) await setSessionToken(r.data.token);
      return r.data.user;
    }),

  logout: () =>
    request<void>('/auth/logout', { method: 'POST' })
      // whatever the server said, the token is not to be presented again
      .finally(() => Promise.all([setSessionToken(null), forgetPanels()])),

  /** A password change starts a fresh session here — for the app, a fresh token. */
  changePassword: (currentPassword: string, newPassword: string) =>
    request<Envelope<{ changed: boolean; token?: string }>>('/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }).then(async (r) => {
      if (r.data.token) await setSessionToken(r.data.token);
      return { changed: r.data.changed };
    }),

  /* ------------------------------------------------- browser push */

  /** The VAPID public key a device subscribes with. */
  getPushKey: () =>
    request<Envelope<{ publicKey: string }>>('/push/key').then((r) => r.data),

  /** Whether this device's endpoint is on record, and how many devices are. */
  getPushStatus: (endpoint?: string, phone?: string) =>
    request<Envelope<{ thisDevice: boolean; devices: number; emails: boolean; app: boolean; thisPhone: boolean }>>(
      `/push/status?${new URLSearchParams({ ...(endpoint && { endpoint }), ...(phone && { phone }) })}`,
    ).then((r) => r.data),

  /** The Android app: where Firebase finds this phone. */
  addPhone: (token: string) =>
    request<Envelope<{ app: boolean }>>('/push/phones', { method: 'POST', body: JSON.stringify({ token }) }).then((r) => r.data),
  removePhone: (token: string) => request<void>('/push/phones', { method: 'DELETE', body: JSON.stringify({ token }) }),

  savePushSubscription: (subscription: PushSubscriptionJSON) =>
    request<Envelope<{ id: string; devices: number }>>('/push/subscriptions', {
      method: 'POST',
      body: JSON.stringify({ subscription }),
    }).then((r) => r.data),

  removePushSubscription: (endpoint: string) =>
    request<Envelope<{ devices: number }>>('/push/subscriptions', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }).then((r) => r.data),

  /** A notification now, to every device, so she can see it arrive. */
  sendTestPush: () =>
    request<Envelope<{ devices: number; delivered: number }>>('/push/test', { method: 'POST' })
      .then((r) => r.data),

  /**
   * Every device this account is signed in on, this one marked — with the
   * limits that apply to this account ("12 hours" idle for a clinician,
   * "7 days" for a mother), so the screen can state them rather than guess.
   */
  getSignedInDevices: () =>
    request<Envelope<SignedInDevice[]> & { meta: { idle: string; absoluteDays: number } }>('/auth/sessions')
      .then((r) => ({ devices: r.data, idle: r.meta.idle, absoluteDays: r.meta.absoluteDays })),

  /** End one other session — a phone she no longer has, say. */
  signOutDevice: (id: string) =>
    request<void>(`/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  /** End every session but this one. */
  signOutEverywhereElse: () =>
    request<Envelope<{ ended: number }>>('/auth/sessions', { method: 'DELETE' }).then((r) => r.data.ended),

  /** Names and emails for the sign-in screen. Never the passwords. */
  getDemoAccounts: () =>
    request<Envelope<{ name: string; email: string; stage: string; conditions: string }[]>>(
      '/auth/demo-accounts',
    ).then((r) => r.data),

  /* the signed-in user */
  /* --------------------------------------------------- password reset */

  /** Same answer whether or not the email has an account. */
  /** `lang` goes into the emailed link, so the page it opens is in the language she asked in. */
  forgotPassword: (email: string, lang: 'en' | 'bn') =>
    request<Envelope<{ sent: boolean; message: string }>>('/auth/forgot', {
      method: 'POST',
      body: JSON.stringify({ email, lang }),
    }).then((r) => r.data),

  checkResetToken: (token: string) =>
    request<Envelope<{ valid: boolean }>>(`/auth/reset?token=${encodeURIComponent(token)}`).then((r) => r.data),

  resetPassword: (token: string, password: string) =>
    request<Envelope<{ reset: boolean }>>('/auth/reset', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }).then((r) => r.data),

  /** The address an invitation to be an admin is for. */
  checkAdminInvite: (token: string) =>
    request<Envelope<{ email: string }>>('/auth/admin-invite/check', { method: 'POST', body: JSON.stringify({ token }) }).then((r) => r.data),
  acceptAdminInvite: (token: string, name: string, password: string) =>
    request<Envelope<{ email: string }>>('/auth/admin-invite', { method: 'POST', body: JSON.stringify({ token, name, password }) }).then((r) => r.data),

  /* ------------------------------------------------- admin: figures, accounts */

  adminStats: <S extends keyof AdminStats>(section: S, range: AdminRange, demo: boolean) =>
    request<Envelope<AdminStats[S]>>(`/admin/stats/${section}?range=${range}${demo ? '&demo=1' : ''}`).then((r) => r.data),

  adminWaiting: () => request<Envelope<AdminWaiting>>('/admin/waiting').then((r) => r.data),

  adminUsers: ({ demo, ...query }: AdminUserQuery) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => { if (v) params.set(k, String(v)); });
    if (demo) params.set('demo', '1');
    return request<Envelope<AdminUserPage>>(`/admin/users?${params}`).then((r) => r.data);
  },
  adminUser: (id: string) => request<Envelope<AdminUserDetail>>(`/admin/users/${id}`).then((r) => r.data),
  suspendUser: (id: string, reason: string) =>
    request<Envelope<AdminUserDetail>>(`/admin/users/${id}/suspend`, { method: 'POST', body: JSON.stringify({ reason }) }).then((r) => r.data),
  restoreUser: (id: string) => request<Envelope<AdminUserDetail>>(`/admin/users/${id}/restore`, { method: 'POST', body: '{}' }).then((r) => r.data),
  signOutUser: (id: string) => request<Envelope<AdminUserDetail>>(`/admin/users/${id}/signout`, { method: 'POST', body: '{}' }).then((r) => r.data),
  adminTeam: () => request<Envelope<AdminTeam>>('/admin/admins').then((r) => r.data),
  /** `link` comes back only when no email could be sent. */
  inviteAdmin: (email: string, password: string) =>
    request<Envelope<AdminTeam> & { meta: { sent: boolean; link?: string } }>('/admin/admins/invite', { method: 'POST', body: JSON.stringify({ email, password }) })
      .then((r) => ({ team: r.data, link: r.meta.link })),
  removeAdmin: (id: string, password: string) =>
    request<Envelope<AdminTeam>>(`/admin/admins/${id}/remove`, { method: 'POST', body: JSON.stringify({ password }) }).then((r) => r.data),
  restoreAdmin: (id: string, password: string) =>
    request<Envelope<AdminTeam>>(`/admin/admins/${id}/restore`, { method: 'POST', body: JSON.stringify({ password }) }).then((r) => r.data),
  cancelAdminInvite: (id: string) => request<Envelope<AdminTeam>>(`/admin/invites/${id}/cancel`, { method: 'POST', body: '{}' }).then((r) => r.data),
  sendTestEmail: () => request<Envelope<{ sent: boolean }>>('/admin/test-email', { method: 'POST', body: '{}' }).then((r) => r.data),

  /* ---------------------------------------------------- admin: licences */

  adminDoctors: (state: 'pending' | 'verified' | 'rejected' | 'all' = 'pending') =>
    request<Envelope<AdminDoctor[]> & { meta: { state: string; pending: number } }>(
      `/admin/doctors?state=${state}`,
    ).then((r) => ({ doctors: r.data, pending: r.meta.pending })),

  verifyDoctor: (id: string, body: { onRegister: boolean; sameName: boolean; identity: IdentityWay; expiresOn?: string; note?: string }) =>
    request<Envelope<AdminDoctor>>(`/admin/doctors/${id}/verify`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),

  /** Asks the register again, where one answers programs. */
  lookUpDoctor: (id: string) =>
    request<Envelope<AdminDoctor>>(`/admin/doctors/${id}/lookup`, { method: 'POST', body: '{}' }).then((r) => r.data),

  decideDegree: (id: string, degreeId: string, body: { confirm: boolean; level?: DegreeLevel; note: string }) =>
    request<Envelope<AdminDoctor>>(`/admin/doctors/${id}/degrees/${degreeId}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),

  decideDoctorChange: (id: string, body: { accept: boolean; note?: string }) =>
    request<Envelope<AdminDoctor>>(`/admin/doctors/${id}/change`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),

  rejectDoctor: (id: string, note: string) =>
    request<Envelope<Doctor>>(`/admin/doctors/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }).then((r) => r.data),

  /* ---------------------------------------------------------- feedback */

  sendFeedback: (kind: FeedbackKind, message: string) =>
    request<Envelope<{ id: string }>>('/feedback', {
      method: 'POST',
      body: JSON.stringify({ kind, message }),
    }).then((r) => r.data),

  adminFeedback: (state: 'unread' | 'all' = 'unread') =>
    request<Envelope<FeedbackItem[]> & { meta: { unread: number } }>(`/admin/feedback?state=${state}`)
      .then((r) => ({ items: r.data, unread: r.meta.unread })),

  markFeedbackRead: (id: string) =>
    request<void>(`/admin/feedback/${id}/read`, { method: 'POST', body: '{}' }),

  /** `personId`: her doctor's id for a mother, the patient's id for a clinician */
  getRatingForm: (personId: string) =>
    request<Envelope<RatingForm>>(`/conduct/${personId}`).then((r) => r.data),

  ratePerson: (personId: string, body: { stars: number; concerns: RatingConcern[]; comment: string }) =>
    request<Envelope<{ id: string }>>(`/conduct/${personId}`, { method: 'POST', body: JSON.stringify(body) })
      .then((r) => r.data),

  adminConduct: (state: 'open' | 'all' = 'open') =>
    request<Envelope<{ ratings: ConductRating[]; people: ConductPerson[] }> & { meta: { open: number } }>(
      `/admin/conduct?state=${state}`,
    ).then((r) => ({ ...r.data, open: r.meta.open })),

  reviewConduct: (id: string, note: string) =>
    request<void>(`/admin/conduct/${id}/review`, { method: 'POST', body: JSON.stringify({ note }) }),

  getMe: () => request<Envelope<{ user: { name: string; stage: LifeStage } }>>('/me').then((r) => r.data.user),

  /**
   * Her pregnancy, derived server-side from her LMP. The same endpoint has
   * always carried this; the client used to throw it away, which is why the
   * dashboard was quoting a week number written into the markup by hand.
   */
  getPregnancy: () =>
    request<Envelope<{ pregnancy: Pregnancy | null }>>('/me').then((r) => r.data.pregnancy),

  /** Typical fetal length and weight by week — reference, not her measurement. */
  getGrowthReference: () =>
    request<Envelope<{ growthReference: FetalSizePoint[] }>>('/me')
      .then((r) => r.data.growthReference ?? []),

  /**
   * Her reading language, stored on the account so it follows her to another
   * device — and so the server knows which language to compose her care plan
   * and risk assessment in.
   */
  getLanguage: () =>
    request<Envelope<{ language: 'en' | 'bn' }>>('/me/language').then((r) => r.data.language),

  setLanguage: (language: 'en' | 'bn') =>
    request<Envelope<{ language: 'en' | 'bn' }>>('/me/language', {
      method: 'PATCH',
      body: JSON.stringify({ language }),
    }).then((r) => r.data.language),

  /** Whether this server can transcribe audio itself. */
  voiceCapability: () =>
    request<Envelope<{ available: boolean; maxSeconds: number | null }>>('/voice/capability').then((r) => r.data),

  /**
   * Send a recording to be turned into words. The audio is not stored — the
   * server holds it for the length of the request and drops it.
   */
  transcribeVoice: (audioDataUrl: string) =>
    request<Envelope<{ text: string; model: string }>>('/voice/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audio: audioDataUrl }),
    }).then((r) => r.data),

  /**
   * Everything the onboarding questionnaire collected. Every field is
   * optional, so a partly-finished run saves what it has.
   */
  saveOnboarding: (answers: {
    dob?: string; bloodGroup?: string; age?: number;
    heightCm?: number; weightKg?: number; conditions?: string[]; allergies?: string;
    lmp?: string; childName?: string; childDob?: string; childGender?: string;
    childFeeding?: string; childDelivery?: string; childBirthWeightKg?: number;
    /** a measurement taken today — the second point that makes a growth curve */
    childWeightKg?: number; childHeightCm?: number;
    /** the stage-specific answers, keyed by question id */
    intake?: Record<string, string | string[]>;
    /** "any symptoms lately?" — become entries in the symptom logger */
    symptoms?: string[];
    /** the stage these answers belong to, saved together with them */
    stage?: LifeStage;
  }) =>
    request<Envelope<{ saved: string[] }>>('/onboarding', {
      method: 'PUT',
      body: JSON.stringify(answers),
    }).then((r) => r.data),

  /** Her current answers, in the questionnaire's field ids, to pre-fill it. */
  getOnboarding: () =>
    request<Envelope<Record<string, string | number | string[] | undefined>>>('/onboarding')
      .then((r) => r.data),


  getStageState: () => request<Envelope<StageState>>('/stage').then((r) => r.data),
  /** The stage with its dates, saved together or not at all. */
  changeStage: (body: StageChangeBody) =>
    request<Envelope<StageResult>>('/stage', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),
  /** "Not yet". `never` only counts for the questions about a pregnancy she may be hoping for. */
  stageLater: (never = false) =>
    request<Envelope<{ advice: 'overdue' | 'dates' | null }>>('/stage/later', { method: 'POST', body: JSON.stringify({ never }) }).then((r) => r.data),
  undoStage: () => request<Envelope<{ from: LifeStage; to: LifeStage }>>('/stage/undo', { method: 'POST' }).then((r) => r.data),

  registerMother: (body: {
    name: string; email: string; phone?: string; password: string; stage: LifeStage;
    /** YYYY-MM-DD, pregnant only — becomes her LMP (due date − 280 days) */
    dueDate?: string;
    /** the version of the terms that was on the screen when she agreed */
    acceptedTerms: string;
  }) =>
    request<Envelope<{ user: AuthUser; token?: string }>>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then(async (r) => {
      // signed in on the spot, so the app keeps its token exactly as login does
      if (r.data.token) await setSessionToken(r.data.token);
      return r.data.user;
    }),

  /* ------------------------------------------------- the account itself */

  /**
   * Everything we hold, as a JSON file — the bytes and the filename the
   * server chose. Goes through fetch rather than a plain link because the
   * export needs the session and a filename from the server; handing the
   * file over is the caller's job (lib/files), since that differs between a
   * browser and the app.
   */
  exportMyData: async (): Promise<{ blob: Blob; filename: string }> => {
    const res = await send('/account/export');
    if (!res.ok) throw new Error('Your data could not be prepared for download');
    const filename = (res.headers.get('content-disposition') || '')
      .match(/filename="([^"]+)"/)?.[1] ?? 'maternalcare-data.json';
    return { blob: await res.blob(), filename };
  },

  /**
   * Close the account. Requires the password, and cannot be undone.
   *
   * Returns when the records are destroyed, so the confirmation can say the
   * date rather than repeating the promise.
   */
  deleteMyAccount: (body: { password: string; reason: string; feedback?: string }) =>
    request<Envelope<{ deletedAt: string; purgeAfter: string; graceDays: number }>>(
      '/account',
      { method: 'DELETE', body: JSON.stringify(body) },
    ).then((r) => r.data),

  /* symptoms */
  getSymptoms: () => request<Envelope<Symptom[]>>('/symptoms').then((r) => r.data),

  saveSymptoms: (symptoms: Symptom[]) =>
    request<Envelope<Symptom[]>>('/symptoms', {
      method: 'PUT',
      body: JSON.stringify({ symptoms }),
    }).then((r) => r.data),

  /** Ends the entry so the next visit asks "still there?" for each symptom. */
  endSymptomEntry: () =>
    request<Envelope<Symptom[]>>('/symptoms/end-entry', { method: 'POST' }).then((r) => r.data),

  /* the child's symptom journal — a separate list, not mixed into hers */
  getChildSymptoms: () =>
    request<Envelope<Symptom[]>>('/child/symptoms').then((r) => r.data),

  saveChildSymptoms: (symptoms: Symptom[]) =>
    request<Envelope<Symptom[]>>('/child/symptoms', {
      method: 'PUT',
      body: JSON.stringify({ symptoms }),
    }).then((r) => r.data),

  endChildSymptomEntry: () =>
    request<Envelope<Symptom[]>>('/child/symptoms/end-entry', { method: 'POST' }).then((r) => r.data),

  /**
   * The community sidebar's cohort figures.
   *
   * `answeredPct` is null when the board has no posts yet — there is no
   * percentage of nothing, and showing 0% would read as a failure rather than
   * as an empty board.
   */
  getCommunityWeekGroup: () =>
    request<Envelope<CommunityWeekGroup>>('/community/week-group').then((r) => r.data),

  /**
   * The clinician's practice analytics.
   *
   * There is no births or outcomes table in this application, so no outcome
   * figures are returned — the chart that used to show them was removed
   * rather than estimated.
   */
  getDoctorAnalytics: () =>
    request<Envelope<DoctorAnalytics>>('/analytics').then((r) => r.data),

  /* clinician: the caseload, each patient a real account */
  getPatients: () => request<Envelope<Patient[]>>('/patients').then((r) => r.data),

  /** The expected delivery date of a pregnant patient, set or changed by her doctor. */
  setPatientDueDate: (patientId: string, dueDate: string) =>
    request<Envelope<Patient>>(`/patients/${patientId}/due-date`, {
      method: 'PUT', body: JSON.stringify({ dueDate }),
    }).then((r) => r.data),
  /** Back to the date she gave herself. */
  clearPatientDueDate: (patientId: string) =>
    request<Envelope<Patient>>(`/patients/${patientId}/due-date`, { method: 'DELETE' }).then((r) => r.data),

  /** Her record a page of days at a time, newest first. */
  getPatientTimeline: (patientId: string, opts: { show?: TimelineShow; before?: string } = {}) => {
    const q = new URLSearchParams({
      show: opts.show ?? 'all',
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    });
    if (opts.before) q.set('before', opts.before);
    return request<Envelope<Timeline>>(`/patients/${patientId}/timeline?${q}`).then((r) => r.data);
  },

  /**
   * Care clinicians have scheduled for this patient, and whether this
   * clinician may assign more (with the reason when not).
   */
  getPatientReminders: (patientId: string) =>
    request<Envelope<Reminder[]> & { canAssign: boolean; reason: string | null }>(
      `/patients/${patientId}/reminders`,
    ),

  /**
   * Schedule care onto a specific patient's account. Who it is from is the
   * signed-in clinician; the server does not take a name from here.
   */
  assignToPatient: (patientId: string, item: Omit<Reminder, 'id' | 'assignedBy' | 'assignedDoctorId' | 'locked' | 'mine'>) =>
    request<Envelope<Reminder>>(`/patients/${patientId}/reminders`, {
      method: 'POST',
      body: JSON.stringify(item),
    }).then((r) => r.data),

  /** Withdraw care this clinician assigned. */
  unassignFromPatient: (patientId: string, reminderId: string) =>
    request<void>(`/patients/${patientId}/reminders/${reminderId}`, { method: 'DELETE' }),

  /* reminders */
  getReminders: () => request<Envelope<Reminder[]>>('/reminders').then((r) => r.data),

  createReminder: (reminder: Omit<Reminder, 'id' | 'assignedBy' | 'assignedDoctorId' | 'locked' | 'mine'>) =>
    request<Envelope<Reminder>>('/reminders', {
      method: 'POST',
      body: JSON.stringify(reminder),
    }).then((r) => r.data),

  deleteReminder: (id: string) =>
    request<void>(`/reminders/${id}`, { method: 'DELETE' }),

  /** The same reminder on several days — one row per day, tied by `seriesId`. */
  createReminderSeries: (body: {
    kind: Reminder['kind']; title: string; note?: string; seriesId: string; times: string[];
  }) =>
    request<Envelope<Reminder[]>>('/reminders/series', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  /** Remove every day of one of her series. */
  deleteReminderSeries: (seriesId: string) =>
    request<void>(`/reminders/series/${encodeURIComponent(seriesId)}`, { method: 'DELETE' }),

  /* ---------------------------------------------- tailored exercise plan */

  /** What the rules suggest for her, and whether an AI is linked. */
  getExercisePlan: (lang: 'en' | 'bn') =>
    request<Envelope<ExercisePlan> & { meta: { ai: boolean } }>(`/exercise/plan?lang=${lang}`)
      .then((r) => ({ plan: r.data, ai: r.meta.ai })),

  /** The AI's picks from what the rules allowed — null when none is linked or exercise is paused. */
  getExerciseAi: () =>
    request<Envelope<ExerciseAi | null> & { meta: { ai: 'off' | 'ok' | 'unavailable' | 'paused' } }>('/exercise/plan/ai')
      .then((r) => ({ picks: r.data, state: r.meta.ai })),

  /** Her answers to the exercise questions. Returns the recalculated plan. */
  saveExerciseAnswers: (answers: Record<string, string | null>, lang: 'en' | 'bn') =>
    request<Envelope<ExercisePlan> & { meta: { ai: boolean } }>(`/exercise/answers?lang=${lang}`, {
      method: 'PATCH',
      body: JSON.stringify({ answers }),
    }).then((r) => ({ plan: r.data, ai: r.meta.ai })),

  /**
   * Her personalised nutrition, movement and lifestyle plan.
   *
   * Built server-side from her stage, her risk assessment, her conditions and
   * her own log, so the client renders it rather than deciding any of it.
   */
  getGuidance: (lang: 'en' | 'bn') =>
    request<Envelope<CarePlan>>(`/guidance?lang=${lang}`).then((r) => r.data),

  /** The same plan, for a clinician reading a patient's record. */
  getPatientGuidance: (patientId: string) =>
    request<Envelope<CarePlan>>(`/patients/${patientId}/guidance`).then((r) => r.data),

  /* -------------------------------------------- risk assessment (F13) */

  /**
   * Her assessment card: how much risk, what to do, and what it was judged
   * from. The trained model is only in her clinician's copy.
   */
  getRisk: (lang: 'en' | 'bn') =>
    request<Envelope<RiskView>>(`/risk?lang=${lang}`).then((r) => r.data),

  getPatientRisk: (patientId: string) =>
    request<Envelope<RiskView>>(`/patients/${patientId}/risk`).then((r) => r.data),

  /** How the model was trained and how well it scores. */
  getRiskModelCard: () =>
    request<Envelope<Record<string, unknown>>>('/risk/model').then((r) => r.data),

  /** "What if my numbers were these", by the rules. */
  simulateRisk: (body: {
    age?: number; systolic: number; diastolic: number;
    sugar: number; tempC: number; heartBpm?: number;
  }) =>
    request<Envelope<Pick<RiskView, 'rules'>>>('/risk/simulate', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  /* ------------------------------------------------ finding a doctor */

  getDoctors: () => request<Envelope<RankedDoctor[]>>('/doctors').then((r) => r.data),

  /** Clinicians ranked for this mother's stage; `bookable` counts who can take her. */
  getRecommendedDoctors: (stage?: string) =>
    request<Envelope<RankedDoctor[]> & { meta: { stage: string; bookable: number } }>(
      `/doctors/recommended${stage ? `?stage=${stage}` : ''}`,
    ).then((r) => ({ doctors: r.data, bookable: r.meta.bookable })),

  /**
   * A clinician signing themselves up. Resolves to the row a mother will see
   * them as; rejects with a `field` naming whichever answer came back wrong,
   * so the form can point at it instead of saying "check your details".
   */
  /** The countries a clinician can register from. */
  doctorRegisters: () => request<Envelope<RegisterOption[]>>('/doctors/registers').then((r) => r.data),
  feeGuide: (q: { specialty: string; country: string; years: number; minutes: string; days: string }) =>
    request<Envelope<{ visit: FeeHint; chat: FeeHint }>>(`/doctors/fee-guide?${new URLSearchParams({ ...q, years: String(q.years) })}`).then((r) => r.data),

  registerDoctor: (body: {
    name: string; specialty: string; years: number;
    email: string; phone: string; password: string; acceptedTerms: string;
    licenseCountry: string; licenseCouncil?: string; licenseNo: string;
    /** exactly one is the basic medical degree; `file` is an optional picture as a data URL */
    degrees: { title: string; basic?: boolean; file?: string }[];
    businessCard?: string;
    /** what they charge, in taka: a video visit, and messaging on top of one */
    visitFeeBdt: number; visitMinutes: number; chatFeeBdt: number; chatDays: number;
  }) =>
    request<Envelope<RankedDoctor>>('/doctors/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  getMyDoctor: () => request<Envelope<Doctor>>('/me/doctor').then((r) => r.data),

  /** The clinician correcting her own entry; whichever fields are sent. */
  updateMyDoctor: (body: {
    name?: string; specialty?: string; years?: number; phone?: string;
    capacity?: number; available?: boolean;
    visitFeeBdt?: number; visitMinutes?: number; chatFeeBdt?: number; chatDays?: number;
    /* only until the licence is verified */
    licenseCountry?: string; licenseCouncil?: string; licenseNo?: string; resubmit?: boolean;
  }) =>
    request<Envelope<Doctor>>('/me/doctor', { method: 'PATCH', body: JSON.stringify(body) })
      .then((r) => r.data),

  addMyDegree: (body: { title: string; file?: string }) =>
    request<Envelope<Doctor>>('/me/doctor/degrees', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),
  removeMyDegree: (id: string) =>
    request<Envelope<Doctor>>(`/me/doctor/degrees/${id}`, { method: 'DELETE' }).then((r) => r.data),
  /** A picture of one degree (`degreeId`), or of a card. */
  addMyProof: (body: { kind?: ProofKind; degreeId?: string; file: string }) =>
    request<Envelope<Doctor>>('/me/doctor/proofs', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),
  removeMyProof: (id: string) =>
    request<Envelope<Doctor>>(`/me/doctor/proofs/${id}`, { method: 'DELETE' }).then((r) => r.data),

  /** Her care team, for the profile: the same people as `getCareTeam`. */
  getMyCareTeam: () =>
    request<Envelope<{ id: string; name: string; role: string; careOpen?: boolean }[]>>(
      '/me/care-team',
    ).then((r) => r.data),

  getSlots: (doctorId: string, date: string) =>
    request<Envelope<{ date: string; times: string[] }>>(`/doctors/${doctorId}/slots?date=${date}`)
      .then((r) => r.data),

  /* --------------------------- rescheduling, cancelling, ending (F11) */

  /**
   * Move an appointment. Rejects with SLOT_TAKEN when somebody else took the
   * time while she was choosing, which the dialog treats as "pick again"
   * rather than as a failure.
   */
  rescheduleAppointment: (
    id: string,
    body: {
      date: string; time: string; reason?: string;
      side?: 'mother' | 'doctor'; doctorId?: string;
    },
  ) =>
    request<Envelope<Appointment>>(`/appointments/${id}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  /** Everywhere an appointment has been moved from. */
  getAppointmentChanges: (id: string) =>
    request<Envelope<AppointmentChange[]>>(`/appointments/${id}/changes`).then((r) => r.data),

  /** Why one side may cancel — the same list the model validates against. */
  getCancelReasons: (side: 'mother' | 'doctor' = 'mother') =>
    request<Envelope<CareReason[]>>(`/cancel-reasons?side=${side}`).then((r) => r.data),

  /** Cancel a visit, with a reason. */
  cancelAppointment: (
    id: string,
    body: { reason: string; note?: string; side?: 'mother' | 'doctor'; doctorId?: string },
  ) =>
    request<Envelope<Appointment>>(`/appointments/${id}`, {
      method: 'DELETE',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  /* ------------------------------ ending the care relationship */

  /** The reasons one side may give, and whether a written note is required. */
  getEndingReasons: (side: 'mother' | 'doctor' = 'mother') =>
    request<Envelope<{ side: string; noteRequired: boolean; options: CareReason[] }>>(
      `/care-endings/reasons?side=${side}`,
    ).then((r) => r.data),

  /** She ends it with one of her clinicians. */
  endCare: (doctorId: string, body: { reason: string; note?: string }) =>
    request<Envelope<CareEnding>>(`/care-endings/${doctorId}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  /** Her own record of endings, both directions. */
  getMyCareEndings: () =>
    request<Envelope<CareEnding[]>>('/care-endings').then((r) => r.data),

  /** A clinician ends it with a patient. A written note is required here. */
  endCareWithPatient: (
    doctorId: string,
    patientId: string,
    body: { reason: string; note: string },
  ) =>
    request<Envelope<CareEnding>>(`/doctors/${doctorId}/care-endings/${patientId}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  /** Why patients have left this clinician, with the reasons counted. */
  getDoctorCareEndings: (doctorId: string) =>
    request<Envelope<CareEndingSummary>>(`/doctors/${doctorId}/care-endings`).then((r) => r.data),

  getAppointments: () =>
    request<Envelope<Appointment[]>>('/appointments').then((r) => r.data),

  /**
   * Ask a doctor for a slot. Throws {@link RequestRefused} when the server can
   * explain the refusal, so the UI can offer the alternatives it sent back
   * instead of showing a dead end.
   */
  async requestAppointment(body: { doctorId: string; date: string; time: string; reason?: string }) {
    const res = await send('/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 409) {
      throw new RequestRefused(json.error ?? 'That request could not be sent', json.code ?? 'NOT_BOOKABLE',
        (json.alternatives ?? []) as SlotOffer[]);
    }
    if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
    return json.data as Appointment;
  },

  /**
   * Buy a slot outright. Refuses the same way {@link requestAppointment} does,
   * so the booking page can offer the alternatives rather than a dead end.
   *
   * No card details are sent — `method` is the rail the mother chose, and the
   * fee is decided by the server from the clinician. `expectBdt` is the price
   * on her screen: if it is no longer right, nothing is booked.
   */
  async payAndBook(body: {
    doctorId: string; date: string; time: string; reason?: string;
    method: PayMethod; plan?: Plan; expectBdt?: number;
  }) {
    const res = await send('/appointments/paid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 409) {
      throw new RequestRefused(json.error ?? 'That slot could not be booked', json.code ?? 'NOT_BOOKABLE',
        (json.alternatives ?? []) as SlotOffer[]);
    }
    if (!res.ok) throw new Error(json.error ?? `Booking failed (${res.status})`);
    return json.data as Appointment;
  },

  /** Visits starting within the hour — drives the "ready your link" nudge. */
  getDoctorUpcoming: (doctorId: string, within = 60) =>
    request<Envelope<UpcomingVisit[]>>(`/doctors/${doctorId}/upcoming?within=${within}`)
      .then((r) => r.data),

  /* clinician side of the same conversation */
  getDoctorRequests: (doctorId: string) =>
    request<Envelope<Appointment[]>>(`/doctors/${doctorId}/appointments`).then((r) => r.data),

  respondToRequest: (id: string, status: 'accepted' | 'declined', note?: string) =>
    request<Envelope<Appointment>>(`/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }).then((r) => r.data),

  /* ------------------------------------------------------- profile */

  getProfile: () => request<Envelope<ServerProfile>>('/profile').then((r) => r.data),

  /** Send only what changed; the server leaves the rest alone. */
  /** Name, email and phone, as "Edit info" shows them. */
  getContact: () => request<Envelope<ContactInfo>>('/account/contact').then((r) => r.data),
  updateContact: (body: { name: string; email: string; phone: string; password?: string }) =>
    request<Envelope<ContactInfo>>('/account/contact', { method: 'PATCH', body: JSON.stringify(body) }).then((r) => r.data),

  updateProfile: (patch: Partial<{
    name: string; bio: string; avatar: string | null;
    bloodGroup: string; age: number; stage: string;
  }>) => request<Envelope<ServerProfile>>('/profile', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  }).then((r) => r.data),

  /** Weight gain against the range recommended for her starting BMI. */
  getWeightGain: () => request<Envelope<WeightGain | null>>('/weight-gain').then((r) => r.data),

  /**
   * Addresses another device on this network can reach the API on. Only the
   * server knows these — the browser sees whichever origin it happened to use.
   */
  getNetwork: () =>
    request<Envelope<{ port: number; origins: string[]; interfaces: { name: string; address: string }[] }>>(
      '/network',
    ).then((r) => r.data),

  /* --------------------------------------------------- vitals */

  /** Every stored reading, oldest first, plus the latest and any alerts. */
  getVitals: (lang: 'en' | 'bn') =>
    request<Envelope<VitalReading[]> & { meta: { latest: VitalReading | null; alerts: VitalAlert[] } }>(
      `/vitals?lang=${lang}`,
    ).then((r) => ({ readings: r.data, latest: r.meta.latest, alerts: r.meta.alerts })),

  /** Log a reading. Send only the measurements actually taken. */
  addVital: (reading: {
    date?: string; systolic?: number; diastolic?: number;
    sugar?: number; weightKg?: number; tempC?: number; fetalBpm?: number; heartBpm?: number;
  }) =>
    request<Envelope<VitalReading>>('/vitals', {
      method: 'POST',
      body: JSON.stringify(reading),
    }).then((r) => r.data),

  /* ------------------------------ mood, kicks, hydration by day */

  getDailyLog: () => request<Envelope<DailyLogState>>('/daily-log').then((r) => r.data),

  saveDailyLog: (patch: {
    mood?: string; kicks?: number; waterLitres?: number; sleepHours?: number;
  }) =>
    request<Envelope<DailyLogState>>('/daily-log', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }).then((r) => r.data),

  /* ----------------------------------------------------- community */

  /* ---------------------------------------- video consultations */
  getCallCapability: () =>
    request<Envelope<CallCapability>>('/calls/capability').then((r) => r.data),
  /** clinician only: ring a patient; returns the call and the clinician's own token */
  startCall: (patientId: string, kind: CallKind, appointmentId?: string | null) =>
    request<Envelope<{ call: VideoCall; join: CallJoin }>>('/calls', {
      method: 'POST',
      body: JSON.stringify({ patientId, kind, appointmentId: appointmentId ?? null }),
    }).then((r) => r.data),
  getIncomingCall: () =>
    request<Envelope<VideoCall | null>>('/calls/incoming').then((r) => r.data),
  getLiveCall: () =>
    request<Envelope<VideoCall | null>>('/calls/live').then((r) => r.data),
  getCall: (id: string) =>
    request<Envelope<VideoCall>>(`/calls/${id}`).then((r) => r.data),
  /** newest first; `before` is the last call already shown */
  getCallHistory: (opts: { patientId?: string; limit: number; before?: string }) => {
    const q = new URLSearchParams({ limit: String(opts.limit) });
    if (opts.patientId) q.set('patientId', opts.patientId);
    if (opts.before) q.set('before', opts.before);
    return request<Envelope<VideoCall[]> & { meta: { more: boolean } }>(`/calls?${q}`)
      .then((r) => ({ calls: r.data, more: r.meta.more }));
  },
  answerCall: (id: string) =>
    request<Envelope<{ call: VideoCall; join: CallJoin }>>(`/calls/${id}/answer`, { method: 'POST' })
      .then((r) => r.data),
  rejoinCall: (id: string) =>
    request<Envelope<{ call: VideoCall; join: CallJoin }>>(`/calls/${id}/rejoin`, { method: 'POST' })
      .then((r) => r.data),
  endCall: (id: string) =>
    request<Envelope<VideoCall>>(`/calls/${id}/end`, { method: 'POST' }).then((r) => r.data),
  getCallNotes: (id: string) =>
    request<Envelope<CallRecord>>(`/calls/${id}/notes`).then((r) => r.data),
  /** either field may be left out to keep what is saved */
  saveCallNotes: (
    id: string,
    body: { notes?: string; summary?: string; summarySource?: CallNotes['summarySource'] },
    /** the page is closing: let the request outlive it */
    closing = false,
  ) =>
    request<Envelope<CallNotes>>(`/calls/${id}/notes`, { method: 'PUT', body: JSON.stringify(body), keepalive: closing })
      .then((r) => r.data),
  /** what the other side has written since that message */
  getCallShared: (id: string, after = 0) =>
    request<Envelope<CallShared>>(`/calls/${id}/shared?after=${after}`).then((r) => r.data),
  sendCallMessage: (id: string, body: string) =>
    request<Envelope<CallMessage>>(`/calls/${id}/messages`, { method: 'POST', body: JSON.stringify({ body }) })
      .then((r) => r.data),
  /** a picture, as a data URL, filed on her record or kept with the call's notes */
  addCallPicture: (id: string, body: { image: string; kind: CallPicture['kind']; takenOn: string; board?: boolean }) =>
    request<Envelope<CallPicture>>(`/calls/${id}/pictures`, { method: 'POST', body: JSON.stringify(body) })
      .then((r) => r.data),
  removeCallPicture: (id: string, pictureId: string) =>
    request<void>(`/calls/${id}/pictures/${pictureId}`, { method: 'DELETE' }),
  /** this person's own words: as text, or a few seconds of sound for the server to turn into it */
  sendCallSpeech: (id: string, body: { text?: string; audio?: string; ago?: number; lang?: 'en' | 'bn' }) =>
    request<Envelope<{ text: string }>>(`/calls/${id}/speech`, { method: 'POST', body: JSON.stringify(body) })
      .then((r) => r.data),
  /** written and kept by the server; `missing`: only if there is none yet */
  draftCallSummary: (id: string, notes: string, lang: 'en' | 'bn', missing = false) =>
    request<Envelope<CallDraft>>(`/calls/${id}/summary-draft`, {
      method: 'POST',
      body: JSON.stringify({ notes, lang, missing }),
    }).then((r) => r.data),

  getWeather: (lat: number, lng: number) => {
    // rounded here too: nothing finer than ~11 km leaves the phone
    const q = new URLSearchParams({ lat: lat.toFixed(1), lng: lng.toFixed(1) });
    return request<Envelope<Weather>>(`/weather?${q}`).then((r) => r.data);
  },

  getHealthNews: (stage: string, language: 'en' | 'bn') => {
    const q = new URLSearchParams({ stage, language });
    return request<Envelope<HealthNewsArticle[]> & {
      meta: { state: 'ok' | 'unavailable' | 'not_configured'; day: string | null }
    }>(`/community/news?${q}`).then((r) => ({ articles: r.data, ...r.meta }));
  },

  /** the subjects her own readings, logs and symptoms point to */
  getInterests: (stage: string) =>
    request<Envelope<NewsSubject[]>>(`/community/interests?${new URLSearchParams({ stage })}`).then((r) => r.data),

  getPosts: (opts: { limit?: number; offset?: number; topic?: string } = {}) => {
    const q = new URLSearchParams();
    if (opts.limit) q.set('limit', String(opts.limit));
    if (opts.offset) q.set('offset', String(opts.offset));
    if (opts.topic && opts.topic !== 'All') q.set('topic', opts.topic);
    return request<Envelope<ServerPost[]> & {
      meta: { total: number; reasons: ReportReason[] }
    }>(
      `/community/posts?${q}`,
    ).then((r) => ({ posts: r.data, total: r.meta.total, reasons: r.meta.reasons }));
  },

  createPost: (body: { title: string; body?: string; topic?: string; image?: string }) =>
    request<Envelope<ServerPost>>('/community/posts', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  commentOnPost: (postId: string, body: string) =>
    request<Envelope<ServerPost>>(`/community/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }).then((r) => r.data),

  heartPost: (postId: string, delta: 1 | -1) =>
    request<Envelope<ServerPost>>(`/community/posts/${postId}/heart`, {
      method: 'POST',
      body: JSON.stringify({ delta }),
    }).then((r) => r.data),

  /**
   * Report a post or a comment. Rejects with a 409-backed FieldError when this
   * member has already reported the same thing, which the board treats as a
   * state rather than a failure.
   */
  reportContent: (
    target: 'posts' | 'comments',
    id: string,
    body: { reason: string; detail?: string },
  ) =>
    request<Envelope<{ id: string; state: string; reason: string }>>(
      `/community/${target}/${id}/report`,
      { method: 'POST', body: JSON.stringify(body) },
    ).then((r) => r.data),

  /* ------------------------------------------------------ moderation */

  /** The admin's queue, grouped by the item reported. */
  getReports: (state: 'open' | 'upheld' | 'dismissed' | 'all' = 'open') =>
    request<Envelope<ReportGroup[]> & { meta: { open: number; urgent: number } }>(
      `/moderation/reports?state=${state}`,
    ).then((r) => ({ groups: r.data, open: r.meta.open, urgent: r.meta.urgent })),

  /** Uphold or dismiss every open report against one item. */
  resolveReport: (
    target: 'post' | 'comment',
    id: string,
    body: { action: 'uphold' | 'dismiss'; note?: string },
  ) =>
    request<Envelope<{ target: string; id: string; action: string; reportsClosed: number }>>(
      `/moderation/${target}s/${id}/resolve`,
      { method: 'POST', body: JSON.stringify(body) },
    ).then((r) => r.data),

  /* --------------------------------------------------------- child */

  getChild: () => request<Envelope<ChildState | null>>('/child').then((r) => r.data),

  /**
   * The child's own daily check-in — feeds, wet nappies, sleep, temperature.
   *
   * Separate from the mother's log because they are two different people, and
   * a parent of a young child is asked both.
   */
  /** `lang` is for the flags, the only sentences in it. */
  getChildLog: (lang?: 'en' | 'bn') =>
    request<Envelope<ChildLogState>>(`/child/log${lang ? `?lang=${lang}` : ''}`).then((r) => r.data),

  /** Writes one field at a time; the model keeps the rest of the day intact. */
  saveChildLog: (patch: Record<string, number | string>, lang?: 'en' | 'bn') =>
    request<Envelope<{ today: ChildLogState['today']; flags: ChildLogState['flags'] }>>(
      `/child/log${lang ? `?lang=${lang}` : ''}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
    ).then((r) => r.data),

  toggleMilestone: (id: string) =>
    request<Envelope<Milestone[]>>(`/child/milestones/${id}`, { method: 'PATCH' })
      .then((r) => r.data),

  getVaccinations: () =>
    request<Envelope<Vaccination[]> & { meta: VaccinationStats }>('/vaccinations')
      .then((r) => ({ rows: r.data, stats: r.meta })),

  /** File a card as evidence for one dose. Returns the refreshed list. */
  uploadVaccinationCard: (id: string, body: {
    dataUrl: string; originalName?: string; title?: string; takenOn?: string;
  }) =>
    request<Envelope<Vaccination[]> & { meta: VaccinationStats }>(`/vaccinations/${id}/card`, {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => ({ rows: r.data, stats: r.meta })),

  markVaccinationDone: (id: string) =>
    request<Envelope<Vaccination[]> & { meta: VaccinationStats }>(`/vaccinations/${id}/done`, {
      method: 'PATCH',
    }).then((r) => ({ rows: r.data, stats: r.meta })),

  /** Take back a dose ticked by mistake. Deletes the completion, not the dose. */
  undoVaccinationDone: (id: string) =>
    request<Envelope<Vaccination[]> & { meta: VaccinationStats }>(`/vaccinations/${id}/done`, {
      method: 'DELETE',
    }).then((r) => ({ rows: r.data, stats: r.meta })),

  /* ---------------------------------------------- tailored vaccine plan */

  /** What the rules suggest for her and each child. `ai` says whether explanations exist. */
  getVaccinePlan: (lang: 'en' | 'bn') =>
    request<Envelope<VaccinePlan> & { meta: { ai: boolean } }>(`/vaccines/plan?lang=${lang}`)
      .then((r) => ({ plan: r.data, ai: r.meta.ai })),

  /** The AI explanation of that plan, or null when it is off or unavailable. */
  explainVaccinePlan: () =>
    request<Envelope<VaccineAdvice | null> & { meta: { ai: 'off' | 'ok' | 'unavailable' } }>('/vaccines/plan/explain')
      .then((r) => ({ advice: r.data, status: r.meta.ai })),

  /* ------------------------------------------- dashboard suggestions (AI) */

  /**
   * The rules' panels in, the merged panels out: the AI's suggestions (and
   * Infermedica's triage, when configured) added where they say something new.
   * How that went, and her doctor's reviews, are in `status`.
   */
  getAiInsights: (rules: Record<InsightPanelKey, { title: string; detail: string; tone: string }[]>) =>
    request<Envelope<AiInsights> & { meta: AiInsightStatus }>('/insights/ai', {
      method: 'POST',
      body: JSON.stringify({ rules }),
    }).then((r) => ({ insights: r.data, status: r.meta })),

  /* --------------------------------------------- AI plan, consent, reviews */

  getPlans: () => request<Envelope<{ ready: boolean; plans: AiPlan[] }>>('/plans').then((r) => r.data),
  getCompanion: () => request<Envelope<CompanionState>>('/ai/companion').then((r) => r.data),
  tellCompanion: (text: string) =>
    request<Envelope<CompanionReply>>('/ai/companion', { method: 'POST', body: JSON.stringify({ text }) }).then((r) => r.data),
  clearCompanion: () => request<Envelope<CompanionState>>('/ai/companion', { method: 'DELETE' }).then((r) => r.data),
  getAiPlan: () => request<Envelope<AiPlanOverview>>('/ai/plan').then((r) => r.data),
  setCompanionConsent: (yes: boolean) =>
    request<Envelope<AiPlanOverview>>('/ai/companion/consent', { method: 'PUT', body: JSON.stringify({ yes }) }).then((r) => r.data),
  setAiConsent: (yes: boolean) =>
    request<Envelope<AiPlanOverview>>('/ai/consent', { method: 'PUT', body: JSON.stringify({ yes }) }).then((r) => r.data),
  requestAiPlan: (plan: PlanId) =>
    request<Envelope<AiPlanOverview>>('/ai/plan/request', { method: 'POST', body: JSON.stringify({ plan }) }).then((r) => r.data),
  withdrawAiPlan: () =>
    request<Envelope<AiPlanOverview>>('/ai/plan/request', { method: 'DELETE' }).then((r) => r.data),
  getAiFiles: () => request<Envelope<AiFiles>>('/ai/file').then((r) => r.data),

  getAiReviews: () => request<Envelope<DoctorReview[]>>('/ai/reviews').then((r) => r.data),
  decideAiReview: (id: string, body: { action: 'share' | 'close'; message?: string }) =>
    request<Envelope<DoctorReview[]>>(`/ai/reviews/${id}/decide`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),

  adminPlans: () => request<Envelope<PlanBoard>>('/admin/plans').then((r) => r.data),
  activatePlan: (id: string, body: { months: number; note?: string; amountBdt?: number }) =>
    request<Envelope<PlanBoard>>(`/admin/plans/${id}/activate`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),
  endPlan: (id: string) =>
    request<Envelope<PlanBoard>>(`/admin/plans/${id}/end`, { method: 'POST', body: '{}' }).then((r) => r.data),

  /** Her answers to the tailoring questions. Returns the recalculated plan. */
  saveVaccineAnswers: (answers: Record<string, string | null>, lang: 'en' | 'bn') =>
    request<Envelope<VaccinePlan> & { meta: { ai: boolean } }>(`/vaccines/answers?lang=${lang}`, {
      method: 'PATCH',
      body: JSON.stringify({ answers }),
    }).then((r) => ({ plan: r.data, ai: r.meta.ai })),

  /** A linked clinician reading a patient's plan. */
  getPatientVaccinePlan: (patientId: string) =>
    request<Envelope<VaccinePlan>>(`/patients/${patientId}/vaccine-plan`).then((r) => r.data),

  /** A linked clinician overruling one item. `clear` removes their decision. */
  decidePatientVaccine: (patientId: string, body: {
    vaccineId: string; childId: string | null;
    decision: 'recommend' | 'not-needed' | 'postpone' | 'given' | 'clear';
    note?: string | null; until?: string | null;
  }) =>
    request<Envelope<VaccinePlan>>(`/patients/${patientId}/vaccine-plan/decision`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  /* --------------------------------------------------- emergency SOS */

  getSosState: () =>
    request<Envelope<{
      active: SosAlert | null; contacts: Guardian[]; history: SosAlert[]; emergencyNumber: string;
    }>>('/sos').then((r) => r.data),

  setEmergencyNumber: (number: string) =>
    request<Envelope<{ emergencyNumber: string }>>('/sos/emergency-number', {
      method: 'PATCH',
      body: JSON.stringify({ number }),
    }).then((r) => r.data.emergencyNumber),

  raiseSos: (body: { lat?: number; lng?: number; accuracy?: number; locationNote?: string }) =>
    request<Envelope<SosAlert>>('/sos', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  /** Her place while the alert is open; null once it is closed. */
  async moveSos(id: string, body: { lat: number; lng: number; accuracy?: number }): Promise<SosAlert | null> {
    const res = await send(`/sos/${id}/location`, {
      method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
    });
    if (res.status === 404 || res.status === 401) return null;
    if (!res.ok) throw new Error('The location was not sent');
    return (await res.json()).data as SosAlert;
  },

  closeSos: (id: string, status: 'safe' | 'cancelled') =>
    request<Envelope<SosAlert>>(`/sos/${id}/close`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }).then((r) => r.data),

  getGuardians: () => request<Envelope<Guardian[]>>('/guardians').then((r) => r.data),

  addGuardian: (body: { name: string; relation?: string; phone?: string }) =>
    request<Envelope<Guardian>>('/guardians', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  /** Eight digits to pair this guardian's phone with, for a day. */
  guardianCode: (id: string) =>
    request<Envelope<{ code: string; until: string }>>(`/guardians/${id}/code`, { method: 'POST' }).then((r) => r.data),

  /** Their phone stops working with her account; they stay on the list. */
  revokeGuardian: (id: string) =>
    request<Envelope<Guardian>>(`/guardians/${id}/revoke`, { method: 'POST' }).then((r) => r.data),

  removeGuardian: (id: string) => request<void>(`/guardians/${id}`, { method: 'DELETE' }),

  /**
   * The health report, as PDF bytes.
   *
   * Fetched rather than linked so the button can show that something is
   * happening — the server draws charts and embeds every filed document, which
   * takes long enough that a silent link feels broken.
   *
   * `patientId` switches it from "my record" to "this patient's", which is the
   * only difference between the mother's copy and the clinician's.
   */
  async getReport(patientId?: string): Promise<{ blob: Blob; filename: string }> {
    const path = patientId ? `/patients/${patientId}/report.pdf` : '/report.pdf';
    const res = await send(path);
    if (!res.ok) {
      let message = 'Could not build the report';
      try { message = (await res.json())?.error ?? message; } catch { /* not JSON */ }
      throw new Error(message);
    }
    const disposition = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disposition);
    return { blob: await res.blob(), filename: match?.[1] ?? 'maternalcare-report.pdf' };
  },

  /** Open alerts across the clinician's caseload. */
  getDoctorSos: (doctorId: string) =>
    request<Envelope<SosAlert[]>>(`/doctors/${doctorId}/sos`).then((r) => r.data),

  /* --------------------------------------- prescriptions & reports */

  getDocuments: (kind?: DocumentKind) =>
    request<Envelope<CareDocument[]> & { meta: Record<DocumentKind, number> }>(
      `/documents${kind ? `?kind=${kind}` : ''}`,
    ).then((r) => ({ documents: r.data, counts: r.meta })),

  /** `dataUrl` is the base64 payload produced by FileUpload. */
  uploadDocument: (body: {
    kind: DocumentKind; title: string; note?: string;
    dataUrl: string; originalName?: string; takenOn?: string;
  }) => request<Envelope<CareDocument>>('/documents', {
    method: 'POST',
    body: JSON.stringify(body),
  }).then((r) => r.data),

  /** May a prescription be read for her, and what she has not looked at yet. */
  getRxState: () => request<Envelope<RxState>>('/prescriptions').then((r) => r.data),
  setRxConsent: (yes: boolean) =>
    request<Envelope<AiPlanOverview>>('/prescriptions/consent', { method: 'PUT', body: JSON.stringify({ yes }) }).then((r) => r.data),
  /** A list for her to check. The server keeps nothing of it. */
  readPrescription: (body: { dataUrl: string; takenOn: string }) =>
    request<Envelope<{ status: RxStatus; reading?: ReadPrescription | null; left?: number }>>('/prescriptions/read', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),
  /** The paper with what she left on the list. `tz` is getTimezoneOffset(), so 8:00 is 8:00 where she is. */
  addPrescription: (body: { title: string; dataUrl: string; originalName?: string; takenOn?: string; tz: number; taken?: Taken }) =>
    request<Envelope<{ document: CareDocument; reminders: number }>>('/prescriptions', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),
  seenPrescriptions: () => request<void>('/prescriptions/seen', { method: 'POST' }),
  getTakenFrom: (documentId: string) => request<Envelope<TakenPaper | null>>(`/prescriptions/${documentId}`).then((r) => r.data),

  /** May a test report be read for her, and the ones she has not dealt with yet. */
  getReportState: () => request<Envelope<ReportState>>('/report-readings').then((r) => r.data),
  setReportConsent: (yes: boolean) =>
    request<Envelope<AiPlanOverview>>('/report-readings/consent', { method: 'PUT', body: JSON.stringify({ yes }) }).then((r) => r.data),
  /** Papers already on her record, read together. The reading goes on without her. */
  readReports: (documentIds: string[]) =>
    request<Envelope<{ status: RxStatus }>>('/report-readings', { method: 'POST', body: JSON.stringify({ documentIds }) }).then((r) => r.data),
  readReportAgain: (id: string) => request<Envelope<{ status: RxStatus }>>(`/report-readings/${id}/again`, { method: 'POST' }).then((r) => r.data),
  confirmReport: (id: string, body: ReportConfirm) =>
    request<Envelope<{ logged: number }>>(`/report-readings/${id}/confirm`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.data),
  dismissReport: (id: string) => request<void>(`/report-readings/${id}`, { method: 'DELETE' }),
  getTakenFromReport: (documentId: string) => request<Envelope<ReportTaken | null>>(`/report-readings/of/${documentId}`).then((r) => r.data),

  deleteDocument: (id: string) => request<void>(`/documents/${id}`, { method: 'DELETE' }),

  /** A clinician reading a patient's filed prescriptions and reports. */
  getPatientDocuments: (patientId: string) =>
    request<Envelope<CareDocument[]> & { meta: Record<DocumentKind, number> }>(
      `/patients/${patientId}/documents`,
    ).then((r) => ({ documents: r.data, counts: r.meta })),

  /**
   * A clinician filing a scan or result onto a patient's record. `uploadedBy`
   * is what tells the two of them apart on the timeline.
   */
  uploadPatientDocument: (patientId: string, body: {
    kind: DocumentKind; title: string; note?: string;
    dataUrl: string; originalName?: string; takenOn?: string; uploadedBy: string;
  }) => request<Envelope<CareDocument>>(`/patients/${patientId}/documents`, {
    method: 'POST',
    body: JSON.stringify(body),
  }).then((r) => r.data),

  /* ------------------------------------------------------- messaging */

  /** Doctors this mother is entitled to write to. */
  getCareTeam: () => request<Envelope<CareTeamMember[]>>('/care-team').then((r) => r.data),

  getThreads: () =>
    request<Envelope<MotherThread[]> & { meta: { unread: number } }>('/messages')
      .then((r) => ({ threads: r.data, unread: r.meta.unread })),

  /** Fetching a thread also marks the other side's lines as read. */
  getThread: (doctorId: string) =>
    request<Envelope<Message[]>>(`/messages/${doctorId}`).then((r) => r.data),

  /**
   * Send a line. `kind` decides what it is; an image rides as a data URL.
   *
   * The link rule is refused server-side with 422 and its own code, so the
   * chat can show a dialog explaining who arranges calls rather than a bare
   * error string.
   */
  async sendMessage(
    doctorId: string,
    body: string,
    opts: { kind?: MessageKind; image?: string } = {},
  ) {
    const res = await send('/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctorId, body, ...opts }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json.error ?? `Send failed (${res.status})`) as Error & {
        code?: string; hint?: string;
      };
      err.code = json.code;
      err.hint = json.hint;
      throw err;
    }
    return json.data as Message;
  },

  /* clinician side of the same conversation */
  getDoctorThreads: (doctorId: string) =>
    request<Envelope<DoctorThread[]> & { meta: { unread: number } }>(`/doctors/${doctorId}/threads`)
      .then((r) => ({ threads: r.data, unread: r.meta.unread })),

  getDoctorThread: (doctorId: string, patientId: string) =>
    request<Envelope<Message[]>>(`/doctors/${doctorId}/threads/${patientId}`).then((r) => r.data),

  sendAsDoctor: (doctorId: string, patientId: string, body: string) =>
    request<Envelope<Message>>(`/doctors/${doctorId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ patientId, body }),
    }).then((r) => r.data),
};

export type ApiStatus = 'loading' | 'online' | 'offline';
