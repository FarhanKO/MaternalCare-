import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bot, HeartHandshake, Send, Trash2 } from 'lucide-react';
import { CallButton, HerCallButtons } from '@/components/mother/UrgentCare';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { api, type CompanionMessage, type CompanionReply, type CompanionState } from '@/lib/api';
import { useCallers, withHerNumber } from '@/lib/callers';
import { cn } from '@/lib/cn';
import { useT, type TKey } from '@/i18n';

const MAX = 1500;

/** What came with the newest answer and is not kept: the rules' notes, a doctor's matter. */
type Extra = Pick<CompanionReply, 'notes' | 'findings' | 'level' | 'medical'>;

/** The real help the app shows in place of the AI. */
function Help({ kind, extra, until }: { kind: 'crisis' | 'safety' | 'medical'; extra?: Extra; until: string | null }) {
  const { t, locale } = useT();
  const navigate = useNavigate();
  const now = extra?.level === 'emergency';
  const text = kind === 'medical' ? t(now ? 'mate.medical.now' : 'mate.medical.today') : t(`mate.${kind}.text` as TKey);
  const lines = kind === 'crisis' ? ['emotional', 'violence'] : kind === 'safety' ? ['violence', 'emotional'] : [];
  const { emergency } = useCallers();
  return (
    <section role="alert" className="rounded-3xl bg-rose-500/10 p-5 ring-1 ring-rose-500/30">
      <div className="flex items-start gap-3">
        <HeartHandshake aria-hidden className="mt-0.5 h-6 w-6 flex-none text-rose-700" />
        <div>
          <h2 className="text-lg font-extrabold leading-snug text-rose-800">{t(`mate.${kind}.title` as TKey)}</h2>
          <p className="mt-1 text-[14.5px] leading-relaxed text-ink">{withHerNumber(text, emergency)}</p>
        </div>
      </div>
      {kind === 'medical' && extra && extra.findings.length > 0 && (
        <ul className="mt-3 space-y-2">
          {extra.findings.map((f) => (
            <li key={f.title} className="rounded-2xl bg-white/80 px-4 py-3">
              <div className="text-sm font-bold text-ink">{f.title}</div>
              <p className="mt-0.5 text-[13.5px] leading-relaxed text-ink-soft">{f.text}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {lines.slice(0, 1).map((id) => <CallButton key={id} id={id} strong />)}
        {/* a guardian only for a health sign: a message about harm may be about them */}
        <HerCallButtons strong={kind === 'medical'} guardian={kind === 'medical'} />
        {lines.slice(1).map((id) => <CallButton key={id} id={id} />)}
      </div>
      <button type="button" onClick={() => navigate('/mother?tab=care')} className="mt-3 min-h-[44px] text-sm font-bold text-rose-800 underline underline-offset-2">{t('mate.doctor')}</button>
      <p className="text-[13px] leading-relaxed text-ink-soft">
        {t('mate.notSaved')}
        {kind === 'crisis' && until && ` ${t('mate.crisis.rest', { time: new Date(until).toLocaleString(locale, { weekday: 'long', hour: 'numeric', minute: '2-digit' }) })}`}
      </p>
    </section>
  );
}

/**
 * /companion — a chat with an AI that listens, for Care Plus.
 *
 * It says it is an AI at the top of the screen the whole time. When a message
 * is about danger the AI is left out and the app shows people to call.
 */
export function Companion() {
  const { t, locale } = useT();
  const navigate = useNavigate();
  const [state, setState] = useState<CompanionState | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [noReply, setNoReply] = useState(false);
  const [extra, setExtra] = useState<{ id: string; is: Extra } | null>(null);
  const [agreeing, setAgreeing] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setProblem(null);
    api.getCompanion().then(setState).catch(() => setProblem(t('mate.wrong.budget')));
  }, [t]);
  useEffect(() => { load(); }, [load]);

  const count = state?.messages.length ?? 0;
  useEffect(() => {
    if (count || sending) end.current?.scrollIntoView({ block: 'end' });
  }, [count, sending, extra]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const words = text.trim();
    if (!words || sending || !state) return;
    setSending(words);
    setText('');
    setProblem(null);
    setNoReply(false);
    setExtra(null);
    try {
      const r = await api.tellCompanion(words);
      if (r.status === 'ok' || r.status === 'help') {
        const last = r.added[r.added.length - 1];
        setExtra({ id: last.id, is: r });
        setState((s) => s && ({
          ...s, left: r.left, until: r.until, status: r.until ? 'resting' : 'ok', messages: [...s.messages, ...r.added],
        }));
      } else {
        // the server says no to the message, or to her: the words go back in the box
        setText(words);
        setNoReply(r.status === 'unavailable');
        setProblem(t(r.status === 'resting' ? 'mate.wrong.budget' : `mate.wrong.${r.status}` as TKey));
        if (!['busy', 'unavailable', 'budget', 'limit'].includes(r.status)) load();
        else setState((s) => s && ({ ...s, left: r.left }));
      }
    } catch (err) {
      setText(words);
      setNoReply(true);
      setProblem(err instanceof Error && /\d/.test(err.message) ? err.message : t('mate.wrong.unavailable'));
    } finally { setSending(null); }
  };

  const agree = async () => {
    setAgreeing(true);
    try { await api.setCompanionConsent(true); load(); } catch { setProblem(t('mate.wrong.budget')); } finally { setAgreeing(false); }
  };
  const clear = async () => {
    if (!window.confirm(t('mate.deleteAsk'))) return;
    try { setState(await api.clearCompanion()); setExtra(null); } catch { setProblem(t('mate.wrong.budget')); }
  };

  const status = state?.status;
  const open = status === 'ok';
  const lastCrisis = [...(state?.messages ?? [])].reverse().find((m) => m.kind === 'crisis')?.id;

  const bubble = (m: Pick<CompanionMessage, 'who' | 'text'>, key: string, faint = false) => (
    <div key={key} className={cn('flex', m.who === 'her' ? 'justify-end' : 'justify-start')}>
      <p className={cn('max-w-[85%] whitespace-pre-wrap break-words rounded-3xl px-4 py-3 text-[15px] leading-relaxed',
        m.who === 'her' ? 'rounded-br-lg bg-brand-600 text-white' : 'rounded-bl-lg bg-white/90 text-ink shadow-soft ring-1 ring-ink/5', faint && 'opacity-70')}>
        <span className="sr-only">{m.who === 'her' ? '' : `${t('mate.title')}: `}</span>
        {m.text}
      </p>
    </div>
  );

  return (
    <div className="mx-auto flex h-[100dvh] max-w-2xl flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex items-center gap-3 border-b border-ink/10 pb-3">
        <button type="button" onClick={() => navigate('/mother')} aria-label={t('common.back')} className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-white/70 text-ink shadow-soft hover:bg-white">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-extrabold leading-tight tracking-tight text-ink">{t('mate.title')}</h1>
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink-soft"><Bot aria-hidden className="h-4 w-4 flex-none" />{t('mate.isAi')}</p>
        </div>
        {count > 0 && (
          <button type="button" onClick={() => void clear()} aria-label={t('mate.delete')} title={t('mate.delete')} className="grid h-11 w-11 flex-none place-items-center rounded-2xl text-ink-soft hover:bg-white/70 hover:text-ink">
            <Trash2 className="h-5 w-5" />
          </button>
        )}
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto py-4" aria-live="polite">
        {!state && !problem && <p className="text-center text-ink-muted">{t('common.loading')}</p>}

        {status === 'consent' && (
          <section className="rounded-3xl bg-white/80 p-6 shadow-soft ring-1 ring-ink/10">
            <h2 className="text-xl font-extrabold tracking-tight text-ink">{t('mate.consent.title')}</h2>
            <ul className="mt-3 list-disc space-y-2.5 pl-5 text-[14.5px] leading-relaxed text-ink-soft marker:text-brand-600">
              {(['1', '2', '5', '3', '4'] as const).map((k) => <li key={k}>{t(`mate.consent.${k}` as TKey)}</li>)}
              <li>{t('mate.private')}</li>
            </ul>
            <LiquidButton className="mt-5 w-full" disabled={agreeing} onClick={() => void agree()}>{t('mate.consent.yes')}</LiquidButton>
          </section>
        )}

        {status && ['off', 'age', 'plan', 'quiet'].includes(status) && (
          <section className="rounded-3xl bg-white/80 p-6 shadow-soft ring-1 ring-ink/10">
            <p className="text-[15px] leading-relaxed text-ink">{t(`mate.wrong.${status}` as TKey)}</p>
            {status === 'plan' && <LiquidButton className="mt-4" onClick={() => navigate('/plans')}>{t('plans.see')}</LiquidButton>}
            {status === 'quiet' && <div className="mt-4 flex flex-wrap gap-2"><CallButton id="emotional" strong /></div>}
          </section>
        )}

        {open && !count && !sending && (
          <div className="space-y-3">
            {bubble({ who: 'ai', text: t('mate.hello') }, 'hello')}
            <p className="px-1 text-[13px] leading-relaxed text-ink-soft">{t('mate.private')}</p>
          </div>
        )}

        {status !== 'consent' && state?.messages.map((m) => {
          const now = extra?.id === m.id ? extra.is : undefined;
          if (m.who === 'help' && m.kind) {
            return now || (status === 'resting' && m.id === lastCrisis)
              ? <Help key={m.id} kind={m.kind} extra={now} until={state.until} />
              : <p key={m.id} className="text-center text-[13px] text-ink-muted">{t('mate.helpShown')}</p>;
          }
          return (
            <div key={m.id} className="space-y-3">
              {bubble(m, m.id)}
              {now && (now.notes.length > 0 || now.medical) && (
                <div className="max-w-[85%] rounded-2xl bg-aqua-500/10 px-4 py-3 text-[13.5px] leading-relaxed text-ink-soft ring-1 ring-aqua-500/25">
                  {now.notes.length > 0 && <div className="text-[12.5px] font-bold text-ink">{t('mate.rules')}</div>}
                  {now.notes.map((x) => <p key={x.title} className="mt-1"><span className="font-bold text-ink">{x.title}:</span> {x.text}</p>)}
                  {now.medical && <p className={cn(now.notes.length > 0 && 'mt-2')}>{t('mate.medical')}</p>}
                  <button type="button" onClick={() => navigate('/mother?tab=reminders')} className="mt-1 min-h-[36px] font-bold text-brand-700 underline underline-offset-2">{t('mate.journal')}</button>
                </div>
              )}
            </div>
          );
        })}

        {sending && (
          <>
            {bubble({ who: 'her', text: sending }, 'sending', true)}
            <p className="px-1 text-[13.5px] font-medium text-ink-soft motion-safe:animate-pulse">{t('mate.thinking')}…</p>
          </>
        )}
        <div ref={end} />
      </div>

      {problem && (
        <p role="alert" className="mb-2 rounded-2xl bg-amber-500/15 px-4 py-2.5 text-[13.5px] font-semibold text-ink">
          {problem}{' '}
          {!state && <button type="button" onClick={load} className="font-bold text-brand-700 underline underline-offset-2">{t('plans.retry')}</button>}
        </p>
      )}

      {/* a reply can also fail because the message was too heavy for the AI: never leave her with only an error */}
      {noReply && <div className="mb-2"><CallButton id="emotional" /></div>}

      {open && (
        <form onSubmit={(e) => void send(e)} className="pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex items-end gap-2 rounded-3xl bg-white/90 p-2 shadow-soft ring-1 ring-ink/10 focus-within:ring-2 focus-within:ring-brand-500">
            <textarea
              value={text} maxLength={MAX} rows={Math.min(5, Math.max(1, text.split('\n').length, Math.ceil(text.length / 42)))}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // on a keyboard Enter sends; on a phone it is a new line
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); void send(); }
              }}
              aria-label={t('mate.write')} placeholder={t('mate.write')}
              className="min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-base leading-normal text-ink outline-none placeholder:text-ink-muted"
            />
            <button type="submit" disabled={!text.trim() || Boolean(sending)} aria-label={t('mate.send')} className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-40">
              <Send className="h-5 w-5" />
            </button>
          </div>
          <p className="mt-1.5 px-2 text-[12px] text-ink-muted">{t('mate.left', { n: (state?.left ?? 0).toLocaleString(locale) })}</p>
        </form>
      )}
    </div>
  );
}
