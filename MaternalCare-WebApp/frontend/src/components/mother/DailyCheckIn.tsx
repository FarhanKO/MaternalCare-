import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Baby, Check, Loader2, Minus, Plus, X } from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { NumberField } from '@/components/ui/NumberField';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import type { ChildLogState, DailyLogEntry, VitalReading } from '@/data/records';
import {
  metricsFor, MOOD_CHOICES, checkInStatus, lastKnown, todaysValues,
  type CheckInDraft, type Metric, type MetricKey,
} from '@/lib/checkin';
import { useT } from '@/i18n';
import { CHILD_ASKED, howOften, type CadenceKey, type Due } from '@clinical';
import { savedName, type TKey } from '@/i18n/translate';

/**
 * The daily check-in sheet.
 *
 * Everything the dashboard charts is entered here. Kicks, mood and water were
 * already reachable from the overview cards; weight, blood pressure and
 * sleep had nowhere to be entered at all, which is why
 * three of the trend charts were drawing sample arrays.
 *
 * A row is only sent if it was actually touched or already had a value —
 * pressing Save must never invent a blood pressure she did not measure.
 */

/**
 * The four questions a paediatrician asks first, and the only four the child
 * log stores. Kept in step with ChildVitals, which writes the same row.
 */
const CHILD_FIELDS: { key: 'feeds' | 'wetNappies' | 'sleepHours' | 'tempC'; label: TKey; hint: TKey; unit: string }[] = [
  { key: 'feeds' as const, label: 'checkin.feeds', hint: 'checkin.breastOrBottleIn', unit: '' },
  { key: 'wetNappies' as const, label: 'checkin.wetNappies', hint: 'checkin.aGoodSignOf', unit: '' },
  { key: 'sleepHours' as const, label: 'checkin.sleep2', hint: 'checkin.totalAcrossTheDay', unit: 'hrs' },
  { key: 'tempC' as const, label: 'checkin.temperature', hint: 'checkin.onlyIfYouTook', unit: '°C' },
];

type ChildKey = (typeof CHILD_FIELDS)[number]['key'];
const childFieldsFor = (months: number | undefined) =>
  CHILD_FIELDS.filter((f) => !(f.key in CHILD_ASKED) || (months ?? 0) < CHILD_ASKED[f.key as keyof typeof CHILD_ASKED]);

interface Props {
  open: boolean;
  onClose: () => void;
  today: DailyLogEntry | undefined;
  /** the recent daily logs, so the header can say how long the gap has been */
  logHistory: DailyLogEntry[];
  readings: VitalReading[];
  /** what she is asked for, and which of it is due today (lib/checkin rhythmFor) */
  due: Due[];
  /** re-fetch the series so the charts pick the new numbers up */
  onSaved: () => void;
  /**
   * Whether to ask about a child as well. True for a new mother and for the
   * parent of a young child — the two stages where half of what matters that
   * day is not about her at all.
   */
  withChild?: boolean;
  /**
   * Whether there is a pregnancy. Decides whether the sheet asks for a kick
   * count, which cannot be answered outside one.
   */
  expecting?: boolean;
  /** her week, because nobody feels kicks at ten */
  week?: number | null;
}

/** Rounds away the float noise 0.1 + 0.2 leaves behind. */
const round = (v: number, dp: number) => Number(v.toFixed(dp));
const show = (v: number, dp: number) =>
  (dp === 0 ? String(Math.round(v)) : String(round(v, dp)).replace(/\.?0+$/, '') || '0');

function Stepper({
  metric, often, due, value, seeded, onNudge, onType, onLeave, onClear,
}: {
  metric: Metric;
  /** "once a week", or why it is only offered */
  often: string;
  due: boolean;
  value: number | undefined;
  /** what the − / + buttons start from when nothing is entered yet */
  seeded: number;
  /**
   * Steps the value in the parent's state. It takes a direction rather than a
   * number because two taps in the same frame would otherwise both read the
   * same stale value and the second increment would be lost.
   */
  onNudge: (dir: 1 | -1) => void;
  onType: (v: number | undefined) => void;
  /** she left the box: an emptied one goes back to what is on the record */
  onLeave: () => void;
  /**
   * Undo an entry made in this sitting. Absent once a value is on the record,
   * because this sheet writes readings and cannot retract one — offering an X
   * that silently does nothing would be worse than not offering it.
   */
  onClear: (() => void) | null;
}) {
  const { t } = useT();
  const filled = value !== undefined;

  const nudge = (dir: 1 | -1) => onNudge(dir);

  return (
    <div className={cn(
      // on a phone the label gets a line of its own: beside the buttons, upper
      // pressure, lower pressure and sugar were all cut to "Bloo…"
      'flex flex-col gap-2 rounded-2xl border p-3 transition sm:flex-row sm:items-center sm:gap-3',
      filled ? 'border-brand-200/70 bg-brand-50/60' : 'border-white/60 bg-white/55',
    )}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="text-[13.5px] font-bold leading-snug text-ink">{t(metric.label)}</span>
          {filled
            ? <Check className="h-3.5 w-3.5 flex-none text-brand-600" strokeWidth={3} />
            : <span className={cn('flex-none rounded-full px-2 py-0.5 text-[10.5px] font-bold',
              due ? 'bg-brand-500/12 text-brand-700' : 'bg-ink/[0.06] text-ink-muted')}>
              {often}
            </span>}
        </div>
        <div className="mt-0.5 text-[11px] font-medium leading-snug text-ink-muted">{t(metric.hint)}</div>
      </div>

      {/* the box and the buttons share one line; the unit hangs below the box */}
      <div className="flex flex-none items-start gap-1.5">
        <button
          type="button"
          aria-label={t('checkin.decrease', { label: t(metric.label) })}
          onClick={() => nudge(-1)}
          className="grid h-9 w-9 place-items-center rounded-xl bg-white/80 text-ink-soft shadow-soft transition hover:text-ink active:scale-95"
        >
          <Minus className="h-4 w-4" />
        </button>

        <div className="w-[4.5rem] text-center">
          <NumberField
            value={value}
            onChange={onType}
            onDone={onLeave}
            placeholder={show(seeded, metric.dp)}
            aria-label={`${t(metric.label)}, ${savedName(t, metric.unit)}`}
            className="block h-9 w-full cursor-text rounded-xl border border-brand-200 bg-white text-center text-base font-extrabold tabular-nums text-ink outline-none placeholder:text-ink-faint focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15"
          />
          <div className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-ink-faint">{savedName(t, metric.unit)}</div>
        </div>

        <button
          type="button"
          aria-label={t('checkin.increase', { label: t(metric.label) })}
          onClick={() => nudge(1)}
          className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500 text-white shadow-soft transition hover:bg-brand-600 active:scale-95"
        >
          <Plus className="h-4 w-4" />
        </button>

        <button
          type="button"
          aria-label={t('checkin.clear', { label: t(metric.label) })}
          disabled={!onClear}
          onClick={() => onClear?.()}
          className={cn('grid h-9 w-8 place-items-center rounded-xl transition',
            onClear ? 'text-ink-faint hover:bg-white/70 hover:text-ink' : 'opacity-0')}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function DailyCheckIn({
  open, onClose, today, logHistory, readings, due, onSaved, withChild = false, expecting = true, week = null,
}: Props) {
  const { t, lang } = useT();
  const saved = useMemo(() => todaysValues(today, readings), [today, readings]);
  const [draft, setDraft] = useState<CheckInDraft>(saved);
  const [busy, setBusy] = useState(false);
  const [childLog, setChildLog] = useState<ChildLogState | null>(null);
  const [childDraft, setChildDraft] = useState<Partial<Record<ChildKey, number>>>({});
  const [childError, setChildError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // the child row for today, so the sheet shows what is already recorded
  useEffect(() => {
    if (!open || !withChild) return;
    let cancelled = false;
    api.getChildLog()
      .then((st) => {
        if (cancelled) return;
        setChildLog(st);
        const t = st.today ?? {};
        setChildDraft({
          feeds: t.feeds ?? undefined,
          wetNappies: t.wetNappies ?? undefined,
          sleepHours: t.sleepHours ?? undefined,
          tempC: t.tempC ?? undefined,
        });
      })
      .catch(() => { if (!cancelled) setChildLog(null); });
    return () => { cancelled = true; };
  }, [open, withChild]);

  // reopening should show what is on the record, not last time's half-edit
  useEffect(() => {
    if (open) { setDraft(saved); setError(null); }
  }, [open, saved]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  // the rows this mother is actually asked for
  const metrics = metricsFor(expecting, week);
  const status = checkInStatus(today, logHistory, readings, metrics, due);
  const rhythm = (key?: CadenceKey) => due.find((d) => d.key === key);
  const filledCount = status.asked.filter((m) => draft[m.key] !== undefined).length
    + (draft.mood && rhythm('mood') ? 1 : 0);
  // a toddler is not asked about feeds, nor one out of nappies about nappies
  const childFields = childFieldsFor(childLog?.child.ageMonths);

  const clear = (key: MetricKey) =>
    setDraft((d) => {
      const next = { ...d };
      delete next[key];
      return next;
    });

  /** Steps one metric, reading the value from the draft React is holding. */
  const nudge = (m: Metric, dir: 1 | -1, seeded: number) =>
    setDraft((d) => {
      const from = d[m.key] ?? seeded;
      const next = Math.min(m.max, Math.max(m.min, from + dir * m.step));
      return { ...d, [m.key]: round(next, m.dp) };
    });

  const childFilled = childFields.filter((f) => childDraft[f.key] !== undefined).length;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
    || childFields.some((f) => childDraft[f.key] !== undefined && childDraft[f.key] !== childLog?.today?.[f.key]);

  /** The first thing wrong with what she typed, or null. */
  const problem = (): string | null => {
    for (const m of metrics) {
      const v = draft[m.key];
      if (v === undefined || v === saved[m.key]) continue;
      if (v < m.min || v > m.max) {
        return t('checkin.cannotBeRightIt', { label: t(m.label), v, min: m.min, max: m.max, unit: savedName(t, m.unit) });
      }
    }
    // half a blood pressure cannot be judged, so it is not filed as one
    const { systolic, diastolic } = draft;
    if ((systolic === undefined) !== (diastolic === undefined)) {
      return t('checkin.bloodPressureNeedsBoth');
    }
    return null;
  };

  const save = async () => {
    const wrong = problem();
    setError(wrong);
    setChildError(null);
    if (wrong) return;
    setBusy(true);
    try {
      // only what changed goes over the wire. Re-sending a blood pressure that
      // is already on today's record would file a second, identical reading.
      const vitals: Record<string, number> = {};
      const log: Record<string, number | string> = {};
      for (const m of metrics) {
        const v = draft[m.key];
        if (v === undefined || v === saved[m.key]) continue;
        if (m.store === 'vitals') vitals[m.key] = v;
        else log[m.key] = v;
      }
      // one reading, not two halves: a corrected upper number goes with its lower
      if (vitals.systolic !== undefined || vitals.diastolic !== undefined) {
        vitals.systolic = draft.systolic!;
        vitals.diastolic = draft.diastolic!;
      }
      if (draft.mood && draft.mood !== saved.mood) log.mood = draft.mood;

      // two stores, two writes — vitals is a reading, the log is a day
      if (Object.keys(vitals).length) await api.addVital(vitals);
      if (Object.keys(log).length) await api.saveDailyLog(log);

      /*
       * The child, if she was asked about one. Only changed answers go,
       * for the same reason as above. A failure here does not discard what
       * has already been saved for her — they are two records, and one can
       * land without the other.
       */
      if (withChild && childLog) {
        const patch: Record<string, number> = {};
        for (const f of childFields) {
          const v = childDraft[f.key];
          if (v === undefined) continue;
          const already = childLog.today?.[f.key];
          if (v === already) continue;
          patch[f.key] = v;
        }
        if (Object.keys(patch).length) {
          try {
            await api.saveChildLog(patch);
          } catch (e) {
            setChildError(e instanceof Error ? savedName(t, e.message) : t('checkin.theBabyPartCould'));
            onSaved(); // hers has landed, and may need showing
            setBusy(false);
            return;
          }
        }
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? savedName(t, err.message) : t('checkin.couldNotSaveYour'));
    } finally {
      setBusy(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[125] flex items-center justify-center p-4"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.22 } }}
        >
          <motion.div
            className="absolute inset-0 bg-ink/35"
            onClick={() => !busy && onClose()}
            initial={{ opacity: 0, backdropFilter: 'blur(0px)', WebkitBackdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />

          <motion.div
            role="dialog" aria-modal="true" aria-label={t('checkin.dailyCheckIn')}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="glass-strong ring-gradient relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-4xl"
          >
            <div className="flex items-start justify-between gap-3 px-6 pt-6">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-ink">{t('checkin.dailyCheckIn')}</h2>
                <p className="mt-1 text-sm text-ink-muted">
                  {status.total > 0 && t('checkin.ofRecordedForToday', { filledCount, total: status.total })}
                  {status.daysSinceLog >= 2 && t('checkin.nothingLoggedForDays', { daysSinceLog: status.daysSinceLog })}
                </p>
              </div>
              <button onClick={() => !busy && onClose()} aria-label={t('checkin.close')}
                className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition-colors hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* progress */}
            <div className="mt-4 px-6">
              <div className="h-1.5 overflow-hidden rounded-full bg-ink/[0.07]">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-brand-500 to-aqua-400"
                  animate={{ width: `${status.total ? (filledCount / status.total) * 100 : 0}%` }}
                  transition={{ type: 'spring', stiffness: 220, damping: 28 }}
                />
              </div>
            </div>

            <div className="mt-4 flex-1 space-y-2 overflow-y-auto px-6 pb-2">
              {metrics.map((m) => {
                const seeded = lastKnown(readings, m.key) ?? m.fallback;
                return (
                  <Stepper
                    key={m.key}
                    metric={m}
                    often={m.only ? t(m.only) : rhythm(m.cadence) ? howOften(rhythm(m.cadence)!.every, lang) : t('common.optional')}
                    due={Boolean(rhythm(m.cadence)?.due)}
                    value={draft[m.key]}
                    seeded={seeded}
                    onNudge={(dir) => nudge(m, dir, seeded)}
                    onType={(v) => (v === undefined ? clear(m.key) : setDraft((d) => ({ ...d, [m.key]: v })))}
                    onLeave={() => setDraft((d) => (d[m.key] === undefined && saved[m.key] !== undefined ? { ...d, [m.key]: saved[m.key] } : d))}
                    onClear={saved[m.key] === undefined && draft[m.key] !== undefined
                      ? () => clear(m.key)
                      : null}
                  />
                );
              })}


              {/*
               * The child's day, for a new mother or a parent.
               *
               * These four questions already existed on the Vitals screen and
               * already wrote to child_logs — but a mother filling in "Update
               * all" had no way to reach them, so the half of her day that is
               * about the baby was the half she had to go and find. Same
               * endpoint, same row: this is another door onto it, not a second
               * store.
               */}
              {withChild && childLog && (
                <div className="mt-4 rounded-2xl border border-aqua-200/60 bg-aqua-50/40 p-3">
                  <div className="flex items-center gap-1.5">
                    <Baby className="h-4 w-4 text-aqua-600" />
                    <span className="text-[13.5px] font-bold text-ink">
                      {t('checkin.sDay', { name: childLog.child.name })}
                    </span>
                    <span className="ml-auto text-[11px] font-semibold text-ink-faint">
                      {t('checkin.ofN', { n: childFilled, total: childFields.length })}
                    </span>
                  </div>

                  <div className="mt-2.5 space-y-2">
                    {childFields.map((f) => (
                      <div key={f.key} className="flex items-center gap-3 rounded-xl bg-white/70 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-bold leading-snug text-ink">{t(f.label)}</div>
                          <div className="text-[11px] leading-snug text-ink-muted">{t(f.hint)}</div>
                        </div>
                        <NumberField
                          value={childDraft[f.key]}
                          placeholder="—"
                          aria-label={t(f.label)}
                          onChange={(v) => setChildDraft((d) => ({ ...d, [f.key]: v }))}
                          className="h-9 w-20 rounded-xl border border-white/70 bg-white/80 text-center text-sm font-bold tabular-nums text-ink outline-none focus:border-aqua-400"
                        />
                        <span className="w-8 text-[10px] font-bold uppercase text-ink-faint">{savedName(t, f.unit)}</span>
                      </div>
                    ))}
                  </div>

                  {childError && (
                    <p className="mt-2 text-[11.5px] font-semibold text-rose-600">{childError}</p>
                  )}
                </div>
              )}

              {/* mood is a choice, not a number */}
              <div className={cn('rounded-2xl border p-3 transition',
                draft.mood ? 'border-brand-200/70 bg-brand-50/60' : 'border-white/60 bg-white/55')}>
                <div className="flex items-center gap-1.5">
                  <span className="text-[13.5px] font-bold text-ink">{t('checkin.howYouFeel')}</span>
                  {draft.mood
                    ? <Check className="h-3.5 w-3.5 text-brand-600" strokeWidth={3} />
                    : <span className={cn('rounded-full px-2 py-0.5 text-[10.5px] font-bold',
                      rhythm('mood') ? 'bg-brand-500/12 text-brand-700' : 'bg-ink/[0.06] text-ink-muted')}>
                      {rhythm('mood') ? howOften(1, lang) : t('common.optional')}
                    </span>}
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {MOOD_CHOICES.map((mood) => (
                    <button
                      key={mood}
                      type="button"
                      onClick={() => setDraft((d) => ({
                        ...d,
                        mood: d.mood === mood && !saved.mood ? undefined : mood,
                      }))}
                      className={cn(
                        'rounded-xl px-2.5 py-1.5 text-[12px] font-bold ring-1 transition',
                        draft.mood === mood
                          ? 'bg-brand-500 text-white ring-brand-500'
                          : 'bg-white/70 text-ink-soft ring-transparent hover:text-ink',
                      )}
                    >
                      {savedName(t, mood)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {error && (
              <div className="mx-6 mt-2 flex items-start gap-2 rounded-2xl bg-rose-500/10 px-3.5 py-2.5 ring-1 ring-rose-500/25">
                <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-rose-600" />
                <span className="text-[12.5px] font-semibold leading-relaxed text-ink-soft">{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 border-t border-white/50 px-6 py-4">
              <span className="text-[11.5px] font-semibold text-ink-muted">
                {t('checkin.onlyWhatYouFill')}
              </span>
              <LiquidButton
                size="md"
                onClick={save}
                icon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              >
                {busy ? t('checkin.saving') : dirty ? t('checkin.saveCheckIn') : t('checkin.done')}
              </LiquidButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
