import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell, Calendar as Check, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Dumbbell,
  Layers, Pill, Repeat, Sparkles, Stethoscope, Syringe, TestTube, Trash2, X,
} from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { cn } from '@/lib/cn';
import {
  canRemoveOwn, countdown, formatDay, formatTime, KIND_COLOR, KIND_LABEL, KIND_ORDER, KIND_SHORT,
  KIND_SUGGESTIONS, SERIES_MAX, collapseSeries, daysInRange, newSeriesId, sameDay, seriesLabel,
  startOfDay, upcoming, type Reminder, type ReminderKind,
} from '@/data/reminders';
import { useT } from '@/i18n';
import { inEnglish, savedName, type TKey } from '@/i18n/translate';

const KIND_ICON: Record<ReminderKind, any> = {
  medicine: Pill, doctor: Stethoscope, test: TestTube, exercise: Dumbbell, vaccination: Syringe,
};

const uid = () => `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const WEEKDAYS: TKey[] = ['addReminder.mon', 'addReminder.tue', 'addReminder.wed', 'addReminder.thu', 'addReminder.fri', 'addReminder.sat', 'addReminder.sun'];

type Phase = 'list' | 'calendar' | 'clock';

/**
 * How the days are chosen.
 *   one    a single day (which may still repeat daily or weekly, as before)
 *   days   any set of days she taps — three clinic days, say
 *   range  every day from a start to an end, optionally only on some weekdays
 * Every day of `days` and `range` gets the same time.
 */
type Mode = 'one' | 'days' | 'range';
const MODES: { id: Mode; label: TKey; icon: any }[] = [
  { id: 'one', label: 'addReminder.oneDay', icon: CalendarDays },
  { id: 'days', label: 'addReminder.specificDays', icon: Layers },
  { id: 'range', label: 'addReminder.dateRange', icon: CalendarRange },
];
/** Sunday-based weekday numbers in Monday-first order, for the chips. */
const WEEKDAY_NUM = [1, 2, 3, 4, 5, 6, 0];

interface Props {
  open: boolean;
  onClose: () => void;
  reminders: Reminder[];
  onChange: (list: Reminder[]) => void;
  /**
   * Open straight on the new-reminder page for this kind, instead of the
   * upcoming list — what each card's "Schedule new" does.
   */
  initialKind?: ReminderKind | null;
  /** kinds she can switch between on that page (Medicines & exercises offers two) */
  kindChoices?: ReminderKind[];
  /** opens the exercise suggestions, offered when the kind is exercise */
  onSuggestExercise?: () => void;
}

/* ---------------- month grid ---------------- */
function MonthGrid({
  month, onMonthChange, selected, between, onPick, reminders, hint,
}: {
  month: Date; onMonthChange: (d: Date) => void;
  /** days drawn as chosen */
  selected: Date[];
  /** days inside a range but not on (e.g. a weekday left out), drawn lighter */
  between?: (d: Date) => boolean;
  onPick: (d: Date) => void; reminders: Reminder[]; hint: string;
}) {
  const { t, locale } = useT();
  const today = startOfDay(new Date());
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  // Monday-first offset
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();

  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const shift = (n: number) => onMonthChange(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <div className="text-lg font-extrabold tracking-tight text-ink">
            {month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
          </div>
          <div className="text-[11px] font-semibold text-ink-muted">{hint}</div>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => shift(-1)} aria-label={t('addReminder.previousMonth')}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/70 bg-white/70 text-ink-soft transition hover:text-ink">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={() => { onMonthChange(new Date(today.getFullYear(), today.getMonth(), 1)); onPick(today); }}
            className="rounded-xl border border-white/70 bg-white/70 px-3 py-2 text-xs font-bold text-ink-soft transition hover:text-ink">
            {t('addReminder.today')}
          </button>
          <button onClick={() => shift(1)} aria-label={t('addReminder.nextMonth')}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/70 bg-white/70 text-ink-soft transition hover:text-ink">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1">
        {WEEKDAYS.map((d) => (
          <div key={d} className="pb-1 text-center text-[10px] font-bold uppercase tracking-wider text-ink-faint">{t(d)}</div>
        ))}

        {cells.map((d, i) => {
          if (!d) return <div key={`e${i}`} />;
          const isPast = d < today;
          const isToday = sameDay(d, today);
          const isSel = selected.some((x) => sameDay(d, x));
          const isBetween = !isSel && Boolean(between?.(d));
          const dayEvents = reminders.filter((r) => sameDay(new Date(r.at), d));
          return (
            <button
              key={d.toISOString()}
              disabled={isPast}
              onClick={() => onPick(d)}
              className={cn(
                'relative flex h-[52px] flex-col items-center justify-start rounded-xl border px-1 pt-1.5 text-xs font-bold transition',
                isSel ? 'border-brand-500 bg-brand-500 text-white shadow-glow'
                  : isBetween ? 'border-brand-300/60 bg-brand-500/10 text-brand-700'
                  : isToday ? 'border-brand-400/60 bg-brand-500/10 text-brand-700'
                  : 'border-white/60 bg-white/55 text-ink-soft hover:bg-white',
                isPast && 'cursor-not-allowed opacity-35 hover:bg-white/55',
              )}
            >
              {d.getDate()}
              <div className="mt-1 flex flex-wrap justify-center gap-0.5">
                {dayEvents.slice(0, 3).map((r) => (
                  <span key={r.id} className="h-1.5 w-1.5 rounded-full"
                    style={{ background: isSel ? 'rgba(255,255,255,0.9)' : KIND_COLOR[r.kind] }} />
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- floating analog clock ---------------- */
function ClockPicker({ hour, minute, setHour, setMinute }: {
  hour: number; minute: number; setHour: (h: number) => void; setMinute: (m: number) => void;
}) {
  const { t } = useT();
  const [mode, setMode] = useState<'hour' | 'minute'>('hour');
  const R = 84, C = 108;
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const isPM = hour >= 12;

  const pos = (i: number, total: number) => {
    const a = (i / total) * Math.PI * 2 - Math.PI / 2;
    return { x: C + R * Math.cos(a), y: C + R * Math.sin(a) };
  };
  const handAngle = mode === 'hour' ? ((h12 % 12) / 12) * 360 : (minute / 60) * 360;

  return (
    <div className="flex flex-col items-center">
      {/* digital readout */}
      <div className="flex items-center gap-1.5">
        <button onClick={() => setMode('hour')}
          className={cn('rounded-xl px-2.5 py-1 text-3xl font-extrabold tabular-nums transition',
            mode === 'hour' ? 'bg-brand-500/15 text-brand-700' : 'text-ink')}>
          {String(h12).padStart(2, '0')}
        </button>
        <span className="text-3xl font-extrabold text-ink-faint">:</span>
        <button onClick={() => setMode('minute')}
          className={cn('rounded-xl px-2.5 py-1 text-3xl font-extrabold tabular-nums transition',
            mode === 'minute' ? 'bg-brand-500/15 text-brand-700' : 'text-ink')}>
          {String(minute).padStart(2, '0')}
        </button>
        <div className="ml-2 flex flex-col gap-1">
          {(['AM', 'PM'] as const).map((p) => (
            <button key={p}
              onClick={() => setHour(p === 'AM' ? h12 % 12 : (h12 % 12) + 12)}
              className={cn('rounded-lg px-2 py-0.5 text-[11px] font-bold transition',
                (p === 'PM') === isPM ? 'bg-brand-500 text-white' : 'bg-white/70 text-ink-muted hover:text-ink')}>
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* face */}
      <div className="relative mt-3">
        <svg width={216} height={216} className="touch-none">
          <circle cx={C} cy={C} r={100} fill="rgba(255,255,255,0.6)" stroke="rgba(63,102,240,0.14)" />
          <line x1={C} y1={C}
            x2={C + (R - 16) * Math.cos((handAngle - 90) * Math.PI / 180)}
            y2={C + (R - 16) * Math.sin((handAngle - 90) * Math.PI / 180)}
            stroke="#3f66f0" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx={C} cy={C} r={4} fill="#3f66f0" />
        </svg>

        {(mode === 'hour'
          ? Array.from({ length: 12 }, (_, i) => ({ v: i === 0 ? 12 : i, i }))
          : Array.from({ length: 12 }, (_, i) => ({ v: i * 5, i }))
        ).map(({ v, i }) => {
          const p = pos(i, 12);
          const active = mode === 'hour' ? h12 === v : minute === v;
          return (
            <button
              key={v}
              onClick={() => {
                if (mode === 'hour') { setHour(isPM ? (v % 12) + 12 : v % 12); setMode('minute'); }
                else setMinute(v);
              }}
              className={cn(
                'absolute grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[13px] font-bold transition',
                active ? 'bg-brand-600 text-white shadow-glow' : 'text-ink-soft hover:bg-brand-500/10',
              )}
              style={{ left: p.x, top: p.y }}
            >
              {String(v).padStart(mode === 'minute' ? 2 : 1, '0')}
            </button>
          );
        })}
      </div>

      <div className="mt-1 text-[11px] font-semibold text-ink-muted">
        {mode === 'hour' ? t('addReminder.chooseTheHour') : t('addReminder.chooseTheMinutes')}
      </div>
    </div>
  );
}

/* ---------------- the modal ---------------- */
export function AppointmentModal({
  open, onClose, reminders, onChange, initialKind = null, kindChoices, onSuggestExercise,
}: Props) {
  const { t, locale } = useT();
  const [phase, setPhase] = useState<Phase>('list');
  const [kind, setKind] = useState<ReminderKind>('doctor');
  const [month, setMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const [mode, setMode] = useState<Mode>('one');
  const [date, setDate] = useState<Date | null>(null);
  const [days, setDays] = useState<Date[]>([]);
  const [rangeStart, setRangeStart] = useState<Date | null>(null);
  const [rangeEnd, setRangeEnd] = useState<Date | null>(null);
  const [weekdays, setWeekdays] = useState<Set<number>>(() => new Set([0, 1, 2, 3, 4, 5, 6]));
  const [hour, setHour] = useState(9);
  const [minute, setMinute] = useState(0);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [repeat, setRepeat] = useState<'once' | 'daily' | 'weekly'>('once');
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setTitle(''); setNote(''); setRepeat('once'); setMode('one'); setError(null);
    setDate(null); setDays([]); setRangeStart(null); setRangeEnd(null);
    setWeekdays(new Set([0, 1, 2, 3, 4, 5, 6]));
  };

  useEffect(() => {
    if (!open) return;
    resetForm();
    setHour(9); setMinute(0);
    // a card's "Schedule new" lands on that kind's page, not the upcoming list
    if (initialKind) { setKind(initialKind); setPhase('calendar'); } else setPhase('list');
  }, [open, initialKind]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && open && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const list = useMemo(() => collapseSeries(upcoming(reminders)), [reminders]);

  /** A doctor's appointment is one visit; the rest can run over several days. */
  const multiAllowed = kind !== 'doctor';
  const choices = kindChoices && kindChoices.length > 1 ? kindChoices : null;

  /** The days she has chosen, whatever the mode, soonest first. */
  const picked = useMemo<Date[]>(() => {
    if (mode === 'one') return date ? [date] : [];
    if (mode === 'days') return [...days].sort((a, b) => a.getTime() - b.getTime());
    if (!rangeStart) return [];
    return daysInRange(rangeStart, rangeEnd ?? rangeStart, weekdays);
  }, [mode, date, days, rangeStart, rangeEnd, weekdays]);

  const startAdd = (k: ReminderKind) => {
    setKind(k); resetForm();
    setPhase('calendar');
  };

  const switchKind = (k: ReminderKind) => {
    setKind(k);
    if (k === 'doctor') { setMode('one'); setDays([]); setRangeStart(null); setRangeEnd(null); }
  };

  const pick = (d: Date) => {
    setError(null);
    if (mode === 'one') { setDate(d); setPhase('clock'); return; }
    if (mode === 'days') {
      setDays((cur) => (cur.some((x) => sameDay(x, d)) ? cur.filter((x) => !sameDay(x, d)) : [...cur, d]));
      return;
    }
    // range: first tap starts it, second ends it, a third starts again
    if (!rangeStart || rangeEnd) { setRangeStart(d); setRangeEnd(null); return; }
    if (d < rangeStart) { setRangeEnd(rangeStart); setRangeStart(d); } else setRangeEnd(d);
  };

  const inRange = (d: Date) => Boolean(mode === 'range' && rangeStart && rangeEnd
    && d >= startOfDay(rangeStart) && d <= startOfDay(rangeEnd));

  const toggleWeekday = (n: number) => setWeekdays((cur) => {
    const next = new Set(cur);
    if (next.has(n)) { if (next.size > 1) next.delete(n); } else next.add(n);
    return next;
  });

  /** The chosen days at the chosen time, with any already past dropped. */
  const times = useMemo(() => {
    const now = Date.now();
    return picked
      .map((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute))
      .filter((d) => d.getTime() > now);
  }, [picked, hour, minute]);
  const skipped = picked.length - times.length;

  const summary = (() => {
    if (!picked.length) return '';
    if (picked.length === 1) return formatDay(picked[0], locale);
    const a = picked[0].toLocaleDateString(locale, { day: 'numeric', month: 'short' });
    const b = picked[picked.length - 1].toLocaleDateString(locale, { day: 'numeric', month: 'short' });
    return t('addReminder.days', { n: picked.length, a, b });
  })();

  const save = () => {
    setError(null);
    const base = { kind, title: title.trim() || inEnglish(KIND_LABEL[kind]), note: note.trim() || undefined };
    if (mode === 'one') {
      if (!date) return;
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute);
      if (repeat === 'once' && at.getTime() < Date.now()) {
        setError(t('addReminder.thatTimeHasAlready'));
        return;
      }
      onChange([...reminders, { id: uid(), ...base, at: at.toISOString(), repeat }]);
      setPhase('list');
      return;
    }
    if (times.length === 0) {
      setError(t('addReminder.everyDayYouChose'));
      return;
    }
    if (times.length > SERIES_MAX) {
      setError(t('addReminder.thatIsDaysThe', { n: times.length, SERIES_MAX }));
      return;
    }
    // one day left over is just an ordinary reminder
    const seriesId = times.length > 1 ? newSeriesId() : undefined;
    onChange([
      ...reminders,
      ...times.map((at) => ({ id: uid(), ...base, at: at.toISOString(), repeat: 'once' as const, seriesId })),
    ]);
    setPhase('list');
  };

  /** Removing a series removes every day of it. */
  const remove = (id: string, seriesId?: string) => onChange(
    seriesId ? reminders.filter((r) => r.seriesId !== seriesId) : reminders.filter((r) => r.id !== id),
  );

  const gridHint = mode === 'one' ? t('addReminder.pickADayFor')
    : mode === 'days' ? t('addReminder.tapEveryDayYou')
    : !rangeStart ? t('addReminder.tapTheFirstDay') : !rangeEnd ? t('addReminder.nowTapTheLast') : t('addReminder.tapADayTo');

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.22 } }}
        >
          <motion.div
            className="absolute inset-0 bg-ink/35"
            onClick={onClose}
            initial={{ opacity: 0, backdropFilter: 'blur(0px)', WebkitBackdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />

          <motion.div
            layout
            role="dialog" aria-modal="true" aria-label={t('addReminder.appointmentsAndReminders')}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="glass-strong ring-gradient relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-4xl"
          >
            {/* header */}
            <div className="flex items-start justify-between gap-3 px-6 pt-6">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-ink">
                  {phase === 'list' ? t('addReminder.upcomingAppointments')
                    : phase === 'calendar' ? t('addReminder.newReminder', { toLowerCase: t(KIND_SHORT[kind]).toLowerCase() })
                    : t('addReminder.setTheTime')}
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  {phase === 'list' ? t('addReminder.everythingYouveSavedSoonest')
                    : phase === 'calendar'
                      ? (mode === 'one' ? t('addReminder.chooseADayFrom') : summary || t('addReminder.chooseTheDaysFrom'))
                    : summary}
                </p>
              </div>
              <button onClick={onClose} aria-label={t('addReminder.close')}
                className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition-colors hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex-1 overflow-y-auto px-6 pb-2">
              {/* ---------- LIST ---------- */}
              {phase === 'list' && (
                <motion.div key="list" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
                  {/* add options on top */}
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('addReminder.addAReminder')}</div>
                  <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {KIND_ORDER.map((k) => {
                      const Icon = KIND_ICON[k];
                      return (
                        <button key={k} onClick={() => startAdd(k)}
                          className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/60 bg-white/60 px-2 py-3 transition hover:bg-white">
                          <span className="grid h-9 w-9 place-items-center rounded-xl"
                            style={{ background: `${KIND_COLOR[k]}1f`, color: KIND_COLOR[k] }}>
                            <Icon className="h-[18px] w-[18px]" />
                          </span>
                          <span className="text-[11px] font-bold text-ink">{t(KIND_SHORT[k])}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* saved list */}
                  <div className="mt-6 flex items-center justify-between">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('addReminder.saved')}</div>
                    <span className="text-[11px] font-semibold text-ink-muted">{t('addReminder.upcoming', { n: list.length })}</span>
                  </div>

                  <div className="mt-2.5 space-y-2">
                    <AnimatePresence initial={false} mode="popLayout">
                      {list.map((r) => {
                        const Icon = KIND_ICON[r.kind];
                        const d = new Date(r.at);
                        const c = countdown(r.at, t);
                        const many = seriesLabel(r, t, locale);
                        return (
                          <motion.div key={r.seriesId ?? r.id} layout
                            initial={{ opacity: 0, y: 8, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, x: -24, scale: 0.95, transition: { duration: 0.2 } }}
                            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                            className="flex items-center gap-3 rounded-2xl border border-white/60 bg-white/60 px-3 py-2.5">
                            <span className="grid h-10 w-10 flex-none place-items-center rounded-xl"
                              style={{ background: `${KIND_COLOR[r.kind]}1f`, color: KIND_COLOR[r.kind] }}>
                              <Icon className="h-[18px] w-[18px]" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-bold text-ink">{savedName(t, r.title)}</div>
                              <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] font-semibold text-ink-muted">
                                {many ? t('addReminder.next') : ''} {formatDay(d, locale)} · {formatTime(d)}
                                {r.repeat && r.repeat !== 'once' && (
                                  <span className="inline-flex items-center gap-0.5 text-brand-600">
                                    <Repeat className="h-3 w-3" />{t(r.repeat === 'daily' ? 'reminders.daily' : 'reminders.weekly')}
                                  </span>
                                )}
                                {many && (
                                  <span className="inline-flex items-center gap-0.5 text-brand-600">
                                    <Layers className="h-3 w-3" />{many}
                                  </span>
                                )}
                              </div>
                              {r.note && <div className="truncate text-[11px] text-ink-faint">{savedName(t, r.note)}</div>}
                            </div>
                            <span className={cn('flex-none rounded-full px-2 py-1 text-[10px] font-bold',
                              c.overdue ? 'bg-rose-500/12 text-rose-700' : 'bg-brand-500/10 text-brand-700')}>
                              {c.text}
                            </span>
                            {/* care a clinician scheduled is theirs to withdraw while they still care for her */}
                            {canRemoveOwn(r) && (
                              <button onClick={() => remove(r.id, r.series ? r.seriesId : undefined)}
                                aria-label={many ? t('addReminder.deleteAllDaysOf', { title: r.title }) : t('addReminder.delete', { title: r.title })}
                                title={many ? t('addReminder.deleteEveryDayOf') : undefined}
                                className="grid h-7 w-7 flex-none place-items-center rounded-lg text-ink-faint transition hover:bg-rose-500/10 hover:text-rose-600">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>

                    {list.length === 0 && (
                      <div className="rounded-2xl border border-dashed border-ink/15 px-3 py-8 text-center text-xs font-medium text-ink-faint">
                        {t('addReminder.nothingSavedYetPick')}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* ---------- CALENDAR ---------- */}
              {phase === 'calendar' && (
                <motion.div key="calendar" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                  {/* Medicines & exercises opens with both on offer */}
                  {choices && (
                    <div className="mb-3 flex gap-1.5">
                      {choices.map((k) => {
                        const Icon = KIND_ICON[k];
                        return (
                          <button key={k} onClick={() => switchKind(k)}
                            className={cn('inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-bold ring-1 transition',
                              kind === k ? 'bg-white text-ink ring-brand-500/30 shadow-soft' : 'bg-white/50 text-ink-muted ring-transparent hover:text-ink')}>
                            <Icon className="h-3.5 w-3.5" style={{ color: KIND_COLOR[k] }} /> {t(KIND_SHORT[k])}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {multiAllowed && (
                    <div className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-ink/[0.04] p-1">
                      {MODES.map((m) => (
                        <button key={m.id} onClick={() => { setMode(m.id); setError(null); }}
                          className={cn('inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11.5px] font-bold transition',
                            mode === m.id ? 'bg-white text-brand-700 shadow-soft' : 'text-ink-muted hover:text-ink')}>
                          <m.icon className="h-3.5 w-3.5" /> {t(m.label)}
                        </button>
                      ))}
                    </div>
                  )}

                  <MonthGrid month={month} onMonthChange={setMonth}
                    selected={picked} between={inRange} onPick={pick} reminders={reminders} hint={gridHint} />

                  {mode === 'range' && rangeStart && (
                    <div className="mt-4">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('addReminder.onTheseDays')}</div>
                      <div className="mt-1.5 flex gap-1">
                        {WEEKDAY_NUM.map((n, i) => (
                          <button key={n} onClick={() => toggleWeekday(n)}
                            className={cn('flex-1 rounded-lg py-1.5 text-[11px] font-bold ring-1 transition',
                              weekdays.has(n) ? 'bg-brand-500/15 text-brand-700 ring-brand-500/25' : 'bg-white/60 text-ink-faint ring-transparent')}>
                            {t(WEEKDAYS[i])}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {mode === 'days' && days.length > 0 && (
                    <button onClick={() => setDays([])}
                      className="mt-3 text-[11px] font-bold text-ink-muted underline-offset-2 hover:text-ink hover:underline">
                      {t('addReminder.clearChosenDay', { n: days.length, x: days.length === 1 ? '' : 's' })}
                    </button>
                  )}

                  <div className="mt-4 flex flex-wrap gap-3">
                    {KIND_ORDER.map((k) => (
                      <span key={k} className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                        <span className="h-2 w-2 rounded-full" style={{ background: KIND_COLOR[k] }} />{t(KIND_SHORT[k])}
                      </span>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* ---------- CLOCK + DETAILS ---------- */}
              {phase === 'clock' && (
                <motion.div key="clock" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 26 }}>
                  <div className="rounded-3xl border border-white/60 bg-white/50 p-4">
                    <ClockPicker hour={hour} minute={minute} setHour={setHour} setMinute={setMinute} />
                    {mode !== 'one' && (
                      <p className="mt-2 text-center text-[11px] font-semibold text-ink-muted">
                        {t('addReminder.sameTimeOnAll', { n: picked.length })}
                        {skipped > 0 && t('addReminder.alreadyPastAtThis', { skipped })}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 space-y-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('addReminder.whatIsIt')}</label>
                        {kind === 'exercise' && onSuggestExercise && (
                          <button onClick={onSuggestExercise}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800">
                            <Sparkles className="h-3 w-3" />{' '}{t('addReminder.suggestedForYou')}
                          </button>
                        )}
                      </div>
                      <input value={title} onChange={(e) => setTitle(e.target.value)}
                        placeholder={t(KIND_LABEL[kind])}
                        className="mt-1.5 h-11 w-full rounded-2xl border border-white/60 bg-white/70 px-4 text-sm font-medium text-ink outline-none transition placeholder:text-ink-faint focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20" />
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {KIND_SUGGESTIONS[kind].map((sg) => (
                          <button key={sg} onClick={() => setTitle(sg)}
                            className={cn('rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                              title === sg ? 'border-brand-500/40 bg-brand-500/15 text-brand-700' : 'border-white/60 bg-white/60 text-ink-soft hover:bg-white')}>
                            {sg}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('addReminder.noteOptional')}</label>
                      <input value={note} onChange={(e) => setNote(e.target.value)}
                        placeholder={t('addReminder.doctorRoomInstructions')}
                        className="mt-1.5 h-11 w-full rounded-2xl border border-white/60 bg-white/70 px-4 text-sm font-medium text-ink outline-none transition placeholder:text-ink-faint focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20" />
                    </div>

                    {/* repeat belongs to a single day; a set of days already says when */}
                    {mode === 'one' && (
                      <div>
                        <label className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('addReminder.repeat')}</label>
                        <div className="mt-1.5 flex gap-1.5">
                          {(['once', 'daily', 'weekly'] as const).map((rp) => (
                            <button key={rp} onClick={() => setRepeat(rp)}
                              className={cn('flex-1 rounded-xl px-3 py-2 text-[11px] font-bold capitalize ring-1 transition',
                                repeat === rp ? 'bg-brand-500/15 text-brand-700 ring-brand-500/25' : 'bg-white/60 text-ink-muted ring-transparent hover:text-ink')}>
                              {rp}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {error && (
                      <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-[12px] font-semibold text-rose-700">{error}</p>
                    )}
                  </div>
                </motion.div>
              )}
            </div>

            {/* footer */}
            <div className="flex items-center justify-between gap-2 border-t border-white/50 px-6 py-4">
              {phase === 'list' && (
                <>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-faint">
                    <Bell className="h-3.5 w-3.5" />{' '}{t('addReminder.sortedByWhatsNext')}
                  </span>
                  <LiquidButton onClick={onClose}>{t('addReminder.done')}</LiquidButton>
                </>
              )}
              {phase === 'calendar' && (
                <>
                  <LiquidButton variant="ghost" onClick={() => setPhase('list')} icon={<ChevronLeft className="h-4 w-4" />}>
                    {initialKind ? t('addReminder.allReminders') : t('addReminder.back')}
                  </LiquidButton>
                  {mode === 'one' ? (
                    <span className="text-[11px] font-semibold text-ink-faint">{t('addReminder.pickADayTo')}</span>
                  ) : (
                    <LiquidButton onClick={() => setPhase('clock')}
                      disabled={picked.length === 0}
                      icon={<ChevronRight className="h-4 w-4" />}>
                      {picked.length ? t('addReminder.nextDay', { n: picked.length, x: picked.length === 1 ? '' : 's' }) : t('addReminder.pickDays')}
                    </LiquidButton>
                  )}
                </>
              )}
              {phase === 'clock' && (
                <>
                  <LiquidButton variant="ghost" onClick={() => setPhase('calendar')} icon={<ChevronLeft className="h-4 w-4" />}>{t('addReminder.back')}</LiquidButton>
                  <LiquidButton onClick={save} icon={<Check className="h-[18px] w-[18px]" />}>
                    {mode === 'one' || times.length <= 1 ? t('addReminder.saveReminder') : t('addReminder.saveDays', { n: times.length })}
                  </LiquidButton>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
