import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft, Baby, Check, ChevronDown, ChevronRight, ClipboardList, Info, Loader2, Plus,
  ShieldCheck, Sparkles, Stethoscope, Syringe, X,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import {
  ACTIVE, fmtDay, STAGE_LABEL, STATUS,
  type PlanDose, type PlanItem, type VaccineAdvice, type VaccinePlan,
} from '@/data/vaccines';
import { KIND_COLOR, type Reminder } from '@/data/reminders';
import { savedName, useT } from '@/i18n';

/**
 * Suggested vaccines — her plan, tailored.
 *
 * Three layers, and the screen keeps them visibly apart:
 *
 *   rules      decide every status, date and dose (server, vaccinePlanModel)
 *   clinician  can overrule any item; shown with their name
 *   AI         explains, in her language, labelled as AI — and changes nothing
 *
 * The questions view is how the rules get what they cannot infer: immunity,
 * earlier doses, a weakened immune system. Each answer recalculates the plan.
 */

const VAX = KIND_COLOR.vaccination;

/** The reminder title for an item — also how "already on your schedule" is told. */
const titled = (it: PlanItem, name: string, dose?: string) =>
  `${name}${it.childName ? ` — ${it.childName}` : ''}${dose ? ` · ${dose}` : ''}`;
const titleFor = (it: PlanItem) => titled(it, it.shown ?? it.name, it.nextDose?.shown ?? it.nextDose?.label);
/** The same title in English, as a reminder added before she changed language has it. */
const englishTitle = (it: PlanItem) => titled(it, it.name, it.nextDose?.label);

/** 10am on the dose's first day — or tomorrow, when that day is already here. */
function whenFor(it: PlanItem) {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const from = it.nextDose ? new Date(`${it.nextDose.from}T00:00:00`) : tomorrow;
  const d = from < tomorrow ? tomorrow : from;
  d.setHours(10, 0, 0, 0);
  return d;
}

const SCHEDULABLE = new Set(['due', 'overdue', 'upcoming']);

function Badge({ status }: { status: PlanItem['status'] }) {
  const { t } = useT();
  const s = STATUS[status];
  return (
    <span className={cn('rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide', s.bg, s.tone)}>
      {t(s.label)}
    </span>
  );
}

/* ------------------------------------------------------- dose timeline */

/**
 * The doses on a real calendar rail, with today marked. A window is drawn as a
 * band; a single day as a dot. Done doses are solid, the rest outlined.
 */
function DoseTimeline({ doses, today }: { doses: PlanDose[]; today: string }) {
  const { t, locale } = useT();
  if (!doses.length) return null;
  const at = (d: string) => new Date(`${d}T00:00:00`).getTime();
  const points = doses.flatMap((d) => [at(d.from), at(d.to || d.from)]).concat(at(today));
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = Math.max(1, max - min);
  const pct = (v: number) => 4 + ((v - min) / span) * 92;

  return (
    <div className="rounded-3xl border border-white/60 bg-white/60 p-4">
      <div className="relative h-2 rounded-full bg-ink/[0.07]">
        {doses.map((d, i) => (
          <motion.div
            key={`${d.label}-${i}`}
            className="absolute top-0 h-2 rounded-full"
            style={{
              left: `${pct(at(d.from))}%`,
              background: d.state === 'done' ? VAX : `${VAX}66`,
              minWidth: 8,
            }}
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: `${Math.max(1.5, pct(at(d.to || d.from)) - pct(at(d.from)))}%`, opacity: 1 }}
            transition={{ delay: 0.1 + i * 0.08, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
        <div
          className="absolute -top-1.5 h-5 w-0.5 rounded-full bg-ink/70"
          style={{ left: `${pct(at(today))}%` }}
          title={t('vaxPlan.today')}
        />
      </div>
      <div className="relative mt-1.5 h-3">
        <span
          className="absolute -translate-x-1/2 text-[9.5px] font-bold uppercase tracking-wider text-ink-faint"
          style={{ left: `${pct(at(today))}%` }}
        >
          {t('vaxPlan.today2')}
        </span>
      </div>

      <ul className="mt-2 space-y-1.5">
        {doses.map((d, i) => (
          <li key={`${d.label}-row-${i}`} className="flex items-center justify-between gap-2 text-[12px]">
            <span className="flex items-center gap-2 font-bold text-ink">
              <span
                className="h-2.5 w-2.5 flex-none rounded-full"
                style={d.state === 'done' ? { background: VAX } : { border: `2px solid ${VAX}` }}
              />
              {d.shown ?? d.label}
            </span>
            <span className="text-right font-semibold text-ink-muted">
              {d.state === 'done'
                ? t('vaxPlan.given', { from: fmtDay(d.doneOn || d.from, locale) })
                : d.to ? `${fmtDay(d.from, locale)} – ${fmtDay(d.to, locale)}` : t('vaxPlan.from', { from: fmtDay(d.from, locale) })}
              {d.state === 'overdue' && <span className="ml-1.5 font-bold text-rose-600">{t('vaxPlan.late')}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------ questions */

function Questions({
  plan, onSaved,
}: { plan: VaccinePlan; onSaved: (p: VaccinePlan) => void }) {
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
      const { plan: next } = await api.saveVaccineAnswers(
        Object.fromEntries(changed.map((q) => [q.id, draft[q.id] ?? null])), lang,
      );
      onSaved(next);
    } catch (e) {
      setError(e instanceof Error ? savedName(t, e.message) : t('vaxPlan.couldNotSaveYour'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {plan.missing.includes('pregnancy') && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-amber-500/10 px-3.5 py-3 ring-1 ring-amber-500/25">
          <Info className="mt-0.5 h-4 w-4 flex-none text-amber-600" />
          <p className="text-[12px] font-semibold leading-relaxed text-ink-soft">
            {t('vaxPlan.addTheFirstDay')}
          </p>
        </div>
      )}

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
                  className={cn(
                    'rounded-xl px-3 py-1.5 text-[12px] font-bold transition',
                    on ? 'text-white' : 'bg-white text-ink-soft ring-1 ring-ink/10 hover:ring-ink/20',
                  )}
                  style={on ? { background: VAX } : undefined}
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
        {changed.length ? t('vaxPlan.saveAndUpdateMy') : t('vaxPlan.nothingChangedYet')}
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
  /** adds one to her schedule */
  onAdd: (reminder: Omit<Reminder, 'id'>) => void;
}

type View = { kind: 'list' } | { kind: 'item'; key: string } | { kind: 'questions' };

export function VaccineSuggestions({
  open, onClose, reminders, onAdd,
}: Props) {
  const { t, lang, locale } = useT();
  const [plan, setPlan] = useState<VaccinePlan | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [advice, setAdvice] = useState<VaccineAdvice | null>(null);
  const [aiState, setAiState] = useState<'off' | 'loading' | 'ok' | 'unavailable'>('off');
  const [view, setView] = useState<View>({ kind: 'list' });
  const [added, setAdded] = useState<string | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  // each view starts at its top, not where the last one was scrolled to
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [view]);

  /** Explanations come after the plan, so the plan never waits on them. */
  const explain = useCallback(async (aiOn: boolean) => {
    if (!aiOn) { setAiState('off'); setAdvice(null); return; }
    setAiState('loading');
    try {
      const { advice: a, status } = await api.explainVaccinePlan();
      setAdvice(a);
      setAiState(a ? 'ok' : status === 'off' ? 'off' : 'unavailable');
    } catch {
      setAiState('unavailable');
    }
  }, []);

  useEffect(() => {
    if (!open) { setView({ kind: 'list' }); setAdded(null); setShowSettled(false); return; }
    let live = true;
    setLoadError(null);
    api.getVaccinePlan(lang)
      .then(({ plan: p, ai }) => { if (live) { setPlan(p); explain(ai); } })
      .catch((e) => { if (live) setLoadError(e instanceof Error ? savedName(t, e.message) : t('vaxPlan.couldNotLoadYour')); });
    return () => { live = false; };
  }, [open, explain, lang]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (view.kind !== 'list') setView({ kind: 'list' }); else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, view, onClose]);

  const all = plan ? [...plan.mother, ...plan.children.flatMap((c) => c.items)] : [];
  const picked = view.kind === 'item' ? all.find((i) => i.key === view.key) ?? null : null;

  const already = (it: PlanItem) =>
    reminders.some((r) => r.kind === 'vaccination' && [titleFor(it), englishTitle(it)].includes(r.title));

  const add = (it: PlanItem) => {
    onAdd({
      kind: 'vaccination',
      title: titleFor(it),
      note: it.reason,
      at: whenFor(it).toISOString(),
      repeat: 'once',
    });
    setAdded(it.key);
    setTimeout(() => { setView({ kind: 'list' }); setAdded(null); }, 1100);
  };

  /** One suggestion row, shared by every group so they cannot drift. */
  const Row = (it: PlanItem) => (
    <button
      key={it.key}
      onClick={() => setView({ kind: 'item', key: it.key })}
      className="flex w-full items-center gap-3 rounded-2xl border border-white/60 bg-white/60 p-3 text-left transition hover:bg-white"
    >
      <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl" style={{ background: `${VAX}1f`, color: VAX }}>
        {it.given === 'child' ? <Baby className="h-5 w-5" /> : <Syringe className="h-5 w-5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13.5px] font-extrabold text-ink">{it.shown ?? it.name}</span>
          <Badge status={it.status} />
          {it.clinician && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-peach-500/12 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-peach-700">
              <Stethoscope className="h-2.5 w-2.5" />{' '}{t('vaxPlan.clinician')}
            </span>
          )}
          {already(it) && (
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-700">
              {t('vaxPlan.onYourSchedule')}
            </span>
          )}
        </span>
        <span className="mt-0.5 line-clamp-2 block text-[11.5px] font-medium leading-relaxed text-ink-muted">
          {it.reason}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 flex-none text-ink-faint" />
    </button>
  );

  /** A titled group of rows — a plain function, not a component, so it is not remounted each render. */
  const group = (key: string, title: string, items: PlanItem[]) => (items.length ? (
    <div key={key} className="space-y-2">
      <div className="px-1 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-ink-faint">{title}</div>
      {items.map(Row)}
    </div>
  ) : null);

  const active = (items: PlanItem[]) => items.filter((i) => ACTIVE.includes(i.status));
  const settled = all.filter((i) => !ACTIVE.includes(i.status));

  const subtitle = (() => {
    if (!plan) return t('vaxPlan.workingOutWhatApplies');
    if (picked) return picked.protects;
    if (view.kind === 'questions') return t('vaxPlan.eachAnswerRecalculatesYour');
    const bits = [
      plan.context.pregnancyWeek !== null ? t('vaxPlan.weekOfPregnancy', { pregnancyWeek: plan.context.pregnancyWeek }) : t('vaxPlan.whileYouAre', { x: STAGE_LABEL[plan.context.stage] ? t(STAGE_LABEL[plan.context.stage]) : '' }),
      ...plan.children.map((c) => `${c.name}, ${c.age}`),
    ];
    return bits.join(' · ');
  })();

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
            aria-label={t('vaxPlan.suggestedVaccines')}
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
                    aria-label={t('vaxPlan.backToTheList')}
                    className="mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition hover:text-ink"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold tracking-tight text-ink">
                    {picked ? picked.shown ?? picked.name : view.kind === 'questions' ? t('vaxPlan.tailorYourPlan') : t('vaxPlan.yourVaccinePlan')}
                  </h2>
                  <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>
                </div>
              </div>
              <button
                onClick={onClose}
                aria-label={t('vaxPlan.close')}
                className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div ref={body} className="mt-4 flex-1 overflow-y-auto px-6 pb-2">
              {!plan && !loadError && (
                <div className="flex items-center justify-center gap-2 py-12 text-[12px] font-semibold text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin" />{' '}{t('vaxPlan.loadingYourPlan')}
                </div>
              )}
              {loadError && (
                <p className="rounded-2xl border border-dashed border-rose-300 px-4 py-8 text-center text-[12px] font-semibold text-rose-600">
                  {loadError}
                </p>
              )}

              {plan && view.kind === 'questions' && (
                <Questions
                  plan={plan}
                  onSaved={(p) => { setPlan(p); setView({ kind: 'list' }); explain(aiState !== 'off'); }}
                />
              )}

              {plan && view.kind === 'list' && (
                <motion.div key="list" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="space-y-2">
                  {plan.missing.length > 0 && (
                    <button
                      onClick={() => setView({ kind: 'questions' })}
                      className="flex w-full items-center gap-3 rounded-2xl bg-amber-500/10 p-3 text-left ring-1 ring-amber-500/25 transition hover:bg-amber-500/15"
                    >
                      <ClipboardList className="h-5 w-5 flex-none text-amber-600" />
                      <span className="flex-1 text-[12px] font-semibold leading-relaxed text-ink-soft">
                        <span className="font-extrabold text-ink">
                          {t('vaxPlan.quickQuestion', { n: plan.missing.length, x: plan.missing.length === 1 ? '' : 's' })}
                        </span>{' '}{t('vaxPlan.wouldMakeThisPlan')}
                      </span>
                      <ChevronRight className="h-4 w-4 flex-none text-ink-faint" />
                    </button>
                  )}

                  {/* the AI layer: an explanation, labelled, never a decision */}
                  {aiState === 'loading' && (
                    <div className="flex items-center gap-2 rounded-2xl bg-violet-500/[0.06] px-3.5 py-3 text-[12px] font-semibold text-ink-muted ring-1 ring-violet-500/15">
                      <Sparkles className="h-4 w-4 animate-pulse text-violet-500" />{' '}{t('vaxPlan.writingAPersonalExplanation')}
                    </div>
                  )}
                  {advice?.summary && (
                    <div className="rounded-2xl bg-violet-500/[0.06] px-3.5 py-3 ring-1 ring-violet-500/15">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-700">
                        <Sparkles className="h-3 w-3" />{' '}{t('vaxPlan.aiExplanation')}
                      </div>
                      <p className="mt-1 text-[12.5px] font-semibold leading-relaxed text-ink-soft">{advice.summary}</p>
                      {advice.askClinician.length > 0 && (
                        <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11.5px] font-medium text-ink-muted">
                          {advice.askClinician.map((q) => <li key={q}>{q}</li>)}
                        </ul>
                      )}
                    </div>
                  )}

                  {group('mother', t('vaxPlan.forYou'), active(plan.mother))}
                  {plan.children.map((c) => group(c.id, t('vaxPlan.for', { name: c.name, age: c.age }), active(c.items)))}

                  {all.length > 0 && active(all).length === 0 && (
                    <p className="rounded-2xl border border-dashed border-ink/15 px-4 py-6 text-center text-[12px] font-semibold text-ink-muted">
                      {t('vaxPlan.nothingIsDueEverything')}
                    </p>
                  )}
                  {all.length === 0 && (
                    <p className="rounded-2xl border border-dashed border-ink/15 px-4 py-8 text-center text-[12px] font-semibold text-ink-muted">
                      {t('vaxPlan.noSuggestionsForYour')}
                    </p>
                  )}

                  {settled.length > 0 && (
                    <>
                      <button
                        onClick={() => setShowSettled((v) => !v)}
                        className="flex w-full items-center justify-between px-1 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-ink-faint"
                      >
                        {t('vaxPlan.doneOrNotFor', { n: settled.length })}
                        <ChevronDown className={cn('h-3.5 w-3.5 transition', showSettled && 'rotate-180')} />
                      </button>
                      {showSettled && settled.map(Row)}
                    </>
                  )}

                  {plan.context.olderChildren > 0 && (
                    <p className="px-1 pt-2 text-[11px] font-medium text-ink-faint">
                      {t('vaxPlan.childrenOverFiveAre')}
                    </p>
                  )}
                </motion.div>
              )}

              {plan && picked && (
                <motion.div key={picked.key} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="space-y-3">
                  <div className="rounded-2xl border border-white/60 bg-white/60 p-3.5">
                    <div className="flex items-center gap-2">
                      <Badge status={picked.status} />
                      {picked.childName && (
                        <span className="text-[11px] font-bold text-ink-muted">{t('vaxPlan.for2', { childName: picked.childName })}</span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[13px] font-semibold leading-relaxed text-ink">{picked.reason}</p>
                  </div>

                  {picked.clinician && (
                    <div className="flex items-start gap-2.5 rounded-2xl bg-peach-500/10 px-3.5 py-3 ring-1 ring-peach-500/25">
                      <Stethoscope className="mt-0.5 h-4 w-4 flex-none text-peach-700" />
                      <p className="text-[12px] font-semibold leading-relaxed text-ink-soft">
                        {t('vaxPlan.decidedBy', { x: picked.clinician.by ?? t('vaxPlan.yourClinician'), x2: picked.clinician.on ? t('vaxPlan.on', { x: fmtDay(picked.clinician.on.slice(0, 10), locale) }) : '', x3: picked.clinician.note ? ` “${picked.clinician.note}”` : '' })}
                      </p>
                    </div>
                  )}

                  {advice?.items[picked.key] && (
                    <div className="rounded-2xl bg-violet-500/[0.06] px-3.5 py-3 ring-1 ring-violet-500/15">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-700">
                        <Sparkles className="h-3 w-3" />{' '}{t('vaxPlan.aiExplanation')}
                      </div>
                      <p className="mt-1 text-[12.5px] font-semibold leading-relaxed text-ink-soft">{advice.items[picked.key]}</p>
                    </div>
                  )}

                  <p className="text-[13px] leading-relaxed text-ink-soft">{picked.detail}</p>

                  <DoseTimeline doses={picked.doses} today={plan.today} />

                  {picked.caution && (
                    <div className="flex items-start gap-2.5 rounded-2xl bg-amber-500/10 px-3.5 py-3 ring-1 ring-amber-500/25">
                      <Info className="mt-0.5 h-4 w-4 flex-none text-amber-600" />
                      <p className="text-[12px] font-semibold leading-relaxed text-ink-soft">{picked.caution}</p>
                    </div>
                  )}

                  {picked.needs.some((n) => n !== 'pregnancy') && (
                    <button
                      onClick={() => setView({ kind: 'questions' })}
                      className="flex w-full items-center gap-2 rounded-2xl bg-amber-500/10 px-3.5 py-3 text-left text-[12px] font-bold text-amber-800 ring-1 ring-amber-500/25"
                    >
                      <ClipboardList className="h-4 w-4" />{' '}{t('vaxPlan.answerAQuestionTo')}
                      <ChevronRight className="ml-auto h-4 w-4" />
                    </button>
                  )}

                  {picked.given === 'mother' && picked.forBaby && (
                    <div className="flex items-start gap-2.5 rounded-2xl bg-brand-500/[0.07] px-3.5 py-3 ring-1 ring-brand-500/20">
                      <ShieldCheck className="mt-0.5 h-4 w-4 flex-none text-brand-600" />
                      <p className="text-[12px] font-semibold leading-relaxed text-ink-soft">
                        {t('vaxPlan.givenToYouBut')}
                      </p>
                    </div>
                  )}
                </motion.div>
              )}
            </div>

            {/* footer */}
            <div className="border-t border-white/50 px-6 py-4">
              {picked && SCHEDULABLE.has(picked.status) && picked.nextDose ? (
                <>
                  <button
                    onClick={() => add(picked)}
                    disabled={added === picked.key || already(picked)}
                    className={cn(
                      'inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold text-white transition',
                      added === picked.key || already(picked)
                        ? 'bg-emerald-600'
                        : 'bg-gradient-to-br from-brand-500 to-brand-700 hover:brightness-105',
                    )}
                  >
                    {added === picked.key || already(picked)
                      ? <><Check className="h-[18px] w-[18px]" strokeWidth={3} />{' '}{t('vaxPlan.onYourSchedule')}</>
                      : <><Plus className="h-[18px] w-[18px]" />{' '}{t('vaxPlan.addFor', { toLowerCase: picked.nextDose.shown ?? picked.nextDose.label.toLowerCase(), x: whenFor(picked).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) })}</>}
                  </button>
                  <p className="mt-2 text-center text-[10.5px] font-medium leading-relaxed text-ink-faint">
                    {t('vaxPlan.setToTheFirst')}
                  </p>
                </>
              ) : (
                <p className="text-center text-[11px] font-medium leading-relaxed text-ink-faint">
                  {t('vaxPlan.yourClinicianConfirmsWhat', { x: plan ? t('vaxPlan.workedOutFromYour', { schedule: plan.schedule }) : '' })}
                  {aiState === 'unavailable' && t('vaxPlan.explanationsAreUnavailableRight')}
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
