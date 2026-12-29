import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Check, Loader2, RotateCcw, X } from 'lucide-react';
import { GlassDatePicker } from '@/components/ui/GlassDatePicker';
import { useProfile } from '@/context/ProfileContext';
import { FOCUS_FOR_STAGE } from '@/data/onboarding';
import { savedName, useT, type TKey } from '@/i18n';
import { api, type StageAsk, type StageChangeBody, type StageResult, type StageState } from '@/lib/api';
import { onBack } from '@/lib/backStack';
import { cn } from '@/lib/cn';
import { Moment, Welcome, Working } from './Ceremony';
import { written } from './lettering';
import { isKnownStage, STAGE_THEME, type KnownStage } from './theme';

/**
 * Moving to the next stage, on one account.
 *
 * It opens by itself on the days models/stageModel.js chooses, or from the
 * card and the profile when she comes to it herself. Either way: a question,
 * at most one short form, one save. Then the words, the work and the welcome
 * (Ceremony.tsx), and the dashboard behind is the new one.
 *
 * After a loss nothing is asked and nothing is celebrated: the words, and then
 * the quiet page.
 */
export type StageRequest = { mode: 'choose' } | { mode: 'go'; to: 'pregnant' | 'new-mother' } | { mode: 'ask'; ask: StageAsk };

type Step = 'ask' | 'choose' | 'form' | 'advice' | 'undone' | 'moment' | 'work' | 'welcome';

const CHOICES: KnownStage[] = ['pregnant', 'new-mother', 'parent', 'planning', 'loss'];
const DAY = 86_400_000;
const isoToday = () => new Date().toLocaleDateString('en-CA');

interface Props {
  request: StageRequest | null;
  state: StageState | null;
  /** she has gone, or everything is done */
  onClose: () => void;
  /** saved: the page behind is to be drawn again */
  onChanged: () => void;
}

export function StageJourney({ request, state, onClose, onChanged }: Props) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {request && <Journey key="journey" request={request} state={state} onClose={onClose} onChanged={onChanged} />}
    </AnimatePresence>,
    document.body,
  );
}

function Journey({ request, state, onClose, onChanged }: Omit<Props, 'request'> & { request: StageRequest }) {
  const { t, locale } = useT();
  const navigate = useNavigate();
  const { stage: now, loaded, details } = useProfile();
  const child = state?.child ?? null;

  const [step, setStep] = useState<Step>(request.mode === 'go' ? 'form' : request.mode);
  const [to, setTo] = useState<KnownStage | null>(request.mode === 'go' ? request.to : null);
  const [picked, setPicked] = useState<KnownStage | null>(null);
  const [advice, setAdvice] = useState<'overdue' | 'dates' | null>(null);
  const [result, setResult] = useState<StageResult | null>(null);
  // what it was before: the profile behind moves on while she reads
  const stage = result?.from ?? now;
  const [hadChild, setHadChild] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** where the form was opened from: "back" returns to it */
  const [cameFrom, setCameFrom] = useState<Step | null>(null);
  const ask = request.mode === 'ask' ? request.ask : null;
  const changing = step === 'moment' || step === 'work' || step === 'welcome';

  const fail = (err: unknown) => {
    setBusy(false);
    setError(err instanceof Error ? savedName(t, err.message) : t('reason.thatCouldNotBe'));
  };

  const save = async (body: Omit<StageChangeBody, 'from'>) => {
    setBusy(true);
    setError(null);
    try {
      const done = await api.changeStage({ ...body, from: stage });
      setHadChild(Boolean(child));
      setResult(done);
      setStep('moment');
      onChanged();
    } catch (err) {
      fail(err);
      // changed on another phone meanwhile: this one catches up, and her next press counts
      if ((err as { code?: string }).code === 'ALREADY_CHANGED') { setStep('choose'); setPicked(null); onChanged(); }
    }
  };

  /** Some need a date and some need nothing at all. */
  const choose = (next: KnownStage) => {
    setError(null);
    const needsForm = next === 'pregnant' || next === 'new-mother' || (next === 'parent' && !child?.turnedOne);
    if (!needsForm) { void save({ to: next }); return; }
    setCameFrom(step);
    setTo(next);
    setStep('form');
  };

  const later = async (never = false) => {
    setBusy(true);
    try {
      const said = await api.stageLater(never);
      if (said.advice) { setAdvice(said.advice); setBusy(false); setStep('advice'); return; }
    } catch { /* offline: asked again next time, which is no harm */ }
    onClose();
  };

  const undo = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.undoStage();
      setBusy(false);
      setStep('undone');
      onChanged();
    } catch (err) { fail(err); }
  };
  useEffect(() => {
    if (step !== 'undone') return undefined;
    const end = window.setTimeout(onClose, 2200);
    return () => window.clearTimeout(end);
  }, [step, onClose]);

  /** The cross, the back button, Escape. In the middle of the words it moves on instead of leaving. */
  const leave = () => {
    if (busy) return;
    if (step === 'ask') void later();
    else if (step === 'moment') { if (result?.to === 'loss') onClose(); else setStep('work'); }
    else if (step === 'work') setStep('welcome');
    else onClose();
  };
  const latest = useRef(leave);
  useEffect(() => { latest.current = leave; });
  useEffect(() => onBack(() => latest.current()), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') latest.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const afterWords = useCallback(() => { if (result?.to === 'loss') onClose(); else setStep('work'); }, [result, onClose]);
  const afterWork = useCallback(() => setStep('welcome'), []);
  const theme = STAGE_THEME[result?.to ?? (step === 'advice' ? 'pregnant' : null) ?? to ?? (ask?.to && isKnownStage(ask.to) ? ask.to : isKnownStage(stage) ? stage : 'pregnant')];

  if (step === 'welcome' && result) {
    return (
      <motion.div
        role="dialog" aria-modal="true" aria-label={t('stage.welcome.to')}
        className="fixed inset-0 z-[172]"
        style={{ background: theme.wash }}
        exit={{ opacity: 0, transition: { duration: 0.45, ease: [0.23, 1, 0.32, 1] } }}
      >
        <Welcome result={result} week={details.week} childName={nameOf(state?.child?.name)} onDone={onClose} />
      </motion.div>
    );
  }

  const childName = nameOf(child?.name);
  return (
    <motion.div
      className="fixed inset-0 z-[172] flex items-center justify-center overflow-y-auto p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: result?.to === 'loss' ? 0.9 : 0.2 } }}
      transition={{ duration: 0.25 }}
    >
      <button type="button" tabIndex={-1} aria-hidden onClick={() => { if (!changing) leave(); }} className="fixed inset-0 cursor-default bg-ink/45 backdrop-blur-sm" />
      {/* the colour of where she is going fills the room while she reads */}
      <div aria-hidden className={cn('pointer-events-none fixed inset-0 transition-opacity duration-700 ease-out', changing ? 'opacity-100' : 'opacity-0')} style={{ background: theme.wash }} />

      <motion.div
        role="dialog" aria-modal="true" aria-label={t('stage.change.title')}
        initial={{ opacity: 0, transform: 'scale(0.94)' }}
        animate={{ opacity: 1, transform: 'scale(1)' }}
        exit={{ opacity: 0, transform: 'scale(0.97)', transition: { duration: 0.18 } }}
        transition={{ duration: 0.32, ease: [0.23, 1, 0.32, 1] }}
        className="relative my-auto w-full max-w-md overflow-hidden rounded-4xl border border-white/80 bg-surface-raised shadow-float"
      >
        {!changing && step !== 'undone' && (
          <button
            type="button" onClick={leave} aria-label={t('reason.close')}
            className="absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-2xl text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        )}

        {step === 'ask' && ask && (
          <Panel theme={theme}>
            <Heading title={askTitle(ask, childName, t)} text={askText(ask, t, locale)} />
            {error && <Refused>{error}</Refused>}
            <div className="mt-6 space-y-2.5">
              {ask.kind === 'still' ? (
                <>
                  <Main color={theme.deep} busy={busy} onClick={() => { void later(); }}>{t('stage.ask.still.yes')}</Main>
                  <Second disabled={busy} onClick={() => setStep('choose')}>{t('stage.ask.changed')}</Second>
                </>
              ) : (
                <>
                  <Main color={theme.deep} busy={busy} onClick={() => choose(ask.to as KnownStage)}>{t(`stage.ask.${ask.kind}.yes`)}</Main>
                  {ask.kind === 'parent' && <Second disabled={busy} onClick={() => choose('planning')}>{t('stage.planning.label')}</Second>}
                  <Second disabled={busy} onClick={() => { void later(); }}>{t(`stage.ask.${ask.kind}.no`)}</Second>
                </>
              )}
            </div>
            {ask.kind !== 'still' && (
              <button
                type="button" disabled={busy}
                onClick={() => { if (ask.kind === 'planning' || ask.kind === 'parent') void later(true); else setStep('choose'); }}
                className="mx-auto mt-3 block min-h-[44px] px-4 text-[13px] font-bold text-ink-muted underline decoration-ink/20 underline-offset-4 transition-colors hover:text-ink"
              >
                {t(ask.kind === 'planning' || ask.kind === 'parent' ? 'stage.ask.never' : 'stage.ask.other')}
              </button>
            )}
          </Panel>
        )}

        {step === 'choose' && (
          <Panel theme={null}>
            <Heading title={t('stage.change.title')} text={t('stage.change.intro')} />
            {state?.undo && (
              <div className="mt-4 rounded-2xl bg-ink/[0.045] p-3.5">
                <p className="text-[13px] font-semibold leading-relaxed text-ink-soft">
                  {t('stage.undo.text', { to: t(`stage.name.${state.undo.to}` as TKey) })}
                </p>
                <button
                  type="button" onClick={() => { void undo(); }} disabled={busy}
                  className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4 text-[13px] font-bold text-ink shadow-soft transition-transform duration-150 ease-out active:scale-[0.97] disabled:opacity-60"
                >
                  <RotateCcw className="h-4 w-4" /> {t('stage.undo.button', { from: t(`stage.name.${state.undo.from}` as TKey) })}
                </button>
              </div>
            )}
            <div className="-mx-1 mt-4 min-h-[150px] flex-1 space-y-2 overflow-y-auto overscroll-contain px-1 py-0.5" role="radiogroup" aria-label={t('stage.change.title')}>
              {CHOICES.filter((s) => s !== stage).map((s) => {
                const th = STAGE_THEME[s];
                const on = picked === s;
                return (
                  <button
                    key={s} type="button" role="radio" aria-checked={on} onClick={() => setPicked(s)}
                    className={cn('flex w-full items-center gap-2.5 rounded-2xl border bg-white/70 p-2.5 text-left transition-colors', on ? 'bg-white' : 'border-ink/[0.07] hover:bg-white')}
                    style={on ? { borderColor: th.deep, boxShadow: `inset 0 0 0 1px ${th.deep}` } : undefined}
                  >
                    <span className="grid h-9 w-9 flex-none place-items-center rounded-xl text-white sm:h-10 sm:w-10" style={{ background: th.hero }}><th.icon className="h-5 w-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-bold text-ink">{t(`stage.${s}.label`)}</span>
                      <span className="mt-0.5 block text-[12px] leading-snug text-ink-muted">{t(`stage.${s}.hint`)}</span>
                    </span>
                    <span className="grid h-5 w-5 flex-none place-items-center rounded-full border-2" style={on ? { borderColor: th.deep, background: th.deep } : { borderColor: 'rgb(13 21 38 / 0.18)' }}>
                      {on && <Check className="h-3 w-3 text-white" strokeWidth={4} />}
                    </span>
                  </button>
                );
              })}
            </div>
            {error && <Refused>{error}</Refused>}
            <div className="mt-4">
              <Main color={picked ? STAGE_THEME[picked].deep : '#3d4763'} busy={busy} disabled={!picked} onClick={() => { if (picked) choose(picked); }}>{t('stage.change.confirm')}</Main>
            </div>
          </Panel>
        )}

        {step === 'form' && to && (
          <Panel theme={theme}>
            <DatesForm
              to={to} busy={busy} error={error} color={theme.deep}
              onSave={(body) => { void save(body); }}
              onBackward={cameFrom ? () => { setError(null); setStep(cameFrom); } : undefined}
            />
          </Panel>
        )}

        {step === 'advice' && advice && (
          <Panel theme={theme}>
            <Heading plain title={t(`stage.advice.${advice}.title`)} text={t(`stage.advice.${advice}.text`)} />
            <div className="mt-6 space-y-2.5">
              <Main
                color={theme.deep}
                onClick={() => { onClose(); navigate(advice === 'dates' ? `/onboarding?stage=pregnant&focus=${FOCUS_FOR_STAGE.pregnant}` : '/mother?tab=care'); }}
              >
                {t(`stage.advice.${advice}.button`)}
              </Main>
              <Second onClick={onClose}>{t('stage.advice.ok')}</Second>
            </div>
          </Panel>
        )}

        {step === 'undone' && (
          <div role="status" className="stage-in grid min-h-[220px] place-items-center p-8 text-center text-[18px] font-extrabold leading-relaxed text-ink">{t('stage.undo.done')}</div>
        )}
        {step === 'moment' && result && <Moment result={result} hadChild={hadChild} onDone={afterWords} />}
        {step === 'work' && result && <Working result={result} ready={loaded && now === result.to} onDone={afterWork} />}
      </motion.div>
    </motion.div>
  );
}

/** The app writes "Baby" until she gives a name; that is not a name to greet anyone by. */
const nameOf = (name?: string | null) => (name && name !== 'Baby' ? name : null);

function askTitle(ask: StageAsk, childName: string | null, t: ReturnType<typeof useT>['t']) {
  if (ask.kind === 'birthday') return childName ? t('stage.ask.birthday.title', { name: childName }) : t('stage.ask.birthday.titleNoName');
  return t(ask.kind === 'near' || ask.kind === 'due' ? 'stage.ask.arrived' : `stage.ask.${ask.kind}.title`);
}

function askText(ask: StageAsk, t: ReturnType<typeof useT>['t'], locale: string) {
  if (ask.kind === 'near') return ask.left === 1 ? t('stage.ask.near.tomorrow') : t('stage.ask.near.text', { n: (ask.left ?? 0).toLocaleString(locale) });
  if (ask.kind !== 'due') return t(`stage.ask.${ask.kind}.text`);
  if (!ask.past) return t('stage.ask.due.today');
  return ask.past === 1 ? t('stage.ask.due.yesterday') : t('stage.ask.due.text', { n: ask.past.toLocaleString(locale) });
}

/* ------------------------------------------------------------- the one form */

function DatesForm({ to, busy, error, color, onSave, onBackward }: {
  to: KnownStage;
  busy: boolean;
  error: string | null;
  color: string;
  onSave: (body: Omit<StageChangeBody, 'from'>) => void;
  onBackward?: () => void;
}) {
  const { t, locale } = useT();
  const [dates, setDates] = useState<'lmp' | 'due'>('lmp');
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [sex, setSex] = useState<'female' | 'male' | null>(null);
  const [delivery, setDelivery] = useState<'vaginal' | 'c-section' | null>(null);
  const [missing, setMissing] = useState(false);

  /** what the date she picked means, before she saves it */
  const means = useMemo(() => {
    if (to !== 'pregnant' || !date) return null;
    const lmp = Date.parse(`${date}T00:00:00Z`) - (dates === 'due' ? 280 * DAY : 0);
    const days = Math.round((Date.parse(`${isoToday()}T00:00:00Z`) - lmp) / DAY);
    if (days < 0 || days > 308) return null;
    return t('stage.form.means', {
      week: Math.min(42, Math.floor(days / 7)).toLocaleString(locale),
      due: new Date(lmp + 280 * DAY).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
    });
  }, [to, date, dates, t, locale]);

  const send = () => {
    if (!date) { setMissing(true); return; }
    onSave(to === 'pregnant'
      ? { to, dates, date }
      : { to, birthDate: date, name: name.trim() || undefined, sex: sex ?? undefined, delivery: delivery ?? undefined });
  };

  return (
    <>
      <Heading title={t(`stage.form.${to === 'pregnant' ? 'pregnant' : to === 'parent' ? 'parent' : 'birth'}.title`)} text={t(to === 'pregnant' ? 'stage.form.pregnant.text' : 'stage.form.birth.text')} />
      <div className="mt-5 space-y-4">
        {to === 'pregnant' && (
          <Choice
            label={t('stage.form.which')} value={dates} color={color}
            options={[['lmp', t('stage.form.lmp')], ['due', t('stage.form.due')]]}
            onChange={(v) => { setDates(v ?? dates); setDate(''); }}
          />
        )}
        <div>
          <GlassDatePicker
            label={t(to !== 'pregnant' ? 'stage.form.birthDate' : dates === 'lmp' ? 'stage.form.lmpDate' : 'stage.form.dueDate')}
            value={date} onChange={(v) => { setDate(v); setMissing(false); }}
          />
          {missing && !date && <p role="alert" className="mt-1.5 text-[12.5px] font-bold text-rose-600">{t('stage.form.missing')}</p>}
          {means && <p className="mt-2 text-[13px] font-semibold leading-relaxed text-ink-soft" role="status">{means}</p>}
        </div>
        {to !== 'pregnant' && (
          <>
            <label className="block">
              <span className="text-[12.5px] font-bold text-ink-soft">{t('stage.form.name')}</span>
              <input
                value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} autoComplete="off"
                placeholder={t('stage.form.nameLater')}
                className="mt-1.5 h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 text-[16px] font-medium text-ink outline-none transition-colors placeholder:text-ink-muted/70 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15"
              />
            </label>
            <Choice label={t('stage.form.sex')} value={sex} color={color} options={[['female', t('stage.form.girl')], ['male', t('stage.form.boy')]]} onChange={setSex} />
            {to === 'new-mother' && (
              <Choice label={t('stage.form.delivery')} value={delivery} color={color} options={[['vaginal', t('stage.form.vaginal')], ['c-section', t('stage.form.csection')]]} onChange={setDelivery} />
            )}
          </>
        )}
      </div>
      {error && <Refused>{error}</Refused>}
      <div className="mt-6 space-y-2.5">
        <Main color={color} busy={busy} onClick={send}>{t('stage.form.save')}</Main>
        {to === 'pregnant' && <Second disabled={busy} onClick={() => onSave({ to, dates: 'unknown' })}>{t('stage.form.unknown')}</Second>}
        {onBackward && (
          <button type="button" onClick={onBackward} disabled={busy} className="mx-auto block min-h-[44px] px-4 text-[13px] font-bold text-ink-muted transition-colors hover:text-ink">{t('stage.form.back')}</button>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------- small pieces */

function Panel({ theme, children }: { theme: (typeof STAGE_THEME)[KnownStage] | null; children: ReactNode }) {
  return (
    <div className="stage-in flex max-h-[calc(100dvh-7rem)] flex-col overflow-y-auto overscroll-contain p-5 pt-6 sm:p-8">
      {theme && (
        <span className="mb-4 grid h-14 w-14 flex-none place-items-center rounded-2xl text-white shadow-soft" style={{ background: theme.hero }}>
          <theme.icon className="h-7 w-7" strokeWidth={1.8} />
        </span>
      )}
      {children}
    </div>
  );
}

/** `plain` for advice about her health: a warning is not written in a pretty hand. */
function Heading({ title, text, plain = false }: { title: string; text: string; plain?: boolean }) {
  const bold = 'text-[22px] font-extrabold leading-snug tracking-tight';
  return (
    <>
      <h2 className={cn('text-balance pr-10 text-ink', plain ? bold : written(title, 'text-[30px] font-semibold leading-[1.12]', bold))}>{title}</h2>
      <p className="mt-1.5 text-pretty text-[14.5px] leading-relaxed text-ink-soft">{text}</p>
    </>
  );
}

function Refused({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl bg-rose-500/10 px-3.5 py-3 ring-1 ring-rose-500/25">
      <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-rose-600" />
      <span className="text-[13px] font-semibold leading-relaxed text-ink-soft">{children}</span>
    </div>
  );
}

function Main({ children, color, busy = false, disabled = false, onClick }: {
  children: ReactNode; color: string; busy?: boolean; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button" onClick={onClick} disabled={busy || disabled}
      className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-extrabold text-white shadow-soft outline-none transition-[transform,opacity] duration-150 ease-out focus-visible:ring-4 focus-visible:ring-brand-500/30 active:scale-[0.98] disabled:opacity-50"
      style={{ background: color }}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}{children}
    </button>
  );
}

function Second({ children, disabled = false, onClick }: { children: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button" onClick={onClick} disabled={disabled}
      className="flex min-h-[48px] w-full items-center justify-center rounded-2xl border border-ink/10 bg-white px-5 text-[14.5px] font-bold text-ink-soft outline-none transition-[transform,color] duration-150 ease-out hover:text-ink focus-visible:ring-4 focus-visible:ring-brand-500/30 active:scale-[0.98] disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/** Two answers side by side. Pressing the chosen one again takes it back, for what she may leave open. */
function Choice<V extends string>({ label, value, options, color, onChange }: {
  label: string; value: V | null; options: [V, string][]; color: string; onChange: (v: V | null) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <span className="text-[12.5px] font-bold text-ink-soft">{label}</span>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        {options.map(([v, text]) => (
          <button
            key={v} type="button" aria-pressed={value === v} onClick={() => onChange(value === v ? null : v)}
            className={cn('min-h-[46px] rounded-2xl border px-3 text-[13.5px] font-bold leading-snug transition-colors', value === v ? 'text-white' : 'border-ink/10 bg-white text-ink-soft hover:text-ink')}
            style={value === v ? { background: color, borderColor: color } : undefined}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
