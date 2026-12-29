import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronRight, ClipboardList, Dumbbell, Info,
  Loader2, OctagonAlert, Plus, ShieldCheck, Sparkles, X,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import {
  daysText, INTENSITY_LABEL, INTENSITY_TONE, MISSING_TEXT, timeText,
  type ExerciseAi, type ExerciseItem, type ExercisePlan,
} from '@/data/exercise';
import {
  daysInRange, KIND_COLOR, newSeriesId, SERIES_MAX, upcoming, type Reminder,
} from '@/data/reminders';
import { savedName, useT } from '@/i18n';
import type { TKey } from '@/i18n/translate';

/**
 * Suggested exercise — her plan, tailored.
 *
 *   rules  decide what is safe: the intensity ceiling, what to avoid, and a
 *          ranked list with the reasons (server, exercisePlanModel)
 *   AI     picks the few that suit her best from what the rules allowed, and
 *          says why — labelled as AI, and never shown while exercise is paused
 *
 * Adding one puts it on her schedule as a series: the suggested weekdays, at
 * the suggested time, until the day her suggestions change on their own.
 */

const EX = KIND_COLOR.exercise;
const DAY_SHORT: TKey[] = ['exercise.sun', 'exercise.mon', 'exercise.tue', 'exercise.wed', 'exercise.thu', 'exercise.fri', 'exercise.sat'];
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

const fmtDay = (iso: string, locale?: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

function IntensityBadge({ level }: { level: ExerciseItem['intensity'] }) {
  const { t } = useT();
  return (
    <span className={cn('rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide', INTENSITY_TONE[level])}>
      {t(INTENSITY_LABEL[level])}
    </span>
  );
}

/* ------------------------------------------------------------ questions */

function Questions({ plan, onSaved }: { plan: ExercisePlan; onSaved: (p: ExercisePlan) => void }) {
  const { t, lang } = useT();
  const [draft, setDraft] = useState<Record<string, string | null>>(
    () => Object.fromEntries(plan.questions.map((q) => [q.id, q.answer])),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = plan.questions.filter((q) => draft[q.id] !== q.answer);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const { plan: next } = await api.saveExerciseAnswers(
        Object.fromEntries(changed.map((q) => [q.id, draft[q.id] ?? null])), lang,
      );
      onSaved(next);
    } catch (e) {
      setError(e instanceof Error ? savedName(t, e.message) : t('exercise.couldNotSaveYour'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {plan.questions.map((q) => (
        <div key={q.id} className="rounded-2xl border border-white/60 bg-white/60 p-3.5">
          <div className="text-[13px] font-extrabold text-ink">{q.text}</div>
          {q.hint && <div className="mt-0.5 text-[11.5px] font-medium text-ink-muted">{q.hint}</div>}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {q.options.map((o) => {
              const on = draft[q.id] === o.value;
              return (
                <button
                  key={o.value}
                  onClick={() => setDraft((d) => ({ ...d, [q.id]: on ? null : o.value }))}
                  aria-pressed={on}
                  className={cn('rounded-xl px-3 py-1.5 text-[12px] font-bold transition',
                    on ? 'text-white' : 'bg-white text-ink-soft ring-1 ring-ink/10 hover:ring-ink/20')}
                  style={on ? { background: EX } : undefined}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {error && <p className="text-center text-[12px] font-semibold text-rose-600">{error}</p>}

      <button
        onClick={save}
        disabled={!changed.length || saving}
        className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 px-5 py-3 text-sm font-bold text-white transition hover:brightness-105 disabled:opacity-50"
      >
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" strokeWidth={3} />}
        {changed.length ? t('exercise.saveAndUpdateMy') : t('exercise.nothingChangedYet')}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------- the sheet */

interface Props {
  open: boolean;
  onClose: () => void;
  /** already on her schedule, so nothing is offered twice */
  reminders: Reminder[];
  /** adds the days of one exercise to her schedule */
  onAddMany: (reminders: Omit<Reminder, 'id'>[]) => void;
}

type View = { kind: 'list' } | { kind: 'item'; id: string } | { kind: 'questions' };
type Length = '1w' | '2w' | '4w' | 'review';

export function ExerciseSuggestions({
  open, onClose, reminders, onAddMany,
}: Props) {
  const { t, lang, locale } = useT();
  const [plan, setPlan] = useState<ExercisePlan | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ai, setAi] = useState<ExerciseAi | null>(null);
  const [aiState, setAiState] = useState<'off' | 'loading' | 'ok' | 'unavailable' | 'paused'>('off');
  const [view, setView] = useState<View>({ kind: 'list' });
  const [showMore, setShowMore] = useState(false);
  const [showAvoid, setShowAvoid] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  // the schedule being set up for the open item
  const [days, setDays] = useState<Set<number>>(new Set());
  const [time, setTime] = useState('07:00');
  const [length, setLength] = useState<Length>('review');
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [view]);

  /** AI picks come after the plan, so the plan never waits on them. */
  const askAi = useCallback(async (on: boolean) => {
    if (!on) { setAiState('off'); setAi(null); return; }
    setAiState('loading');
    try {
      const { picks, state } = await api.getExerciseAi();
      setAi(picks);
      setAiState(picks ? 'ok' : state === 'ok' ? 'unavailable' : state);
    } catch {
      setAiState('unavailable');
    }
  }, []);

  useEffect(() => {
    if (!open) { setView({ kind: 'list' }); setAdded(null); setShowMore(false); setShowAvoid(false); return; }
    let live = true;
    setLoadError(null);
    api.getExercisePlan(lang)
      .then(({ plan: p, ai: on }) => { if (live) { setPlan(p); askAi(on && p.status !== 'paused'); } })
      .catch((e) => { if (live) setLoadError(e instanceof Error ? savedName(t, e.message) : t('exercise.couldNotLoadYour')); });
    return () => { live = false; };
  }, [open, askAi, lang]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (view.kind !== 'list') setView({ kind: 'list' }); else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, view, onClose]);

  const all = plan ? [...plan.items, ...plan.more] : [];
  const picked = view.kind === 'item' ? all.find((i) => i.id === view.id) ?? null : null;
  const aiWhy = (id: string) => ai?.picks.find((p) => p.id === id)?.why ?? null;
  const aiPicked = ai ? ai.picks.map((p) => all.find((i) => i.id === p.id)).filter(Boolean) as ExerciseItem[] : [];

  const already = (it: ExerciseItem) =>
    upcoming(reminders).some((r) => r.kind === 'exercise' && [it.name, it.shown].includes(r.title));

  const openItem = (it: ExerciseItem) => {
    setDays(new Set(it.days ?? [0, 1, 2, 3, 4, 5, 6]));
    setTime(it.time);
    setLength('review');
    setView({ kind: 'item', id: it.id });
  };

  /** The days the schedule would put it on, from tomorrow (today too, if the time is still ahead). */
  const schedule = (() => {
    if (!picked || !plan) return [];
    const [h, m] = time.split(':').map(Number);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(start);
    if (length === 'review') {
      const r = new Date(`${plan.reviewOn}T00:00:00`);
      end.setTime(r.getTime() - 86400000);
    } else {
      end.setDate(end.getDate() + ({ '1w': 7, '2w': 14, '4w': 28 } as const)[length] - 1);
    }
    return daysInRange(start, end, days)
      .map((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h || 0, m || 0))
      .filter((d) => d.getTime() > now.getTime())
      .slice(0, SERIES_MAX);
  })();

  const add = (it: ExerciseItem) => {
    if (!schedule.length) return;
    const seriesId = schedule.length > 1 ? newSeriesId() : undefined;
    const note = t('exercise.minSuggestedForYou', { minutes: it.minutes, toLowerCase: t(INTENSITY_LABEL[it.intensity]).toLowerCase() });
    onAddMany(schedule.map((d) => ({
      kind: 'exercise', title: it.shown ?? it.name, note, at: d.toISOString(), repeat: 'once', seriesId,
    })));
    setAdded(it.id);
    setTimeout(() => { setView({ kind: 'list' }); setAdded(null); }, 1100);
  };

  const Row = (it: ExerciseItem) => (
    <button
      key={it.id}
      onClick={() => openItem(it)}
      className="flex w-full items-center gap-3 rounded-2xl border border-white/60 bg-white/60 p-3 text-left transition hover:bg-white"
    >
      <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl" style={{ background: `${EX}1f`, color: EX }}>
        <Dumbbell className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13.5px] font-extrabold text-ink">{it.shown ?? it.name}</span>
          <IntensityBadge level={it.intensity} />
          {ai?.picks.some((p) => p.id === it.id) && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-500/12 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-violet-700">
              <Sparkles className="h-2.5 w-2.5" />{' '}{t('exercise.aiPick')}
            </span>
          )}
          {already(it) && (
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-700">
              {t('exercise.onYourSchedule')}
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[11px] font-bold text-ink-muted">
          {t('exercise.min', { minutes: it.minutes, days: daysText(it.days, t), time: timeText(it.time) })}
        </span>
        <span className="mt-0.5 line-clamp-2 block text-[11.5px] font-medium leading-relaxed text-ink-muted">
          {it.reasons[0]}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 flex-none text-ink-faint" />
    </button>
  );

  const subtitle = (() => {
    if (!plan) return t('exercise.workingOutWhatSuits');
    if (picked) return t('exercise.min2', { minutes: picked.minutes, category: picked.category });
    if (view.kind === 'questions') return t('exercise.eachAnswerRecalculatesYour');
    const c = plan.context;
    const where = c.pregnancyWeek !== null ? t('exercise.weekOfPregnancy', { pregnancyWeek: c.pregnancyWeek })
      : c.postpartumWeeks !== null ? t('exercise.weeksSinceTheBirth', { postpartumWeeks: c.postpartumWeeks })
      : plan.factors[0] ?? '';
    return [where, plan.ceilingLabel].filter(Boolean).join(' · ');
  })();

  const unanswered = plan ? plan.questions.filter((q) => q.answer === null).length : 0;
  const dataGaps = plan ? plan.missing.filter((m) => MISSING_TEXT[m]) : [];

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[125] flex items-center justify-center p-4"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.2 } }}
        >
          <motion.div
            className="absolute inset-0 bg-ink/35"
            onClick={onClose}
            initial={{ opacity: 0, backdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(18px)' }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t('exercise.suggestedExercise')}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="glass-strong ring-gradient relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-4xl"
          >
            {/* header */}
            <div className="flex items-start justify-between gap-3 px-6 pt-6">
              <div className="flex min-w-0 items-start gap-3">
                {view.kind !== 'list' && (
                  <button
                    onClick={() => setView({ kind: 'list' })}
                    aria-label={t('exercise.backToTheList')}
                    className="mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition hover:text-ink"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold tracking-tight text-ink">
                    {picked ? picked.shown ?? picked.name : view.kind === 'questions' ? t('exercise.tailorYourExercise') : t('exercise.exerciseForYou')}
                  </h2>
                  <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>
                </div>
              </div>
              <button onClick={onClose} aria-label={t('exercise.close')}
                className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div ref={body} className="mt-4 flex-1 overflow-y-auto px-6 pb-2">
              {!plan && !loadError && (
                <div className="flex items-center justify-center gap-2 py-12 text-[12px] font-semibold text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin" />{' '}{t('exercise.loadingYourSuggestions')}
                </div>
              )}
              {loadError && (
                <p className="rounded-2xl border border-dashed border-rose-300 px-4 py-8 text-center text-[12px] font-semibold text-rose-600">
                  {loadError}
                </p>
              )}

              {plan && view.kind === 'questions' && (
                <Questions plan={plan} onSaved={(p) => { setPlan(p); setView({ kind: 'list' }); askAi(aiState !== 'off' && p.status !== 'paused'); }} />
              )}

              {plan && view.kind === 'list' && (
                <motion.div key="list" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="space-y-2">
                  {/* safety first: a red flag is the first thing she sees */}
                  {plan.alerts.map((a) => (
                    <div key={a.title}
                      className={cn('flex items-start gap-2.5 rounded-2xl px-3.5 py-3 ring-1',
                        a.level === 'stop' ? 'bg-rose-500/10 ring-rose-500/30'
                          : a.level === 'warn' ? 'bg-amber-500/10 ring-amber-500/25'
                          : 'bg-brand-500/[0.07] ring-brand-500/20')}>
                      {a.level === 'stop' ? <OctagonAlert className="mt-0.5 h-4 w-4 flex-none text-rose-600" />
                        : a.level === 'warn' ? <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-amber-600" />
                        : <Info className="mt-0.5 h-4 w-4 flex-none text-brand-600" />}
                      <div>
                        <div className="text-[12.5px] font-extrabold text-ink">{a.title}</div>
                        <p className="mt-0.5 text-[12px] font-medium leading-relaxed text-ink-soft">{a.text}</p>
                      </div>
                    </div>
                  ))}

                  {unanswered > 0 && (
                    <button
                      onClick={() => setView({ kind: 'questions' })}
                      className="flex w-full items-center gap-3 rounded-2xl bg-amber-500/10 p-3 text-left ring-1 ring-amber-500/25 transition hover:bg-amber-500/15"
                    >
                      <ClipboardList className="h-5 w-5 flex-none text-amber-600" />
                      <span className="flex-1 text-[12px] font-semibold leading-relaxed text-ink-soft">
                        <span className="font-extrabold text-ink">{t('exercise.quickQuestion', { unanswered, x: unanswered === 1 ? '' : 's' })}</span>{' '}{t('exercise.wouldMakeTheseFit')}
                      </span>
                      <ChevronRight className="h-4 w-4 flex-none text-ink-faint" />
                    </button>
                  )}

                  {dataGaps.length > 0 && (
                    <ul className="space-y-1 rounded-2xl border border-dashed border-ink/15 px-3.5 py-2.5">
                      {dataGaps.map((m) => (
                        <li key={m} className="flex items-start gap-2 text-[11.5px] font-medium text-ink-muted">
                          <Info className="mt-0.5 h-3.5 w-3.5 flex-none text-ink-faint" /> {t(MISSING_TEXT[m])}
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* weekly target */}
                  {plan.status !== 'paused' && (
                    <div className="rounded-2xl border border-white/60 bg-white/60 px-3.5 py-3">
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-ink-faint">
                        <span>{t('exercise.thisWeeksAim')}</span>
                        <span className="text-ink-muted">{t('exercise.min3', { planned: plan.weekly.planned, target: plan.weekly.target })}</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]">
                        <motion.div className="h-full rounded-full" style={{ background: EX }}
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(100, (plan.weekly.planned / Math.max(1, plan.weekly.target)) * 100)}%` }}
                          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
                      </div>
                      <p className="mt-2 text-[11.5px] font-medium leading-relaxed text-ink-muted">{plan.weekly.text}</p>
                    </div>
                  )}

                  {/* the AI layer: picks from what the rules allowed, labelled */}
                  {aiState === 'loading' && (
                    <div className="flex items-center gap-2 rounded-2xl bg-violet-500/[0.06] px-3.5 py-3 text-[12px] font-semibold text-ink-muted ring-1 ring-violet-500/15">
                      <Sparkles className="h-4 w-4 animate-pulse text-violet-500" />{' '}{t('exercise.pickingTheBestFit')}
                    </div>
                  )}
                  {ai && (ai.summary || aiPicked.length > 0) && (
                    <div className="rounded-2xl bg-violet-500/[0.06] px-3.5 py-3 ring-1 ring-violet-500/15">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-700">
                        <Sparkles className="h-3 w-3" />{' '}{t('exercise.aiSuggestion')}
                      </div>
                      {ai.summary && <p className="mt-1 text-[12.5px] font-semibold leading-relaxed text-ink-soft">{ai.summary}</p>}
                      {aiPicked.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {aiPicked.map((it) => (
                            <button key={it.id} onClick={() => openItem(it)}
                              className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-bold text-violet-700 ring-1 ring-violet-500/20 hover:bg-white">
                              {it.shown ?? it.name}
                            </button>
                          ))}
                        </div>
                      )}
                      {ai.tips.length > 0 && (
                        <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11.5px] font-medium text-ink-muted">
                          {ai.tips.map((t) => <li key={t}>{t}</li>)}
                        </ul>
                      )}
                    </div>
                  )}

                  {plan.items.length > 0 && (
                    <div className="px-1 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-ink-faint">
                      {plan.status === 'paused' ? t('exercise.stillFineWhileYou') : t('exercise.suggestedForYou')}
                    </div>
                  )}
                  {plan.items.map(Row)}

                  {plan.more.length > 0 && (
                    <>
                      <button onClick={() => setShowMore((v) => !v)}
                        className="flex w-full items-center justify-between px-1 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-ink-faint">
                        {t('exercise.alsoFineForYou', { n: plan.more.length })}
                        <ChevronDown className={cn('h-3.5 w-3.5 transition', showMore && 'rotate-180')} />
                      </button>
                      {showMore && plan.more.map(Row)}
                    </>
                  )}

                  {plan.avoid.length > 0 && (
                    <>
                      <button onClick={() => setShowAvoid((v) => !v)}
                        className="flex w-full items-center justify-between px-1 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-ink-faint">
                        {t('exercise.notForYouRight', { n: plan.avoid.length })}
                        <ChevronDown className={cn('h-3.5 w-3.5 transition', showAvoid && 'rotate-180')} />
                      </button>
                      {showAvoid && plan.avoid.map((a) => (
                        <div key={a.id} className="rounded-2xl border border-dashed border-ink/15 px-3.5 py-2.5">
                          <div className="text-[12.5px] font-bold text-ink-soft">{a.shown ?? a.name}</div>
                          <div className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-ink-muted">{a.why}</div>
                        </div>
                      ))}
                    </>
                  )}

                  {plan.factors.length > 0 && (
                    <div className="pt-3">
                      <div className="px-1 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('exercise.whatWeLookedAt')}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {plan.factors.map((f) => (
                          <span key={f} className="rounded-full bg-ink/[0.05] px-2 py-0.5 text-[10.5px] font-semibold text-ink-muted">{f}</span>
                        ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}

              {plan && picked && (
                <motion.div key={picked.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="space-y-3">
                  <div className="rounded-2xl border border-white/60 bg-white/60 p-3.5">
                    <div className="flex items-center gap-2">
                      <IntensityBadge level={picked.intensity} />
                      <span className="text-[11px] font-bold text-ink-muted">{t('exercise.minutes', { minutes: picked.minutes })}</span>
                    </div>
                    <ul className="mt-1.5 space-y-1">
                      {picked.reasons.map((r) => (
                        <li key={r} className="text-[13px] font-semibold leading-relaxed text-ink">{r}</li>
                      ))}
                    </ul>
                  </div>

                  {aiWhy(picked.id) && (
                    <div className="rounded-2xl bg-violet-500/[0.06] px-3.5 py-3 ring-1 ring-violet-500/15">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-700">
                        <Sparkles className="h-3 w-3" />{' '}{t('exercise.whyTheAiPicked')}
                      </div>
                      <p className="mt-1 text-[12.5px] font-semibold leading-relaxed text-ink-soft">{aiWhy(picked.id)}</p>
                    </div>
                  )}

                  <div>
                    <div className="px-1 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('exercise.howToDoIt')}</div>
                    <ol className="list-decimal space-y-1 pl-5 text-[12.5px] leading-relaxed text-ink-soft">
                      {picked.steps.map((st) => <li key={st}>{st}</li>)}
                    </ol>
                  </div>

                  {picked.cautions.map((c) => (
                    <div key={c} className="flex items-start gap-2.5 rounded-2xl bg-amber-500/10 px-3.5 py-3 ring-1 ring-amber-500/25">
                      <Info className="mt-0.5 h-4 w-4 flex-none text-amber-600" />
                      <p className="text-[12px] font-semibold leading-relaxed text-ink-soft">{c}</p>
                    </div>
                  ))}

                  {/* the schedule it goes on */}
                  <div className="rounded-2xl border border-white/60 bg-white/60 p-3.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">{t('exercise.putItOnYour')}</div>
                    <div className="mt-2 flex gap-1">
                      {MON_FIRST.map((n) => (
                        <button key={n}
                          onClick={() => setDays((cur) => {
                            const next = new Set(cur);
                            if (next.has(n)) { if (next.size > 1) next.delete(n); } else next.add(n);
                            return next;
                          })}
                          className={cn('flex-1 rounded-lg py-1.5 text-[11px] font-bold ring-1 transition',
                            days.has(n) ? 'text-white ring-transparent' : 'bg-white text-ink-faint ring-ink/10')}
                          style={days.has(n) ? { background: EX } : undefined}>
                          {t(DAY_SHORT[n])}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <label className="text-[11.5px] font-bold text-ink-muted" htmlFor="ex-time">{t('exercise.at')}</label>
                      <input id="ex-time" type="time" value={time} onChange={(e) => setTime(e.target.value || '07:00')}
                        className="h-9 rounded-xl border border-white/60 bg-white px-2.5 text-[12.5px] font-bold text-ink outline-none focus:ring-2 focus:ring-brand-500/20" />
                      <span className="text-[11.5px] font-bold text-ink-muted">{t('exercise.for')}</span>
                      <select value={length} onChange={(e) => setLength(e.target.value as Length)}
                        className="h-9 rounded-xl border border-white/60 bg-white px-2 text-[12.5px] font-bold text-ink outline-none focus:ring-2 focus:ring-brand-500/20">
                        <option value="review">{t('exercise.untilWhenThisChanges', { reviewOn: fmtDay(plan.reviewOn, locale) })}</option>
                        <option value="1w">{t('exercise.1Week')}</option>
                        <option value="2w">{t('exercise.2Weeks')}</option>
                        <option value="4w">{t('exercise.4Weeks')}</option>
                      </select>
                    </div>
                    <p className="mt-2 text-[11px] font-medium text-ink-faint">
                      {schedule.length
                        ? t('exercise.sessionFirst', { n: schedule.length, x: schedule.length === 1 ? '' : 's', x2: schedule[0].toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }) })
                        : t('exercise.noDaysLeftIn')}
                    </p>
                  </div>
                </motion.div>
              )}
            </div>

            {/* footer */}
            <div className="border-t border-white/50 px-6 py-4">
              {picked ? (
                <button
                  onClick={() => add(picked)}
                  disabled={added === picked.id || !schedule.length}
                  className={cn('inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold text-white transition disabled:opacity-60',
                    added === picked.id ? 'bg-emerald-600' : 'bg-gradient-to-br from-brand-500 to-brand-700 hover:brightness-105')}
                >
                  {added === picked.id
                    ? <><Check className="h-[18px] w-[18px]" strokeWidth={3} />{' '}{t('exercise.onYourSchedule')}</>
                    : <><Plus className="h-[18px] w-[18px]" />{' '}{t('exercise.addSession', { n: schedule.length, x: schedule.length === 1 ? '' : 's' })}</>}
                </button>
              ) : (
                <p className="flex items-start justify-center gap-1.5 text-center text-[11px] font-medium leading-relaxed text-ink-faint">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-none" />
                  <span>
                    {t('exercise.workedOutFromAcog')}
                    {aiState === 'unavailable' && t('exercise.aiSuggestionsAreUnavailable')}
                  </span>
                </p>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
