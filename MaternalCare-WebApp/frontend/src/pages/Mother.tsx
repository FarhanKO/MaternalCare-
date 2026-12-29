import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity, ArrowRight, Baby, Check, ChevronLeft, ChevronRight, FileText,
  CalendarClock, Droplet, HeartPulse, Lightbulb, Milk, Minus, Moon, Plus, RefreshCw,
  ShieldAlert, Smile, Sparkles, Stethoscope, TrendingUp, } from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart,
  Pie, PieChart, PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer, Tooltip,
  XAxis, YAxis,
} from 'recharts';
import { Navbar } from '@/components/landing/Navbar';
import { Footer } from '@/components/landing/Footer';
import { SymptomModal } from '@/components/mother/SymptomModal';
import { AppointmentModal } from '@/components/mother/AppointmentModal';
import { ExerciseSuggestions } from '@/components/mother/ExerciseSuggestions';
import type { ReminderKind } from '@/data/reminders';
import { MotherTabs, type MotherTab } from '@/components/mother/MotherTabs';
import { CommunitySection } from '@/components/mother/CommunitySection';
import { FindDoctorSection } from '@/components/mother/FindDoctorSection';
import { RemindersSection } from '@/components/mother/RemindersSection';
import { VaccinationRecord } from '@/components/mother/VaccinationRecord';
import { CarePlan } from '@/components/mother/CarePlan';
import { RiskPanel } from '@/components/mother/RiskPanel';
import { StageHero } from '@/components/mother/StageHero';
import { StageJourney } from '@/components/stage/StageJourney';
import { useStageJourney, type StageJourneyHandle } from '@/components/stage/useStageJourney';
import { WidgetSection } from '@/components/mother/WidgetSection';
import { isNative } from '@/lib/native';
import { syncWidget, type WidgetInput } from '@/lib/widget';
import { notifyNow, syncNotifications } from '@/lib/localReminders';
import { flushPanels, loggedToday, readingsDone } from '@/lib/panels';
import { useAuth } from '@/lib/auth';
import { ChildVitals } from '@/components/mother/ChildVitals';
import { ProfileModal } from '@/components/mother/ProfileModal';
import { SosModal } from '@/components/mother/SosModal';
import { UrgentCare } from '@/components/mother/UrgentCare';
import { AppreciationPopup } from '@/components/mother/AppreciationPopup';
import { markSeen, notesFor, shouldAutoOpen, useWeather } from '@/lib/appreciation';
import { WeightGainCard } from '@/components/mother/WeightGainCard';
import { GoodToKnow, InsightPair } from '@/components/mother/InsightPanels';
import { buildPanels } from '@/lib/insights';
import { useAiInsights } from '@/hooks/useAiInsights';
import { DoctorReviews } from '@/components/mother/DoctorReviews';
import { CompanionCard } from '@/components/mother/CompanionCard';
import { BeamsBackground } from '@/components/ui/BeamsBackground';
import { DailyCheckIn } from '@/components/mother/DailyCheckIn';
import { OutOfRange, RangeChip } from '@/components/mother/OutOfRange';
import { ReportButton } from '@/components/ui/ReportButton';
import { NotificationBell } from '@/components/mother/NotificationBell';
import { PrescriptionTaken } from '@/components/mother/PrescriptionTaken';
import { PRESCRIPTION_SAVED, type TakenPaper } from '@/data/prescription';
import { REPORT_READY, REPORT_SAVED } from '@/data/reportReading';
import { rhythmFor, todayISO } from '@/lib/checkin';
import { useStillDue } from '@/lib/putAway';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useVitalSeries } from '@/hooks/useVitalSeries';
import { usePregnancy } from '@/hooks/usePregnancy';
import { useProfile } from '@/context/ProfileContext';
import { INTENSITY_LABEL, isPrivate, isUrgent, nameIn, shownNames } from '@/data/symptoms';
import { assessChild, assessPerson, personFrom } from '@/lib/person';
import { atLeast, CHILD_ASKED, type Readings } from '@clinical';
import { collapseSeries, countdown, formatTime, KIND_COLOR, upcoming } from '@/data/reminders';
import {
  buildAdvice, buildForecast, buildReport, childSleepTone, doctorReport, feedsTone, kickStatus,
  moodTone, TONE_CLASS, TONE_DOT, waterTone,
  WATER_GOAL, type Tone,
} from '@/lib/health';
import { useCauses } from '@/lib/causes';
import { dayNoteFor, greetingFor } from '@/lib/greeting';
import { GlassCard } from '@/components/ui/GlassCard';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { NumberField } from '@/components/ui/NumberField';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { CalmReveals, Reveal } from '@/components/ui/Reveal';
import { cn } from '@/lib/cn';
import { api, type NewsSubject } from '@/lib/api';
import { FOCUS_FOR_STAGE } from '@/data/onboarding';
import type { SosAlert } from '@/data/sos';
import type {
  ChildLogState, ChildState, DailyLogEntry, FetalSizePoint, Vaccination, VaccinationStats,
} from '@/data/records';
import { savedName, useT, type TKey } from '@/i18n';

/* ---------------- palette for charts ---------------- */
const C = {
  brand: '#3f66f0',
  brand2: '#5b83fb',
  aqua: '#22b8c4',
  peach: '#fb7534',
  rose: '#f2789f',
  mint: '#2fbf9b',
  gold: '#f6b93b',
  violet: '#8b7bf3',
  ink: '#9aa3ba',
};

/* ---------------- mock data ---------------- */
/*
 * WEEK_DAYS and FACTS lived here: a calendar strip fixed at the 15th to the
 * 21st, and five tiles reading "Due date Apr 2 · Days to go 98 · Length
 * 35.6 cm · Weight 760 g · Heartbeat 148 bpm". None of it came from her
 * record, and all of it contradicted the record — which had her due in
 * November, 73 days out, carrying something the size of an eggplant. The
 * heartbeat had never been measured at all. They are gone; StageHero builds
 * the same tiles from `pregnancy`, `child` and her logged weight.
 */

const MOODS: { name: string; face: string; note: TKey; tint: string }[] = [
  { name: 'Happy', face: '😊', note: 'dash.lovelyHappinessIsGood', tint: '#f6b93b' },
  { name: 'Calm', face: '😌', note: 'dash.calmAndRestedKeep', tint: '#3f66f0' },
  { name: 'Loved', face: '🥰', note: 'dash.feelingSupportedMakesA', tint: '#f2789f' },
  { name: 'Neutral', face: '🙂', note: 'dash.aSteadyOrdinaryDay', tint: '#8b7bf3' },
  { name: 'Tired', face: '😴', note: 'dash.restWhenYouCan', tint: '#22b8c4' },
  { name: 'Anxiety', face: '😰', note: 'dash.trySlowBreathingYour', tint: '#fb7534' },
  { name: 'Sad', face: '😢', note: 'dash.beGentleWithYourself', tint: '#5b83fb' },
  { name: 'Stress', face: '😣', note: 'dash.pauseAndStretchTell', tint: '#e5484d' },
  { name: 'Angry', face: '😠', note: 'dash.itIsAllRight', tint: '#c62f4b' },
];

/*
 * Six fixture arrays lived here — WEIGHT, BP, HR, SLEEP, MOOD and a FUNDAL
 * height series. Five were rendered by nothing at all and were simply dead.
 * FUNDAL was drawn as a real chart behind a "Sample" pill: fundal height is a
 * measurement a midwife takes with a tape, and this app has never collected
 * it, so the line was invented. Labelling invented data as a sample does not
 * make it a measurement, and the chart is gone rather than relabelled.
 *
 * GROWTH went too. It plotted fetal length and weight by week from numbers
 * typed here, which drifted from SIZE_BY_WEEK in pregnancyModel — the table
 * that produces the size shown on her hero. The chart now reads that table
 * through the API, so the badge and the curve cannot disagree.
 */

/**
 * What the vitals page is for, per life stage.
 *
 * The readings themselves are the same four numbers whoever is logging them —
 * blood pressure, glucose, weight, temperature — but what they are *for*
 * changes completely, and a page that opens with the same sentence for all
 * four is telling three of them something slightly untrue.
 */
/** What the page is about, per stage — it is not a pregnancy for three of them. */
const EYEBROW: Record<string, TKey> = {
  pregnant: 'eyebrow.pregnant',
  planning: 'eyebrow.planning',
  'new-mother': 'eyebrow.new-mother',
  parent: 'eyebrow.parent',
  loss: 'eyebrow.loss',
  general: 'eyebrow.general',
};

const VITALS_INTRO = ['pregnant', 'planning', 'new-mother', 'parent', 'loss'] as const;
const introOf = (stage: string) => VITALS_INTRO.find((x) => x === stage) ?? 'pregnant';

/* ---------------- shared bits ---------------- */
function Tip({ active, payload, label, unit }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl border border-white/70 bg-white/85 px-3.5 py-2.5 text-xs shadow-glass backdrop-blur-xl">
      {label != null && <div className="mb-1 font-semibold text-ink-muted">{label}</div>}
      {payload.map((p: any, i: number) => (
        <div key={i} className="flex items-center gap-2 font-semibold text-ink">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.fill }} />
          {p.name}: {p.value}{unit ? ` ${unit}` : ''}
        </div>
      ))}
    </div>
  );
}

const axisTick = { fontSize: 11, fill: C.ink, fontWeight: 600 };

function ChartCard({
  title, sub, icon: Icon, tint = C.brand, right, span, children,
}: {
  title: string; sub?: string; icon: any; tint?: string; right?: React.ReactNode;
  span?: '2' | '3'; children: React.ReactNode;
}) {
  return (
    <Reveal className={cn(span === '2' && 'md:col-span-2', span === '3' && 'md:col-span-2 xl:col-span-3')}>
      <GlassCard float className="flex h-full flex-col p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-xl" style={{ background: `${tint}1f`, color: tint }}>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <div>
              <div className="text-sm font-bold leading-tight text-ink">{title}</div>
              {sub && <div className="text-xs text-ink-muted">{sub}</div>}
            </div>
          </div>
          {right}
        </div>
        <div className="mt-4 flex-1">{children}</div>
      </GlassCard>
    </Reveal>
  );
}

/**
 * Stands in for a chart that has nothing to draw yet. A chart axis with no
 * series on it reads as a bug; saying there is nothing logged does not.
 */
function NoReadings({ text, height = 190 }: { text: string; height?: number }) {
  const { t } = useT();
  return (
    <div
      style={{ height }}
      className="grid place-items-center rounded-2xl border border-dashed border-ink/12 px-4 text-center"
    >
      <div>
        <div className="text-[13px] font-bold text-ink-soft">{text}</div>
        <div className="mt-0.5 text-[11px] text-ink-faint">{t('vitals.none.sub')}</div>
      </div>
    </div>
  );
}

/**
 * Marks a chart the database cannot yet back. These are real antenatal
 * measurements with no column behind them — better to say so on the card than
 * to let a demo series pass for her own readings.
 */

function Legend({ items }: { items: { label: string; color: string; dash?: boolean }[] }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: it.dash ? 'transparent' : it.color, border: it.dash ? `2px dashed ${it.color}` : undefined }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/* ---------------- interactive insight cards ---------------- */
function StepButton({ onClick, label, children, disabled }: {
  onClick: () => void; label: string; children: React.ReactNode; disabled?: boolean;
}) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      whileTap={{ scale: 0.88 }}
      transition={{ type: 'spring', stiffness: 400, damping: 20 }}
      className="grid h-8 w-8 flex-none place-items-center rounded-xl border border-white/70 bg-white/80 text-ink-soft shadow-soft transition-colors hover:bg-white hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </motion.button>
  );
}

/** Shown until she picks one. "Calm" used to be filled in for her. */
const NO_MOOD: (typeof MOODS)[number] = { name: 'Not logged', face: '·', note: 'dash.howIsTodayUse', tint: '#8a93a8' };

/** Today's mood — ‹ › cycles through the mood list with a spring swap. */
function MoodCard({ i, setI }: { i: number | null; setI: (v: number) => void }) {
  const { t } = useT();
  const dir = useRef<1 | -1>(1);
  const mood = i === null ? NO_MOOD : MOODS[i];
  const go = (d: 1 | -1) => {
    dir.current = d;
    setI(i === null ? (d === 1 ? 0 : MOODS.length - 1) : (i + d + MOODS.length) % MOODS.length);
  };

  return (
    <GlassCard float className="flex h-full flex-col p-5">
      <div className="flex items-center gap-2">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl" style={{ background: `${mood.tint}1f`, color: mood.tint }}>
          <Smile className="h-5 w-5" />
        </span>
        <div className="text-sm font-bold text-ink">{t('dash.todaysMood')}</div>
      </div>

      {/* ‹ face + name › */}
      <div className="mt-3 flex items-center gap-2">
        <StepButton onClick={() => go(-1)} label={t('dash.previousMood')}><ChevronLeft className="h-4 w-4" /></StepButton>

        <div className="flex min-w-0 flex-1 items-center justify-center gap-2.5">
          {i !== null && (
          <div className="relative h-11 w-11 flex-none overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.div
                key={mood.name}
                initial={{ opacity: 0, y: dir.current * 22, scale: 0.7 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: dir.current * -22, scale: 0.7 }}
                transition={{ type: 'spring', stiffness: 260, damping: 22, mass: 0.6 }}
                className="absolute inset-0 grid place-items-center text-[38px] leading-none"
              >
                {mood.face}
              </motion.div>
            </AnimatePresence>
          </div>
          )}
          {/* as tall as its words: a fixed line cut them top and bottom on a narrow phone */}
          <div className="relative grid min-h-11 min-w-0 flex-1 items-center overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.div
                key={mood.name}
                initial={{ opacity: 0, x: dir.current * 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: dir.current * -14 }}
                transition={{ duration: 0.2 }}
                className={cn('min-w-0 [grid-area:1/1]', i === null
                  ? 'text-center text-[15px] font-bold leading-snug'
                  : 'text-lg font-extrabold leading-snug')}
                style={{ color: mood.tint }}
              >
                {i === null ? t('dash.moodNone') : savedName(t, mood.name)}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        <StepButton onClick={() => go(1)} label={t('dash.nextMood')}><ChevronRight className="h-4 w-4" /></StepButton>
      </div>

      {/* dots */}
      <div className="mt-3 flex items-center justify-center gap-1.5">
        {MOODS.map((m, idx) => (
          <button
            key={m.name}
            aria-label={savedName(t, m.name)}
            onClick={() => { dir.current = idx > (i ?? -1) ? 1 : -1; setI(idx); }}
            className={cn('h-1.5 rounded-full transition-all', idx === i ? 'w-5' : 'w-1.5 bg-ink/15 hover:bg-ink/30')}
            style={idx === i ? { background: mood.tint } : undefined}
          />
        ))}
      </div>

      <div className={cn('mt-3 rounded-xl px-3 py-2 text-[11px] font-semibold leading-relaxed ring-1', TONE_CLASS[i === null ? 'info' : moodTone(mood.name)])}>
        {i === null ? t('dash.moodNoneNote') : t(mood.note)}
      </div>
    </GlassCard>
  );
}

/** Counter card with − / + controls and a value-driven message box. */
function CounterCard({
  icon: Icon, title, sub, tint, value, setValue, step, min, max, unit, message, extra,
}: {
  icon: any; title: string; sub: string; tint: string;
  /** null: not logged yet, which is not the same as 0 */
  value: number | null;
  setValue: (v: number) => void; step: number; min: number; max: number;
  /** shown under the number: L, h */
  unit?: string;
  message: (v: number | null) => { text: string; tone: Tone };
  extra?: React.ReactNode;
}) {
  const { t } = useT();
  /** what she typed cannot be right; nothing was saved */
  const [wrong, setWrong] = useState(false);
  // a new box, so a number that was not kept does not stay in it
  const [box, setBox] = useState(0);
  const bump = (d: 1 | -1) => {
    setWrong(false);
    // two decimals: water moves by 0.25, and one decimal turned 1.25 into 1.3
    const next = value === null ? (d === 1 ? min + step : min) : value + d * step;
    setValue(Math.min(max, Math.max(min, +next.toFixed(2))));
  };
  const typed = (v: number | undefined) => {
    const ok = v !== undefined && v >= min && v <= max;
    setWrong(v !== undefined && !ok);
    if (!ok) { setBox((b) => b + 1); return; }
    const next = step === 1 ? Math.round(v) : +v.toFixed(2);
    if (next !== value) setValue(next);
    else if (next !== v) setBox((b) => b + 1);
  };
  const msg = wrong ? { text: t('dash.numberBetween', { min, max }), tone: 'warn' as Tone } : message(value);

  return (
    <GlassCard float className="flex h-full flex-col p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl" style={{ background: `${tint}1f`, color: tint }}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="flex items-center gap-1.5">
          {extra}
          <StepButton onClick={() => bump(-1)} label={t('dash.decrease', { title })} disabled={value !== null && value <= min}>
            <Minus className="h-4 w-4" />
          </StepButton>
          {/* tap it and type: 2 to 40 should not take thirty-eight presses */}
          <div className="relative">
            <NumberField
              key={box}
              value={value ?? undefined}
              onDone={typed}
              placeholder="—"
              aria-label={title}
              className="h-10 w-14 cursor-text rounded-xl border border-brand-200 bg-white text-center text-lg font-extrabold tabular-nums text-ink outline-none transition placeholder:text-ink-faint focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15"
            />
            {unit && <span className="absolute inset-x-0 top-full text-center text-[10px] font-bold text-ink-faint">{unit}</span>}
          </div>
          <StepButton onClick={() => bump(1)} label={t('dash.increase', { title })} disabled={value !== null && value >= max}>
            <Plus className="h-4 w-4" />
          </StepButton>
        </div>
      </div>

      <div className="mt-4 text-sm font-bold text-ink">{title}</div>
      <div className="text-xs text-ink-muted">{sub}</div>

      <motion.div
        key={msg.tone}
        initial={{ opacity: 0.4 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        className={cn('mt-3 rounded-xl px-3 py-2 text-[11px] font-semibold leading-relaxed ring-1', TONE_CLASS[msg.tone])}
      >
        {msg.text}
      </motion.div>
    </GlassCard>
  );
}

/** "an avocado", "a banana" — the size comparison reads as a phrase, not a label. */
const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

/* ---------------- the wide pregnancy arc (spans the full card) ---------------- */
/*
 * PregnancyArc moved into StageHero, where it takes the whole `pregnancy`
 * object instead of a bare week number. It had "Second trimester", "Due ·
 * Apr 2" and "Butternut squash · 35.6 cm · 760 g" written into its markup,
 * so it announced the second trimester to a mother the model had placed in
 * the third.
 */

/* ---------------- page ---------------- */
export function Mother() {
  /*
   * Everything below is worked out from her stage and her dates, in a dozen
   * requests. After a change the page is drawn anew instead of each being
   * told to look again; the pop-up stands outside it and stays.
   */
  const { handle, round, popup } = useStageJourney();
  return (
    <CalmReveals>
      <MotherPortal key={round} journey={handle} />
      <StageJourney {...popup} />
    </CalmReveals>
  );
}

function MotherPortal({ journey }: { journey: StageJourneyHandle }) {
  const navigate = useNavigate();
  /*
   * Mood, kicks and hydration are hers to report and are stored per day.
   * They were useState, so every figure reset on refresh and nothing could
   * be charted. Local state still drives the UI for instant feedback; each
   * change is written through, debounced so holding "+" is one request.
   */
  const [kicks, setKicksLocal] = useState<number | null>(null);
  const [water, setWaterLocal] = useState<number | null>(null);
  const [moodIdx, setMoodIdxLocal] = useState<number | null>(null);
  const [logLoaded, setLogLoaded] = useState(false);
  const saveTimer = useRef<number | null>(null);
  type LogPatch = { mood?: string; kicks?: number; waterLitres?: number };
  /** changed, not yet sent */
  const pending = useRef<LogPatch>({});
  /** goes up after every save, so the risk and the plan are read again */
  const [stamp, setStamp] = useState(0);
  const bump = useCallback(() => setStamp((n) => n + 1), []);

  /** Puts today's stored entry on the cards, except what she has just changed. */
  const applyLog = useCallback((today: DailyLogEntry) => {
    if (today.date && today.date !== todayISO()) return;
    const waiting = pending.current;
    if (today.kicks != null && waiting.kicks === undefined) setKicksLocal(today.kicks);
    if (today.waterLitres != null && waiting.waterLitres === undefined) setWaterLocal(today.waterLitres);
    if (today.mood && waiting.mood === undefined) {
      const i = MOODS.findIndex((m) => m.name === today.mood);
      if (i >= 0) setMoodIdxLocal(i);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    // presses on a notification that are still waiting go first, so they are in what comes back
    const read = () => flushPanels().then(() => api.getDailyLog())
      .then(({ today }) => {
        if (cancelled) return;
        applyLog(today);
        setLogLoaded(true);
      })
      .catch(() => { if (!cancelled) setLogLoaded(true); });   // offline: nothing is shown as logged
    void read();
    // in the app: a glass or a mood may have been logged from a notification meanwhile
    const again = () => { if (document.visibilityState === 'visible') void read(); };
    if (isNative) document.addEventListener('visibilitychange', again);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', again); };
  }, [applyLog]);

  /*
   * One timer, one growing patch. Each change used to replace the last, so a
   * mood picked within a second of a kick count threw the count away.
   */
  const queueSave = (patch: LogPatch) => {
    if (!logLoaded) return;               // never write before the first read
    pending.current = { ...pending.current, ...patch };
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const send = pending.current;
      pending.current = {};
      api.saveDailyLog(send).then(bump).catch(() => { /* offline — applies this session */ });
    }, 600);
  };

  const setKicks = (v: number) => { setKicksLocal(v); queueSave({ kicks: v }); };
  const setWater = (v: number) => { setWaterLocal(v); queueSave({ waterLitres: v }); };
  const setMoodIdx = (i: number) => {
    setMoodIdxLocal(i);
    queueSave({ mood: MOODS[i]?.name });
  };
  const [logOpen, setLogOpen] = useState(false);
  const [apptOpen, setApptOpen] = useState(false);
  /** set when a reminders card opened the popup on its own kind's page */
  const [apptKind, setApptKind] = useState<{ kind: ReminderKind; choices?: ReminderKind[] } | null>(null);
  const [exerciseOpen, setExerciseOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const urlTab = params.get('tab') as MotherTab | null;
  const TABS: MotherTab[] = ['dashboard', 'vitals', 'reminders', 'care', 'community'];
  const [tab, setTabState] = useState<MotherTab>(
    urlTab && TABS.includes(urlTab) ? urlTab : 'dashboard',
  );
  // Mount each section on first visit, then keep it mounted while switching tabs.
  const [visitedTabs, setVisitedTabs] = useState<Set<MotherTab>>(() => new Set([tab]));
  /** counting the open one, so it is drawn with the switch and not a blank frame after it */
  const mounted = (t: MotherTab) => t === tab || visitedTabs.has(t);
  /*
   * Each section keeps its own place on the page. They share one scroll bar,
   * so opening a short section from far down a long one used to land her
   * wherever the browser clamped to, partway through or at the footer.
   */
  const scrollAt = useRef<Partial<Record<MotherTab, number>>>({});
  const lastTab = useRef(tab);
  useLayoutEffect(() => {
    if (lastTab.current === tab) return;
    lastTab.current = tab;
    window.scrollTo({ top: scrollAt.current[tab] ?? 0, behavior: 'instant' });
  }, [tab]);
  // keep the URL in step so sections are linkable and survive a refresh
  const setTab = (t: MotherTab) => {
    scrollAt.current[tab] = window.scrollY;
    setTabState(t);
    setParams(t === 'dashboard' ? {} : { tab: t }, { replace: true });
  };
  useEffect(() => {
    if (urlTab && urlTab !== tab && TABS.includes(urlTab)) setTabState(urlTab);
  }, [urlTab]);
  useEffect(() => {
    setVisitedTabs((visited) => visited.has(tab) ? visited : new Set(visited).add(tab));
  }, [tab]);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [liveAlert, setLiveAlert] = useState<SosAlert | null>(null);
  const profile = useProfile();

  // an alert raised in a previous visit should still show as live on return
  useEffect(() => {
    api.getSosState().then((s) => setLiveAlert(s.active)).catch(() => setLiveAlert(null));
  }, []);
  // 'general' has no reading set of its own — fall back to the pregnancy one
  const communityStage = profile.stage === 'general' ? 'pregnant' : profile.stage;

  // persisted state lives in the Express/Postgres Model layer
  const {
    symptoms, childSymptoms: childSymptomRows, reminders,
    saveSymptoms, saveChildSymptoms, endSymptomEntry, changeReminders, reloadReminders,
  } = useDashboardData();
  // the trend charts, built from her stored readings rather than fixtures
  const vitals = useVitalSeries();
  // the check-in sheet writes the same row the cards above show
  useEffect(() => { if (vitals.loaded && !vitals.offline) applyLog(vitals.today); }, [vitals.loaded, vitals.offline, vitals.today, applyLog]);
  // dates and month names follow her chosen language
  const { locale, t, lang } = useT();
  const causeLine = useCauses(lang);
  const { user: account } = useAuth();

  /** taken from her prescriptions and not opened from the bell yet */
  const [rxWaiting, setRxWaiting] = useState<TakenPaper[]>([]);
  const [rxShown, setRxShown] = useState<TakenPaper[] | null>(null);
  const openPrescriptions = useCallback((papers: TakenPaper[]) => {
    setRxShown(papers);
    setRxWaiting([]);
    api.seenPrescriptions().catch(() => { /* the bell says it again next time */ });
  }, []);
  useEffect(() => {
    // the notification on her phone opens the list straight away
    const wanted = new URLSearchParams(window.location.search).get('prescription') === 'new';
    api.getRxState().then(({ waiting }) => {
      if (wanted && waiting.length) openPrescriptions(waiting); else setRxWaiting(waiting);
    }).catch(() => { /* nothing to say */ });
  }, [openPrescriptions]);
  const afterPrescription = useRef<(ids: string[]) => void>(() => {});
  afterPrescription.current = (ids) => {
    void reloadReminders();
    api.getRxState().then(({ waiting }) => {
      setRxWaiting(waiting);
      const papers = waiting.filter((p) => ids.includes(p.documentId));
      if (!papers.length) return;
      setRxShown(papers);
      if (papers.some((p) => p.taken.addedConditions?.length)) profile.reload();
      if (papers.some((p) => p.taken.readings.length)) vitals.reload();
      bump();
      const n = papers.reduce((sum, p) => sum + p.reminders, 0);
      void notifyNow(t('rx.note.title'), n ? t('rx.note.body', { n: n.toLocaleString(locale) }) : t('rx.note.none'), '/mother?tab=reminders&prescription=new').catch(() => { /* the bell has it */ });
    }).catch(() => { /* it is on her record all the same */ });
  };
  useEffect(() => {
    const saved = (e: Event) => afterPrescription.current((e as CustomEvent<string[]>).detail);
    window.addEventListener(PRESCRIPTION_SAVED, saved);
    return () => window.removeEventListener(PRESCRIPTION_SAVED, saved);
  }, []);
  /** test reports that have been read and wait for her to check them */
  const [reportsReady, setReportsReady] = useState(0);
  useEffect(() => {
    api.getReportState().then((s) => setReportsReady(s.readings.filter((r) => r.status === 'ready').length)).catch(() => { /* nothing to say */ });
    const ready = (e: Event) => setReportsReady((e as CustomEvent<number>).detail);
    window.addEventListener(REPORT_READY, ready);
    return () => window.removeEventListener(REPORT_READY, ready);
  }, []);
  const reloadVitals = vitals.reload;
  useEffect(() => {
    const saved = () => { void reloadVitals(); bump(); };
    window.addEventListener(REPORT_SAVED, saved);
    return () => window.removeEventListener(REPORT_SAVED, saved);
  }, [reloadVitals, bump]);
  /** the panel is drawn a moment after its section is */
  const showReports = useCallback(() => {
    let tries = 0;
    const timer = setInterval(() => {
      const panel = document.getElementById('reports');
      tries += 1;
      if (panel) panel.scrollIntoView({ block: 'start' });
      if (panel || tries > 25) clearInterval(timer);
    }, 200);
  }, []);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('report') === 'ready') showReports();
  }, [showReports]);
  const rxCount = rxWaiting.reduce((sum, p) => sum + p.reminders, 0);

  /** the daily check-in sheet — opened from the bell or from "View all" */
  const [checkInOpen, setCheckInOpen] = useState(false);
  // a notification's "Log readings" lands on ?log=today: open the form, then drop the
  // word from the address so a refresh or the back button does not open it again
  const logAsked = params.get('log') === 'today';
  useEffect(() => {
    if (!logAsked) return;
    setCheckInOpen(true);
    setParams((p) => { p.delete('log'); return p; }, { replace: true });
  }, [logAsked]);
  // one source for "what week is she in" — every mention below reads this
  const { pregnancy: pregnancyRow, loaded: pregnancyLoaded } = usePregnancy();
  /*
   * The pregnancy row outlives the pregnancy: a mother who moves on to "new
   * mother" or "parent" still has one, and its week keeps counting from the
   * old LMP until it stops at 42. Everything below is gated on `pregnancy`,
   * so it only counts while her stage says she is expecting — and not before
   * the profile has loaded, when the stage is still the "pregnant" default.
   */
  const pregnancy = profile.loaded && (profile.stage === 'pregnant' || profile.stage === 'general')
    ? pregnancyRow : null;

  /*
   * The child's numbers for today.
   *
   * The dashboard's third card is a kick count during pregnancy. Afterwards
   * there are no kicks to count, and removing it left the grid with three
   * cards and a hole — so each of the other stages gets the one number worth
   * entering daily at that stage. For a new mother and a parent that number is
   * about the child, so it is read from and written to `child_logs` rather
   * than to her own daily log.
   */
  const [childToday, setChildToday] = useState<Partial<ChildLogState['today']>>({});
  const [childLogLoaded, setChildLogLoaded] = useState(false);
  const childTimer = useRef<number | null>(null);
  /** goes up when something outside the child's own card has saved for them */
  const [childStamp, setChildStamp] = useState(0);
  const needsChildCard = profile.stage === 'new-mother' || profile.stage === 'parent';

  useEffect(() => {
    if (!needsChildCard) { setChildLogLoaded(true); return; }
    let cancelled = false;
    api.getChildLog()
      .then((r) => {
        if (cancelled) return;
        setChildToday(r.today ?? {});
        setChildLogLoaded(true);
      })
      .catch(() => { if (!cancelled) setChildLogLoaded(true); });   // she may have no child on the account
    return () => { cancelled = true; };
  }, [needsChildCard, childStamp]);
  const onChildDay = useCallback((today: ChildLogState['today']) => { setChildToday(today); bump(); }, [bump]);

  /** Same debounce as her own log, so holding "+" is one request. */
  const saveChildField = (key: 'feeds' | 'sleepHours', v: number) => {
    setChildToday((t) => ({ ...t, [key]: v }));
    if (!childLogLoaded) return;
    if (childTimer.current !== null) window.clearTimeout(childTimer.current);
    childTimer.current = window.setTimeout(() => {
      api.saveChildLog({ [key]: v })
        .then(() => { setChildStamp((n) => n + 1); bump(); })
        .catch(() => { /* offline — stands this session */ });
    }, 600);
  };


  /*
   * The dashboard hero depends on her life stage, and three of the four
   * stages are about a child rather than a pregnancy — so the child record
   * and the vaccination schedule are loaded here rather than only on the
   * tabs that used to need them.
   */
  const [childRow, setChildState] = useState<ChildState | null>(null);
  /*
   * A pregnant woman, or one planning, can have an older child on her account.
   * Her pages are about her, so the child is on screen only for a new mother
   * and a parent. `childRow` still tells the rules how long ago she gave birth.
   */
  const childState = needsChildCard ? childRow : null;
  const childSymptoms = useMemo(() => (needsChildCard ? childSymptomRows : []), [needsChildCard, childSymptomRows]);
  const [vaccinations, setVaccinations] = useState<Vaccination[]>([]);
  const [vaccinationStats, setVaccinationStats] = useState<VaccinationStats | null>(null);
  const [vaccinationsLoaded, setVaccinationsLoaded] = useState(false);
  const [growthRef, setGrowthRef] = useState<FetalSizePoint[]>([]);
  const updateVaccinationData = useCallback((data: { rows: Vaccination[]; stats: VaccinationStats }) => {
    setVaccinations(data.rows);
    setVaccinationStats(data.stats);
    setVaccinationsLoaded(true);
  }, []);
  useEffect(() => {
    let cancelled = false;
    api.getChild()
      .then((c) => { if (!cancelled) setChildState(c); })
      .catch(() => { /* she may not have a child on the account */ });
    api.getVaccinations()
      .then((v) => { if (!cancelled) updateVaccinationData(v); })
      .catch(() => { if (!cancelled) setVaccinationsLoaded(true); });
    api.getGrowthReference()
      .then((g) => { if (!cancelled) setGrowthRef(g); })
      .catch(() => { /* the chart shows its empty state */ });
    return () => { cancelled = true; };
  }, [updateVaccinationData]);
  const week = pregnancy?.week ?? 0;
  const weeksToGo = pregnancy ? Math.max(0, Math.round(pregnancy.daysLeft / 7)) : 0;

  /** Her logged moods as a share of the days she logged one, biggest first. */
  const moodSlices = useMemo(() => {
    const logged = vitals.moods.filter((m) => m.mood);
    const counts = new Map<string, number>();
    for (const { mood } of logged) counts.set(mood!, (counts.get(mood!) ?? 0) + 1);
    const slices: { name: string; value: number; color: string }[] = [...counts.entries()]
      .map(([name, n]) => ({
        name: MOODS.some((m) => m.name === name) ? t(`mood.${name}` as TKey) : name,
        value: Math.round((n / logged.length) * 100),
        color: MOODS.find((m) => m.name === name)?.tint ?? C.brand,
      }))
      .sort((a, b) => b.value - a.value);
    return { slices, days: logged.length };
  }, [vitals.moods, t]);
  const nextUp = upcoming(reminders);

  /*
   * How urgent anything on her record is, by the same rules the server and her
   * doctor's list use. Worked out here so it shows at once and without a
   * connection, and only once we know who she is: judging her as "30 weeks
   * pregnant" while the page loads would raise the wrong alarm.
   */
  const person = useMemo(() => personFrom({
    stage: profile.stage,
    details: profile.details,
    pregnancy,
    child: childRow?.child ?? null,
    readings: vitals.readings,
    symptoms,
    kicksToday: kicks,
  }), [profile.stage, profile.details, pregnancy, childRow?.child, vitals.readings, symptoms, kicks]);
  const known = profile.loaded && pregnancyLoaded;
  const care = useMemo(() => assessPerson(known ? person : {}, lang), [known, person, lang]);
  const childAge = childState?.child?.ageMonths ?? null;
  const childCare = useMemo(() => (childState?.child
    ? assessChild({ ageMonths: childAge, symptoms: childSymptoms, log: { ...childToday, soFar: true } }, lang)
    : null), [childState?.child, childAge, childSymptoms, childToday, lang]);
  /** what she is asked to log and how often; the bell, the form, the phone and the widget all read this */
  const rhythm = useMemo(() => rhythmFor({
    person, readings: vitals.readings, logHistory: vitals.logHistory, today: vitals.today, childMonths: childAge, childLogs: [childToday],
  }), [person, vitals.readings, vitals.logHistory, vitals.today, childAge, childToday]);
  // nothing is called late before her record has been read
  const rhythmKnown = known && vitals.loaded && !vitals.offline && (!needsChildCard || childLogLoaded);
  const dueNow = useMemo(() => (rhythmKnown ? rhythm.due : []), [rhythmKnown, rhythm.due]);
  const stillDue = useStillDue(String(account?.id ?? ''), dueNow);
  const urgentNow = atLeast(care.urgency, 'today') || (!!childCare && atLeast(childCare.urgency, 'today'));
  /*
   * Bring the red card to her when she has just logged something urgent. She
   * is usually far down the page, or on the vitals tab, and it sits at the top.
   */
  const urgentRef = useRef<HTMLDivElement>(null);
  const urgentIds = known
    ? [...care.findings, ...(childCare?.findings ?? [])].filter((f) => atLeast(f.level, 'today')).map((f) => f.id).join(' ')
    : null;
  const urgentSeen = useRef<string | null>(null);
  useEffect(() => {
    if (urgentIds === null) return undefined;
    const before = urgentSeen.current;
    urgentSeen.current = urgentIds;
    // on opening the page it is already in view
    if (before === null || !urgentIds.split(' ').some((id) => id && !before.split(' ').includes(id))) return undefined;
    const id = window.setTimeout(() => urgentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
    return () => window.clearTimeout(id);
  }, [urgentIds]);

  /*
   * The home-screen widget draws from the same record this page does. Handed
   * fresh data whenever any of it changes; in a browser this is a no-op.
   */
  /*
   * Appreciation notes: a milestone, today's weather, a reading or symptom
   * that needs care, or just a kind word. Opened once a day on her own,
   * any time from the button beside the bell, and the first one goes to
   * the home-screen widgets too.
   */
  const weatherNow = useWeather();
  const notes = useMemo(() => notesFor({
    name: profile.name, lang,
    week: pregnancy?.week ?? null,
    vitalAlerts: vitals.alerts,
    symptoms,
    person,
    urgent: urgentNow,
    childMilestones: childState?.milestones,
    weather: weatherNow.weather,
  }), [profile.name, lang, pregnancy?.week, vitals.alerts, symptoms, person, urgentNow, childState?.milestones, weatherNow.weather]);
  const [notesOpen, setNotesOpen] = useState(false);
  const notesReady = profile.loaded && vitals.loaded && pregnancyLoaded;
  useEffect(() => {
    // never over the red card: "go to hospital now" must not wait behind a kind word
    if (!notesReady || urgentNow || journey.busy || !shouldAutoOpen(notes)) return undefined;
    // let the dashboard settle first rather than greeting her with a modal
    const id = window.setTimeout(() => setNotesOpen(true), 1200);
    return () => window.clearTimeout(id);
  }, [notesReady, notes, urgentNow, journey.busy]);
  /*
   * "Has your baby arrived?" waits for a quiet page: never over the red card,
   * and not over anything she has open. One red card it may stand over, the one
   * that says she is past 42 weeks, because the answer is what clears it.
   */
  const onlyPastDate = care.findings.length > 0 && care.findings.every((f) => f.id === 'w:post' || !atLeast(f.level, 'today'));
  const overlaid = notesOpen || checkInOpen || profileOpen || sosOpen || logOpen || apptOpen || exerciseOpen || rxShown !== null || liveAlert !== null;
  const { setClear } = journey;
  const clearNow = notesReady && !overlaid && (!urgentNow || onlyPastDate);
  useEffect(() => { setClear(clearNow); return () => setClear(false); }, [clearNow, setClear]);
  const closeNotes = useCallback(() => { markSeen(notes); setNotesOpen(false); }, [notes]);

  // what her record points to, for the reading list: asked again each time she
  // opens Community, so a reading she has just logged counts
  const [interests, setInterests] = useState<NewsSubject[]>([]);
  const wantsReading = tab === 'community' || isNative;
  useEffect(() => {
    if (!account || !profile.loaded || !wantsReading) return undefined;
    let live = true;
    api.getInterests(communityStage).then(
      (found) => { if (live) setInterests((was) => (was.join() === found.join() ? was : found)); },
      () => { /* offline: the list follows her stage and week alone */ },
    );
    return () => { live = false; };
  }, [account, profile.loaded, communityStage, wantsReading, tab]);

  const widgetInput = useMemo<WidgetInput>(() => ({
    name: profile.name, stage: profile.stage, pregnancy, reminders, note: notes[0] ?? null, lang, interests, due: stillDue.shown,
  }), [profile.name, profile.stage, pregnancy, reminders, notes, lang, interests, stillDue.shown]);
  useEffect(() => { void syncWidget(widgetInput); }, [widgetInput]);

  const moodName = moodIdx === null ? null : MOODS[moodIdx].name;
  // and the phone's notification panels — a no-op in a browser or until she turns them on
  useEffect(() => {
    if (!isNative || !account || !profile.loaded) return;
    const day = todayISO();
    void syncNotifications({
      userId: String(account.id), lang, reminders, pregnancy: profile.stage === 'pregnant' ? pregnancy : null,
      logged: logLoaded ? loggedToday(day, water, moodName, rhythmKnown && readingsDone(rhythm.due)) : undefined,
      rhythm: rhythmKnown ? rhythm : undefined,
    }).catch(() => { /* the next change tries again */ });
  }, [account, lang, reminders, pregnancy, profile.loaded, profile.stage, logLoaded, water, moodName, rhythmKnown, rhythm]);
  /** Mean of the nights she has actually logged; undefined when there are none. */
  const sleepAverage = (() => {
    const nights = vitals.sleep.map((p) => p.h).filter((h): h is number => typeof h === 'number');
    if (!nights.length) return undefined;
    return nights.reduce((a, h) => a + h, 0) / nights.length;
  })();
  const report = buildReport({
    water,
    kicks,
    moodName,
    symptoms,
    /*
     * Her own nights, not a constant. This read `sleepAvg: 7.5` — a literal
     * passed into the wellbeing score, so the Sleep factor said "7.5 h avg"
     * to every mother whatever she had logged, and contributed the same
     * fifteen per cent to everybody's score. The series is already loaded for
     * the sleep chart; it just was not being used.
     */
    sleepAvg: sleepAverage,
    week: pregnancy?.week ?? null,
    ctx: person,
    t,
    lang,
    urgent: known ? care.urgency : undefined,
  });
  // what she said in private is in the folded part of the red card, not on this list
  const openSymptoms = symptoms.filter((s) => !isPrivate(s));
  const advice = buildAdvice(openSymptoms, person, lang, t);
  const handover = doctorReport(openSymptoms, person);
  const forecast = buildForecast(week, pregnancy ? new Date(`${pregnancy.edd}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) : t('dash.dateNotSet'), profile.details.bloodGroup, t);

  /*
   * The suggestion panels, by stage first, then week or child's age, then
   * her logs and history. Rules render at once; the AI layer (Claude,
   * Infermedica) is fetched afterwards and added, labelled.
   */
  const panels = buildPanels({
    t,
    lang,
    stage: profile.stage,
    bloodGroup: profile.details.bloodGroup,
    week: pregnancy ? pregnancy.week : null,
    weekNote: (lang === 'bn' && pregnancy?.weekNoteBn) || pregnancy?.weekNote || null,
    water,
    kicks,
    moodName,
    symptoms,
    childSymptoms,
    sleepAvg: sleepAverage,
    child: childState?.child ?? null,
    childToday,
    age: profile.details.age,
    conditions: profile.details.conditions,
    history: profile.details.history,
    vitalAlerts: vitals.alerts,
    weightGain: vitals.weightGain,
  });
  // what the AI's answer depends on, coarsely: a new glass of water is not a reason to ask again
  const aiKey = JSON.stringify([
    lang,
    profile.stage, week, water === null ? null : Math.round(water * 2),
    kicks === null ? null : kicks === 0 ? 0 : kicks < 10 ? 1 : 2, moodName,
    symptoms.map((s) => `${s.name}:${s.intensity}:${s.daysPresent}`),
    childSymptoms.map((s) => `${s.name}:${s.daysPresent}`),
    childToday.feeds, childToday.sleepHours,
  ]);
  const aiInsights = useAiInsights(panels, aiKey, profile.loaded && logLoaded);

  // greeting follows the viewer's own local clock, refreshed each minute
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const greeting = greetingFor(now, lang);
  const localDate = now.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' });
  /** symptoms carried over from a previous entry that haven't been checked in yet */
  const pendingReview = symptoms.filter((s) => !s.confirmedToday);
  const pendingNames = shownNames(pendingReview).map((n) => nameIn(n, lang));
  const todayNames = shownNames(symptoms).map((n) => nameIn(n, lang));

  /**
   * A blood pressure or temperature she typed among her symptoms, filed as the
   * reading it is, so the charts and her doctor have it too.
   */
  const [readingLost, setReadingLost] = useState(false);
  const fileReadings = async ({ mother, child }: { mother: Readings; child: Readings }) => {
    const own = {
      ...(mother.systolic && mother.diastolic ? { systolic: mother.systolic, diastolic: mother.diastolic } : {}),
      ...(mother.temp_c ? { tempC: mother.temp_c } : {}),
    };
    try {
      if (Object.keys(own).length) { await api.addVital(own); vitals.reload(); }
      if (child.temp_c) { await api.saveChildLog({ tempC: child.temp_c }); setChildStamp((n) => n + 1); }
      setReadingLost(false);
      bump();
    } catch { setReadingLost(true); }
  };
  // closing the logger ends this entry — the next one asks whether each symptom is still present
  const closeLogger = () => {
    setLogOpen(false);
    void endSymptomEntry().then(bump);
  };

  return (
    <>
      <Navbar />
      {/* floating section dock — sits above everything, bottom-centred */}
      <MotherTabs active={tab} onChange={setTab} badges={{ reminders: collapseSeries(nextUp).length }} />

      <main className="mx-auto max-w-6xl px-4 pb-36 pt-28 sm:pt-32">
        {/* greeting */}
        <Reveal className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            {/* the eyebrow follows her stage — a parent is not "your pregnancy" */}
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-600">
              {t(EYEBROW[profile.stage] ?? EYEBROW.pregnant)}
            </span>
            <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              {greeting}, <span className="font-serif italic text-brand-600">{profile.name.split(' ')[0]}</span>
            </h1>
            <p className="mt-1 text-sm text-ink-muted">{localDate} · {dayNoteFor(now, pregnancy?.week ?? null, lang)}</p>
          </div>
          <div className="flex items-center gap-2.5">
            {/* the avatar at the end of this row is the account control — it
                opens her profile, which is where signing out lives */}
            <button
              type="button"
              onClick={() => setNotesOpen(true)}
              aria-label={t('note.open')}
              title={t('note.open')}
              className="relative grid h-11 w-11 place-items-center rounded-2xl glass-strong text-xl shadow-soft transition hover:-translate-y-0.5"
            >
              <span aria-hidden>{notes[0]?.emoji ?? '💌'}</span>
              {notesReady && shouldAutoOpen(notes) && (
                <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
              )}
            </button>
            <NotificationBell
              sosActive={!!liveAlert}
              vitalAlerts={vitals.alerts}
              pendingSymptoms={pendingReview}
              reminders={nextUp}
              due={stillDue.shown}
              prescription={rxWaiting.length ? { title: t('rx.note.title'), body: rxCount ? t('rx.note.body', { n: rxCount.toLocaleString(locale) }) : t('rx.note.none') } : null}
              report={reportsReady ? { title: t('rr.ready'), body: t('rr.note') } : null}
              onAction={(a, note) => {
                if (note.puts) stillDue.put(note.puts);
                if (a === 'prescription') openPrescriptions(rxWaiting);
                else if (a === 'report') { setTab('care'); showReports(); }
                else if (a === 'sos') setSosOpen(true);
                else if (a === 'checkin') setCheckInOpen(true);
                else if (a === 'symptoms') setLogOpen(true);
                else if (a === 'reminders') setApptOpen(true);
              }}
            />

            {/* emergency SOS — always one tap away */}
            <motion.button
              onClick={() => setSosOpen(true)}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              aria-label={liveAlert ? t('dash.emergencyAlertIsActive') : t('dash.emergencySos')}
              title={liveAlert ? t('dash.anAlertIsActive') : t('dash.emergencySos')}
              className={cn(
                'inline-flex h-11 items-center gap-2 rounded-2xl px-3.5 text-sm font-bold text-white',
                liveAlert
                  ? 'bg-gradient-to-br from-rose-600 to-rose-700 shadow-[0_10px_30px_-6px_rgba(190,18,60,0.75)] ring-2 ring-rose-300'
                  : 'bg-gradient-to-br from-rose-500 to-rose-600 shadow-[0_10px_30px_-8px_rgba(225,29,72,0.55)]',
              )}
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
              </span>
              {/* the word stays at every width — on a phone this was an unlabeled red dot */}
              <span>{liveAlert ? <><span className="sm:hidden">{t('dash.active')}</span><span className="hidden sm:inline">{t('dash.alertActive')}</span></> : 'SOS'}</span>
            </motion.button>

            <motion.button
              onClick={() => setProfileOpen(true)}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              aria-label={t('dash.openYourProfile')}
              className="h-11 w-11 flex-none overflow-hidden rounded-2xl shadow-glow"
            >
              {profile.avatar
                ? <img src={profile.avatar} alt={profile.name} className="h-full w-full object-cover" />
                : <span className="grid h-full w-full place-items-center bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-bold text-white">{profile.initials}</span>}
            </motion.button>
          </div>
        </Reveal>

        {/* what cannot wait, above every tab: her first, then the child */}
        <div ref={urgentRef} className="scroll-mt-28">
          {known && <UrgentCare level={care.urgency} action={care.action} findings={care.findings} className="mb-6" />}
          {childCare && (
            <UrgentCare
              level={childCare.urgency} action={childCare.action} findings={childCare.findings}
              about={childState?.child.name} className="mb-6"
            />
          )}
        </div>
        {readingLost && (
          <p role="alert" className="mb-6 rounded-2xl bg-amber-500/12 px-4 py-3 text-[13px] font-semibold leading-relaxed text-amber-800 ring-1 ring-amber-500/25">
            {t('sym.readingLost')}
          </p>
        )}

        {/* ============================== DASHBOARD ============================== */}
        {mounted('dashboard') && (
        <motion.div key="tab-dashboard" className={tab === 'dashboard' ? undefined : 'hidden'} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>

        {/* the cases her doctor is looking at, and what they answered */}
        <DoctorReviews status={aiInsights.status} />
        <CompanionCard stage={profile.stage} />

        {/*
          HERO — one card per life stage.

          This was a single pregnancy hero shown to all four kinds of user, so
          somebody planning a pregnancy was told she was 29 weeks into one. Most
          of its figures were also hardcoded and contradicted the app's own
          record — see StageHero for the list.
        */}
        <Reveal>
          <StageHero
            stage={profile.stage}
            pregnancy={pregnancy}
            pregnancyLoaded={pregnancyLoaded}
            child={childState}
            weightGain={vitals.weightGain}
            vaccinations={vaccinations}
            locale={locale}
            /* the questionnaire for *her* stage, opened on the question the
               button is about — "Edit due date" lands on the LMP, not on a
               generic form that never asked for it */
            onEditDates={() => navigate(`/onboarding?stage=${profile.stage}&focus=${FOCUS_FOR_STAGE[profile.stage]}`)}
            onStageChange={() => journey.start({ mode: 'choose' })}
            onStageGo={(next) => journey.start(next === 'parent' ? { mode: 'ask', ask: { kind: 'birthday', to: 'parent' } } : { mode: 'go', to: next })}
            onReminders={() => setTab('reminders')}
          />
        </Reveal>

        {/* DAILY INSIGHTS */}
        <div className="mt-8">
          <Reveal className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold tracking-tight text-ink">{t('dash.myDailyInsightsToday')}</h2>
            <LiquidButton
              variant="primary"
              size="lg"
              icon={<Activity className="h-[18px] w-[18px]" />}
              iconRight={<ChevronRight className="h-4 w-4" />}
              onClick={() => setCheckInOpen(true)}
              className="shrink-0 px-5 text-[13px] sm:px-6 sm:text-sm"
            >
              {t('vitals.updateAll')}
            </LiquidButton>
          </Reveal>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Reveal>
              <GlassCard
                interactive
                onClick={() => setLogOpen(true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e: any) => (e.key === 'Enter' || e.key === ' ') && setLogOpen(true)}
                className="relative flex h-full flex-col overflow-hidden p-5"
              >
                {/* the card's own weather — always drifting, brighter when something waits */}
                <BeamsBackground
                  intensity={pendingReview.length > 0 ? 'strong' : 'medium'}
                  count={12}
                />

                <div className="relative flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl" style={{ background: `${C.rose}1f`, color: C.rose }}>
                    <Plus className="h-5 w-5" />
                  </span>
                  <ArrowRight className="h-5 w-5 text-ink-faint" />
                </div>
                <div className="relative mt-4 text-sm font-bold text-ink">{t('dash.logSymptoms')}</div>
                <div className="relative text-xs text-ink-muted">{t('dash.speakOrTypeHow')}</div>

                {pendingReview.length > 0 ? (
                  <div className="relative mt-3 rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 shadow-soft backdrop-blur-md">
                    <div className="flex items-center gap-1.5 text-[12px] font-extrabold text-ink">
                      <RefreshCw className="h-3.5 w-3.5 text-brand-600" />
                      {t('dash.earlierSymptomsStillThere')}
                    </div>
                    <div className="mt-1 text-[11px] font-semibold leading-relaxed text-ink-muted">
                      {pendingNames.length > 0 && <>
                        {pendingNames.slice(0, 2).join(', ')}
                        {pendingReview.length > Math.min(2, pendingNames.length) ? t('dash.more', { n: pendingReview.length - Math.min(2, pendingNames.length) }) : ''}.{' '}
                      </>}
                      {t('dash.tapToCheckIn')}
                    </div>
                  </div>
                ) : (
                  <div className={cn(
                    'relative mt-3 rounded-xl px-3 py-2 text-[11px] font-semibold leading-relaxed ring-1',
                    TONE_CLASS[symptoms.some((s) => isUrgent(s, person)) ? 'danger'
                      : symptoms.some((s) => s.intensity === 'severe') ? 'warn'
                      : symptoms.length ? 'info' : 'good'],
                  )}>
                    {symptoms.length
                      ? [t('dash.loggedToday', { n: symptoms.length }), todayNames.slice(0, 2).join(', ')].filter(Boolean).join(' · ') + (todayNames.length > 2 ? '…' : '')
                      : t('dash.nothingLoggedTodayTap')}
                  </div>
                )}
              </GlassCard>
            </Reveal>

            <Reveal delay={0.05}><MoodCard i={moodIdx} setI={setMoodIdx} /></Reveal>

            {/*
              Kicks are movements of a baby in the womb, so the tile only means
              anything to a woman who is pregnant. It was shown to all four
              stages — asking a woman planning a pregnancy, and the mother of a
              two-year-old, to count movements that are not happening.
              Gated on the pregnancy rather than on her stage, because the
              pregnancy is what the count is about.
            */}
            {/*
              The third card, chosen for her stage.

              Kicks belong to a pregnancy. Once there is not one, the slot goes
              to the number that is actually worth entering every day at that
              stage — and each of these is a column that already exists, so
              nothing here invents a measurement:

                planning     her water, the daily habit that matters before
                             conception alongside folic acid
                new-mother   the baby's feeds, which is what counting
                             movements turns into once they are born
                parent       the child's sleep, the thing a parent of a
                             toddler actually watches day to day
            */}
            <Reveal delay={0.1}>
              {/* nobody feels kicks at ten weeks, so until 16 the card is her water */}
              {pregnancy && pregnancy.week >= 16 ? (
                <CounterCard
                  icon={Activity} title={t('dash.kicksToday')} sub={t('dash.movementsCounted')} tint={C.violet}
                  value={kicks} setValue={setKicks} step={1} min={0} max={200}
                  message={(v) => kickStatus(v, pregnancy.week, t)}
                />
              ) : profile.stage === 'new-mother' && (childAge ?? 0) < CHILD_ASKED.feeds ? (
                <CounterCard
                  icon={Milk} title={t('dash.feedsToday')} sub={t('dash.breastOrBottleIn')} tint={C.violet}
                  value={childToday.feeds ?? null}
                  setValue={(v) => saveChildField('feeds', v)}
                  step={1} min={0} max={30}
                  message={(v) => feedsTone(v ?? 0, t)}
                />
              ) : needsChildCard ? (
                <CounterCard
                  icon={Moon} title={t('dash.sleepToday')} sub={t('dash.yourChildNapsIncluded')} tint={C.violet}
                  value={childToday.sleepHours ?? null}
                  setValue={(v) => saveChildField('sleepHours', v)}
                  step={0.5} min={0} max={20}
                  unit="h" message={(v) => childSleepTone(v ?? 0, childAge, t)}
                />
              ) : (
                <CounterCard
                  icon={Droplet} title={t('dash.waterToday')} sub={t('dash.litresSoFar')} tint={C.violet}
                  value={water} setValue={setWater} step={0.25} min={0} max={10}
                  unit="L" message={(v) => waterTone(v, t)}
                />
              )}
            </Reveal>

            {/* appointments & reminders — soonest first */}
            <Reveal delay={0.15}>
              <GlassCard
                interactive
                onClick={() => setApptOpen(true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e: any) => (e.key === 'Enter' || e.key === ' ') && setApptOpen(true)}
                className="flex h-full flex-col p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl" style={{ background: `${C.brand}1f`, color: C.brand }}>
                    <CalendarClock className="h-5 w-5" />
                  </span>
                  {nextUp.length > 0 && (
                    <span className="rounded-full bg-brand-500/10 px-2.5 py-1 text-[11px] font-bold text-brand-700">
                      {t('dash.upcoming', { n: nextUp.length })}
                    </span>
                  )}
                </div>

                <div className="mt-4 text-sm font-bold text-ink">{t('dash.appointmentsReminders')}</div>
                <div className="text-xs text-ink-muted">{t('dash.medicineDoctorTestExercise')}</div>

                <div className="mt-3 space-y-1.5">
                  {nextUp.slice(0, 2).map((r) => {
                    const d = new Date(r.at);
                    const c = countdown(r.at, t);
                    return (
                      <div key={r.id} className="flex items-center gap-2 rounded-xl border border-white/60 bg-white/60 px-2.5 py-1.5">
                        <span className="h-2 w-2 flex-none rounded-full" style={{ background: KIND_COLOR[r.kind] }} />
                        <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-ink">{r.title}</span>
                        <span className="flex-none text-[10px] font-semibold text-ink-muted">{formatTime(d)}</span>
                        <span className={cn('flex-none rounded-full px-1.5 py-0.5 text-[9px] font-bold',
                          c.overdue ? 'bg-rose-500/12 text-rose-700' : 'bg-brand-500/10 text-brand-700')}>
                          {c.text}
                        </span>
                      </div>
                    );
                  })}
                  {nextUp.length === 0 && (
                    <div className="rounded-xl border border-dashed border-ink/15 px-2.5 py-3 text-center text-[11px] font-medium text-ink-faint">
                      {t('dash.nothingScheduledTapTo')}
                    </div>
                  )}
                </div>
              </GlassCard>
            </Reveal>
          </div>
        </div>

        {/* THE HOME-SCREEN WIDGET — app only; a browser has no home screen */}
        {isNative && (
          <div className="mt-9">
            <Reveal>
              <WidgetSection input={widgetInput} />
            </Reveal>
          </div>
        )}

        {/* HEALTH MONITOR — built from everything logged above */}
        <div className="mt-9">
          <Reveal className="mb-4">
            <h2 className="text-lg font-extrabold tracking-tight text-ink">
              {pregnancy ? <>{t('dash.healthMonitorPredictions')}</> : t('dash.healthMonitorSuggestions')}
            </h2>
            <p className="text-sm text-ink-muted">
              {pregnancy ? t('dash.whatsAheadWhatTo')
                : profile.stage === 'new-mother' ? t('dash.whatYourLogsMean')
                : profile.stage === 'parent' ? t('dash.whatYourLogsMean2')
                : profile.stage === 'planning' ? t('dash.whatYourLogsMean3')
                : profile.stage === 'loss' ? t('dash.whatYourLogsMean4')
                : t('dash.whatYourLogsMean5')}
            </p>
          </Reveal>

          {/* alerts */}
          {report.alerts.length > 0 && (
            <Reveal className="mb-4">
              <div className="space-y-2.5">
                {report.alerts.map((a, i) => (
                  <div key={i} className={cn('flex items-start gap-3 rounded-2xl px-4 py-3 ring-1', TONE_CLASS[a.tone])}>
                    <ShieldAlert className="mt-0.5 h-4.5 w-4.5 flex-none" />
                    <div>
                      <div className="text-sm font-bold">{a.title}</div>
                      <div className="mt-0.5 text-xs font-medium leading-relaxed opacity-90">{a.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </Reveal>
          )}

          <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
            {/* score + factors */}
            <Reveal>
              <GlassCard float className="h-full p-6">
                <div className="flex items-center gap-5">
                  <div className="relative grid h-[112px] w-[112px] flex-none place-items-center">
                    <svg width="112" height="112" className="-rotate-90">
                      <circle cx="56" cy="56" r="48" fill="none" stroke="rgba(63,102,240,0.10)" strokeWidth="10" />
                      <motion.circle
                        cx="56" cy="56" r="48" fill="none"
                        stroke={TONE_DOT[report.band.tone]} strokeWidth="10" strokeLinecap="round"
                        strokeDasharray={2 * Math.PI * 48}
                        animate={{ strokeDashoffset: 2 * Math.PI * 48 * (1 - (report.score ?? 0) / 100) }}
                        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </svg>
                    <div className="absolute text-center">
                      <div className="text-2xl font-extrabold text-ink">{report.score ?? '—'}</div>
                      <div className="text-[9px] font-bold uppercase tracking-wider text-ink-faint">{t('dash.score')}</div>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-faint">{t('dash.todaysWellbeing')}</div>
                    <div className="mt-1 text-2xl font-extrabold tracking-tight" style={{ color: TONE_DOT[report.band.tone] }}>
                      {report.band.label}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                      {t('dash.updatesInstantlyAsYou', { x: pregnancy ? t('dash.aCombinedViewOf') : t('dash.aCombinedViewOf2') })}
                    </p>
                  </div>
                </div>

                {/* projections and upcoming care — pregnancy only: there is no due date to count to otherwise */}
                {pregnancy && (<>
                <div className="mt-6 grid grid-cols-3 gap-2.5">
                  {forecast.predictions.map((p) => (
                    <div key={p.label} className="rounded-2xl border border-white/60 bg-white/55 p-3">
                      <div className="text-[10px] font-bold uppercase leading-tight tracking-wider text-ink-faint">{p.label}</div>
                      <div className="mt-1 text-[15px] font-extrabold leading-tight text-ink">{p.value}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-2.5 text-[11px] leading-relaxed text-ink-muted">{forecast.predictions[0].note}</p>

                {/* upcoming care */}
                <div className="mt-5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('dash.comingUpInYour')}</div>
                  <div className="mt-2.5 space-y-2">
                    {forecast.milestones.map((m) => (
                      <div key={m.title} className="flex items-start gap-2.5 rounded-2xl border border-white/60 bg-white/55 px-3 py-2.5">
                        <span className={cn('mt-1.5 h-2 w-2 flex-none rounded-full',
                          m.status === 'due' ? 'bg-rose-500' : m.status === 'soon' ? 'bg-amber-500' : 'bg-brand-400')} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-[12px] font-bold text-ink">{m.title}</span>
                            <span className="text-[10px] font-bold uppercase tracking-wide text-ink-faint">{m.window}</span>
                            {m.status === 'due' && <span className="rounded-full bg-rose-500/12 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-700">{t('dash.dueNow')}</span>}
                          </div>
                          <div className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">{m.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                </>)}
              </GlassCard>
            </Reveal>

            {/* about her, and about the baby, the child, or her preparation */}
            <InsightPair panels={panels} ai={aiInsights.insights} status={aiInsights.status} />
          </div>

          {/* good to know — guidance for where she is now */}
          <Reveal className="mt-5">
            <GoodToKnow panels={panels} ai={aiInsights.insights} status={aiInsights.status} />
          </Reveal>

          <Reveal>
            <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">
              {pregnancy && <>{t('dash.projectionsArePopulationEstimates', { week })} </>}
              {t('dash.theseInsightsSupportConversations')}
            </p>
          </Reveal>
        </div>

        </motion.div>
        )}

        {/* ================================ VITALS ================================ */}
        {mounted('vitals') && (
        <motion.div key="tab-vitals" className={tab === 'vitals' ? undefined : 'hidden'} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>

        {/*
          What this page is for, in her words, because it is not the same thing
          at every stage: pregnant and planning are about her own readings,
          while a new mother and a parent are also watching somebody else.
        */}
        <Reveal className="mt-9">
          <GlassCard className="p-5 sm:p-6">
            <div className="flex items-start gap-2.5">
              <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-brand-500/12 text-brand-600">
                <Activity className="h-[18px] w-[18px]" />
              </span>
              <div>
                <div className="text-sm font-bold text-ink">
                  {t(`vitals.intro.${introOf(profile.stage)}.title`)}
                </div>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-muted">
                  {t(`vitals.intro.${introOf(profile.stage)}.body`)}
                </p>
              </div>
            </div>
          </GlassCard>
        </Reveal>

        {/* anything currently outside its band, whichever metric it is */}
        <Reveal className="mt-5">
          <OutOfRange
            alerts={vitals.alerts}
            weightGain={pregnancy ? vitals.weightGain : null}
            loaded={vitals.loaded}
            measured={vitals.readings.length > 0}
          />
        </Reveal>

        {/* how her gain compares with the range for her starting BMI */}
        {pregnancy && (
          <Reveal className="mt-5">
            <WeightGainCard data={vitals.weightGain} />
          </Reveal>
        )}

        {/* CHARTS GRID */}
        <div className="mt-5">
          <Reveal className="mb-4">
            <h2 className="text-lg font-extrabold tracking-tight text-ink">{t(pregnancy ? 'vitals.trends.growth' : 'vitals.trends')}</h2>
            <p className="text-sm text-ink-muted">
              {t(pregnancy ? 'vitals.trends.growthSub' : 'vitals.trends.sub')}
            </p>
          </Reveal>

          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {/*
             * Four of the cards below describe a pregnancy, and were rendered
             * to every mother regardless of whether she has one. A woman
             * planning a pregnancy, and the mother of a two-year-old, were
             * both shown a fetal growth curve, a fetal heart rate, a kick
             * count and a gestational weight-gain band — the panel below the
             * grid additionally read "At undefined weeks your baby is about
             * undefined". An empty chart is not a neutral thing on a maternity
             * record; it invites the reader to wonder what is wrong.
             *
             * They are gated on the pregnancy itself rather than on her stage,
             * because the pregnancy row is what the figures are derived from.
             */}
            {/* baby growth dual axis */}
            {pregnancy && (
            <ChartCard title={t('vitals.growth')} sub={t('vitals.growth.sub')} icon={TrendingUp} tint={C.rose}>
              <ResponsiveContainer width="100%" height={190}>
                <LineChart data={growthRef.map((g) => ({ ...g, label: t('vitals.growth.week', { n: g.week }) }))} margin={{ top: 6, right: 4, left: -2, bottom: 0 }}>
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} dy={6} />
                  <YAxis yAxisId="l" tickLine={false} axisLine={false} tick={axisTick} width={30} />
                  <YAxis yAxisId="r" orientation="right" tickLine={false} axisLine={false} tick={axisTick} width={34} />
                  <Tooltip content={<Tip />} cursor={{ stroke: 'rgba(242,120,159,0.35)', strokeDasharray: '4 4' }} />
                  <Line yAxisId="l" type="monotone" dataKey="lengthCm" name={t('vitals.growth.length')} stroke={C.brand} strokeWidth={2.6} dot={{ r: 3, fill: C.brand }} activeDot={{ r: 5 }} animationDuration={1400} />
                  <Line yAxisId="r" type="monotone" dataKey="weightG" name={t('vitals.growth.weight')} stroke={C.rose} strokeWidth={2.6} dot={{ r: 3, fill: C.rose }} activeDot={{ r: 5 }} animationDuration={1400} />
                </LineChart>
              </ResponsiveContainer>
              <Legend items={[{ label: t('vitals.growth.length'), color: C.brand }, { label: t('vitals.growth.weight'), color: C.rose }]} />
            </ChartCard>
            )}

            {/* blood pressure */}
            <ChartCard title={t('vitals.bp')} sub={t('vitals.bp.sub')} icon={Stethoscope} tint={C.aqua}
              right={vitals.loaded && vitals.latest
                ? <RangeChip alerts={vitals.alerts} match={/pressure/i} measured={vitals.bp.length > 0} />
                : null}>
              {vitals.loaded && vitals.bp.length === 0 ? <NoReadings text={t('vitals.none.bp')} /> : (
              <ResponsiveContainer width="100%" height={190}>
                <LineChart data={vitals.bp} margin={{ top: 6, right: 26, left: -2, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="rgba(63,102,240,0.07)" />
                  <XAxis dataKey="d" tickLine={false} axisLine={false} tick={axisTick} dy={6} />
                  <YAxis tickLine={false} axisLine={false} tick={axisTick} width={30}
                    // wide enough for the usual range, and it stretches: 170/115 used to be drawn off the top
                    domain={[(min: number) => Math.min(50, Math.floor(min - 5)), (max: number) => Math.max(140, Math.ceil(max + 5))]} />
                  <Tooltip content={<Tip unit="mmHg" />} />
                  <Line type="monotone" dataKey="sys" name={t('vitals.bp.sys')} stroke={C.brand} strokeWidth={2.6} dot={{ r: 3, fill: C.brand }} animationDuration={1400} />
                  <Line type="monotone" dataKey="dia" name={t('vitals.bp.dia')} stroke={C.aqua} strokeWidth={2.6} dot={{ r: 3, fill: C.aqua }} animationDuration={1400} />
                </LineChart>
              </ResponsiveContainer>
              )}
              <Legend items={[{ label: t('vitals.bp.sys'), color: C.brand }, { label: t('vitals.bp.dia'), color: C.aqua }]} />
            </ChartCard>

            {/* fetal heart rate — hers once she has logged one, otherwise a sample */}
            {pregnancy && (
            <ChartCard title={t('vitals.fetalHr')} sub={t('vitals.fetalHr.sub')} icon={HeartPulse} tint={C.rose}
              right={vitals.fetalHr.length
                ? <RangeChip alerts={vitals.alerts} match={/fetal heart/i} measured />
                : undefined}>
              {vitals.fetalHr.length === 0 ? <NoReadings text={t('vitals.none.fetalHr')} /> : (
              <ResponsiveContainer width="100%" height={190}>
                <AreaChart data={vitals.fetalHr} margin={{ top: 6, right: 26, left: -2, bottom: 0 }}>
                  <defs>
                    <linearGradient id="hr" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={C.rose} stopOpacity={0.3} />
                      <stop offset="100%" stopColor={C.rose} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="d" tickLine={false} axisLine={false} tick={axisTick} dy={6} />
                  <YAxis tickLine={false} axisLine={false} tick={axisTick} width={30}
                    domain={vitals.fetalHr.length ? ['dataMin - 10', 'dataMax + 10'] : [140, 160]} />
                  <Tooltip content={<Tip unit="bpm" />} />
                  <Area type="monotone" dataKey="bpm" name={t('vitals.fetalHr.line')} stroke={C.rose} strokeWidth={2.6} fill="url(#hr)" dot={{ r: 3, fill: C.rose }} animationDuration={1400} />
                </AreaChart>
              </ResponsiveContainer>
              )}
            </ChartCard>
            )}

            {/* baby kicks — straight from her daily log */}
            {pregnancy && (
            <ChartCard title={t('vitals.kicks')} sub={t('vitals.kicks.sub')} icon={Activity} tint={C.violet}>
              {vitals.loaded && vitals.kicks.length === 0 ? <NoReadings text={t('vitals.none.kicks')} /> : (
              <ResponsiveContainer width="100%" height={190}>
                <BarChart data={vitals.kicks} margin={{ top: 6, right: 6, left: -2, bottom: 0 }}>
                  <XAxis dataKey="d" tickLine={false} axisLine={false} tick={axisTick} dy={6} />
                  <YAxis tickLine={false} axisLine={false} tick={axisTick} width={26} />
                  <Tooltip content={<Tip />} cursor={{ fill: 'rgba(139,123,243,0.08)' }} />
                  <Bar dataKey="n" name={t('vitals.kicks.bar')} radius={[6, 6, 0, 0]} fill={C.violet} animationDuration={1200} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
              )}
            </ChartCard>
            )}

            {/* sleep — from her own daily log once she has recorded a night */}
            <ChartCard title={t('vitals.sleep')} sub={t('vitals.sleep.sub')} icon={Moon} tint={C.brand2}
              right={undefined}>
              {vitals.sleep.length === 0 ? <NoReadings text={t('vitals.none.sleep')} /> : (
              <ResponsiveContainer width="100%" height={190}>
                <BarChart data={vitals.sleep} margin={{ top: 6, right: 6, left: -2, bottom: 0 }}>
                  <defs>
                    <linearGradient id="sl" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={C.brand2} />
                      <stop offset="100%" stopColor={C.aqua} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="d" tickLine={false} axisLine={false} tick={axisTick} dy={6} />
                  <YAxis tickLine={false} axisLine={false} tick={axisTick} width={26} />
                  <Tooltip content={<Tip unit={t('vitals.hours')} />} cursor={{ fill: 'rgba(63,102,240,0.06)' }} />
                  <Bar dataKey="h" name={t('checkin.sleep')} radius={[6, 6, 0, 0]} fill="url(#sl)" animationDuration={1200} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
              )}
            </ChartCard>
          </div>
        </div>

        {/* THIS WEEK — baby development. Pregnancy only: without one this
            read "Week undefined / 40" over a 0% ring. */}
        {pregnancy && (
        <div className="mt-9">
          <Reveal>
            <GlassCard className="flex h-full flex-col gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
              <div className="flex flex-none flex-col items-center">
                <ProgressRing
                  value={pregnancy?.progress ?? 0}
                  size={148}
                  label={`${pregnancy?.progress ?? 0}%`}
                  sublabel={t('vitals.baby.ring', { n: week ?? '—' })}
                />
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand-500/10 px-3 py-1 text-[11px] font-bold text-brand-600">
                  <Baby className="h-3.5 w-3.5" /> {t('vitals.baby.toGo', { n: weeksToGo })}
                </span>
              </div>
              <div>
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600">{t('vitals.baby.title')}</span>
                <h3 className="mt-2 text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
                  {t('vitals.baby.size')}{' '}
                  <span className="font-serif italic text-brand-600">
                    {lang === 'bn' ? pregnancy.babySize.fruitBn ?? pregnancy.babySize.fruit : `${article(pregnancy.babySize.fruit)} ${pregnancy.babySize.fruit.toLowerCase()}`}
                  </span>
                </h3>
                {/*
                  Measurements and the note both come from her record. The three
                  chips that used to sit here asserted week-26 milestones
                  ("Eyes opening") on every week of the pregnancy, so they are
                  gone until there is per-week data behind them.
                */}
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                  {t('vitals.baby.at', { n: week ?? '—' })} <b>{pregnancy.babySize.length}</b> {t('vitals.baby.and')}{' '}
                  <b>{pregnancy.babySize.weight}</b>{t('vitals.baby.end')}{' '}
                  {(lang === 'bn' && pregnancy.weekNoteBn) || pregnancy.weekNote}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/60 px-3 py-1 text-xs font-semibold text-ink-soft">
                    <Check className="h-3.5 w-3.5 text-brand-500" /> {t('vitals.baby.trimester', { n: pregnancy.trimester })}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/60 px-3 py-1 text-xs font-semibold text-ink-soft">
                    <Check className="h-3.5 w-3.5 text-brand-500" />{' '}
                    {t('vitals.baby.due', {
                      date: lang === 'bn'
                        ? new Date(`${pregnancy.edd}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
                        : pregnancy.eddPretty,
                    })}
                  </span>
                </div>
              </div>
            </GlassCard>
          </Reveal>

        </div>
        )}

        {/* fundal height + mood + hydration */}
        <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {/*
            A fundal-height chart stood here behind a "Sample" pill. Fundal
            height is measured with a tape by a midwife and this app has never
            collected it, so every point on that line was invented. Removed
            rather than relabelled: the honest fix for a chart with no column
            behind it is not a smaller caption.
          */}
          {/* mood donut — counted from the moods she actually logged */}
          <ChartCard title={t('vitals.mood')} sub={t('vitals.mood.sub', { n: moodSlices.days })} icon={Smile} tint={C.gold}>
            {vitals.loaded && moodSlices.slices.length === 0 ? <NoReadings text={t('vitals.none.mood')} height={170} /> : (
            <div className="flex items-center gap-4">
              <div className="relative h-[150px] w-[150px] flex-none">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={moodSlices.slices} dataKey="value" nameKey="name" innerRadius={46} outerRadius={68} paddingAngle={3} stroke="none" animationDuration={1200}>
                      {moodSlices.slices.map((m) => <Cell key={m.name} fill={m.color} />)}
                    </Pie>
                    <Tooltip content={<Tip unit="%" />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                  <div>
                    <div className="text-2xl font-extrabold text-ink">{moodSlices.slices[0]?.value ?? 0}%</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
                      {moodSlices.slices[0]?.name ?? '—'}
                    </div>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                {moodSlices.slices.map((m) => (
                  <div key={m.name} className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} /> {m.name}
                    <span className="ml-auto text-ink">{m.value}%</span>
                  </div>
                ))}
              </div>
            </div>
            )}
          </ChartCard>

          {/* hydration radial */}
          <ChartCard title={t('vitals.water')} sub={t('vitals.water.sub')} icon={Droplet} tint={C.aqua}>
            <div className="relative mx-auto h-[170px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadialBarChart innerRadius="66%" outerRadius="100%" data={[{ name: t('plan.water'), value: Math.min(100, ((water ?? 0) / 2) * 100), fill: C.aqua }]} startAngle={90} endAngle={-270}>
                  <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
                  <RadialBar background={{ fill: 'rgba(34,184,196,0.10)' }} dataKey="value" cornerRadius={20} />
                </RadialBarChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <div className="text-3xl font-extrabold text-ink">{water === null ? '—' : water.toFixed(1)}<span className="text-base font-semibold text-ink-muted">{t('vitals.litres')}</span></div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">{t('vitals.water.goal')}</div>
                </div>
              </div>
            </div>
          </ChartCard>
        </div>

        {/* everything above, as a document to hand a doctor */}
        <Reveal className="mt-8">
          <GlassCard className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
            <span className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-brand-500/12 text-brand-600">
              <FileText className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-extrabold text-ink">{t('vitals.report')}</div>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-muted">
                {t('vitals.report.body')}
              </p>
            </div>
            <ReportButton className="flex-none" />
          </GlassCard>
        </Reveal>

        {/* the assessment, then the plan that is built out of it */}
        <RiskPanel stamp={stamp} />

        {/* the personalised plan, where the fabricated nutrient bars used to be */}
        <CarePlan stamp={stamp} />

        {/*
          The child's own daily questions, for the two stages where somebody
          else's day is half of what needs watching. It returns null when the
          account has no child, so the guard is inside the component rather
          than duplicated here.
        */}
        {needsChildCard && <ChildVitals stamp={childStamp} onToday={onChildDay} />}

        </motion.div>
        )}

        {/* ============================== REMINDERS ============================== */}
        {mounted('reminders') && (
        <motion.div key="tab-reminders" className={tab === 'reminders' ? undefined : 'hidden'} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>

        {/* the vaccination record: mark a dose done, and file the card for it */}
        <VaccinationRecord
          rows={vaccinations}
          stats={vaccinationStats}
          loading={!vaccinationsLoaded}
          onDataChange={updateVaccinationData}
          withChild={needsChildCard}
        />

        {/* four reminder groups + today's routine timeline */}
        <RemindersSection
          reminders={reminders}
          onAdd={(kind, choices) => { setApptKind(kind ? { kind, choices } : null); setApptOpen(true); }}
          onDelete={(id, seriesId) => changeReminders(
            reminders.filter((r) => (seriesId ? r.seriesId !== seriesId : r.id !== id)),
            reminders,
          )}
          onAddReminder={(r) => changeReminders(
            [...reminders, { ...r, id: `v-${Date.now()}` }],
            reminders,
          )}
          onSuggestExercise={() => setExerciseOpen(true)}
        />

        {/* symptom history */}
        <div className="mt-5">
          <Reveal>
            <GlassCard float className="h-full p-6">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: `${C.rose}1f`, color: C.rose }}>
                  <Activity className="h-[18px] w-[18px]" />
                </span>
                <div>
                  <div className="text-sm font-bold text-ink">{t('dash.recentSymptoms')}</div>
                  <div className="text-xs text-ink-muted">{t('dash.loggedThisWeek')}</div>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                {openSymptoms.length === 0 && (
                  <span className="text-xs font-medium text-ink-faint">{t('dash.nothingLoggedYetToday')}</span>
                )}
                {openSymptoms.map((s) => (
                  <span
                    key={s.id}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1',
                      isUrgent(s, person) ? 'bg-rose-500/12 text-rose-700 ring-rose-500/25'
                        : s.intensity === 'severe' ? 'bg-amber-500/12 text-amber-700 ring-amber-500/25'
                        : 'border border-white/60 bg-white/60 text-ink-soft ring-transparent',
                    )}
                  >
                    {isUrgent(s, person) && <ShieldAlert className="h-3.5 w-3.5" />}
                    {nameIn(s.name, lang)}
                    <span className="text-[10px] uppercase opacity-60">{savedName(t, INTENSITY_LABEL[s.intensity])}</span>
                    {s.daysPresent > 1 && <span className="text-[10px] font-bold opacity-70">· {t('dash.days', { n: s.daysPresent })}</span>}
                  </span>
                ))}
              </div>

              {/* suggestions carried out of the logger */}
              <div className="mt-5 space-y-2.5">
                {advice.length === 0 && (
                  <div className="rounded-2xl bg-gradient-to-br from-brand-50 to-white p-4 ring-1 ring-brand-100">
                    <div className="flex items-center gap-2 text-sm font-bold text-ink">
                      <Sparkles className="h-4 w-4 text-brand-500" />{' '}{t('dash.gentleTip')}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                      {t('dash.nothingLoggedTodayLogging')}
                    </p>
                  </div>
                )}

                {advice.map((a) => (
                  <div key={a.name} className={cn('rounded-2xl px-3.5 py-3 ring-1', TONE_CLASS[a.tone])}>
                    <div className="flex items-center gap-1.5 text-[12px] font-bold">
                      <Lightbulb className="h-3.5 w-3.5 flex-none" />
                      {a.title}
                      <span className="ml-auto text-[10px] font-bold uppercase tracking-wide opacity-75">
                        {t('dash.day', { daysPresent: a.daysPresent, stage: t(`lasting.${a.stage}`) })}
                      </span>
                    </div>
                    <div className="mt-1.5 text-[11.5px] font-semibold leading-relaxed opacity-95">{a.stageNote}</div>
                    {(a.now ?? a.relief[0]) && (
                      <div className="mt-1 text-[11px] font-medium leading-relaxed opacity-90">{a.now ?? causeLine(a.relief[0])}</div>
                    )}
                  </div>
                ))}
              </div>

              {/* doctor report — escalates as symptoms persist */}
              {openSymptoms.length > 0 && (
                <div className={cn('mt-4 rounded-2xl px-3.5 py-3 ring-1', TONE_CLASS[handover.tone])}>
                  <div className="flex items-center gap-2 text-[12px] font-bold">
                    <Stethoscope className="h-3.5 w-3.5" />{' '}{t('dash.forYourCareTeam', { headline: handover.headline })}
                  </div>
                  <ul className="mt-1.5 space-y-1">
                    {handover.lines.map((l) => (
                      <li key={l} className="flex gap-2 text-[11px] font-medium leading-relaxed opacity-90">
                        <span className="mt-1.5 h-1 w-1 flex-none rounded-full bg-current" />{l}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                onClick={() => setLogOpen(true)}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 px-5 py-3 text-sm font-bold text-white shadow-glow transition hover:brightness-105"
              >
                <Plus className="h-[18px] w-[18px]" />{' '}{t('dash.logASymptom')}
              </button>
            </GlassCard>
          </Reveal>
        </div>

        </motion.div>
        )}

        {/* ============================== FIND CARE ============================== */}
        {mounted('care') && (
        <motion.div key="tab-care" className={tab === 'care' ? undefined : 'hidden'} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
          <FindDoctorSection stage={communityStage} />
        </motion.div>
        )}

        {/* ============================== COMMUNITY ============================== */}
        {mounted('community') && (
        <motion.div key="tab-community" className={tab === 'community' ? undefined : 'hidden'} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
          <CommunitySection
            /* her week only while she is expecting — `week` above falls back
               to 0, which every other stage was shown as "Week 0" */
            week={pregnancy?.week ?? null}
            stage={communityStage}
            interests={interests}
            symptoms={shownNames(symptoms)}
            lowHydration={water !== null && water < WATER_GOAL}
          active={tab === 'community'}
          />
        </motion.div>
        )}
      </main>
      <Footer />

      <SymptomModal
        open={logOpen}
        onClose={closeLogger}
        initial={symptoms}
        onSave={(list) => { void saveSymptoms(list).then(bump); }}
        person={person}
        onReadings={fileReadings}
        /* the child's half only appears for a new mother or a parent,
           and carries their age because it decides what counts as urgent */
        child={childState ? {
          name: childState.child.name,
          ageMonths: childState.child.ageMonths,
        } : null}
        initialChild={childSymptoms}
        onSaveChild={(list) => { void saveChildSymptoms(list).then(bump); }}
      />

      <AppointmentModal
        open={apptOpen}
        onClose={() => { setApptOpen(false); setApptKind(null); }}
        reminders={reminders}
        onChange={(next) => changeReminders(next, reminders)}
        initialKind={apptKind?.kind ?? null}
        kindChoices={apptKind?.choices}
        onSuggestExercise={() => { setApptOpen(false); setApptKind(null); setExerciseOpen(true); }}
      />

      <ExerciseSuggestions
        open={exerciseOpen}
        onClose={() => setExerciseOpen(false)}
        reminders={reminders}
        onAddMany={(rs) => changeReminders(
          [...reminders, ...rs.map((r, i) => ({ ...r, id: `e-${Date.now()}-${i}` }))],
          reminders,
        )}
      />

      <AppreciationPopup
        open={notesOpen}
        notes={notes}
        onClose={closeNotes}
        weatherState={weatherNow.state}
        onShareWeather={() => { void weatherNow.enable(); }}
      />
      <PrescriptionTaken papers={rxShown} onClose={() => setRxShown(null)} onReminders={() => { setRxShown(null); setTab('reminders'); }} />
      <SosModal open={sosOpen} onClose={() => setSosOpen(false)} onAlertChange={setLiveAlert} />

      <DailyCheckIn
        open={checkInOpen}
        onClose={() => setCheckInOpen(false)}
        today={vitals.today}
        logHistory={vitals.logHistory}
        readings={vitals.readings}
        due={rhythm.due}
        onSaved={() => { vitals.reload(); setChildStamp((n) => n + 1); bump(); }}
        withChild={needsChildCard}
        /* no pregnancy, no kick count to fill in */
        expecting={Boolean(pregnancy)}
        week={pregnancy?.week}
      />

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        onChangeStage={() => journey.start({ mode: 'choose' })}
        score={report.score}
        band={{ label: report.band.label, tone: TONE_DOT[report.band.tone] }}
      />
    </>
  );
}
