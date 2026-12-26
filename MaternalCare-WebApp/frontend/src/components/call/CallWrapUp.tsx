import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check, ClipboardCopy, Clock, Loader2, Lock, NotebookPen, Phone, RotateCcw, Sparkles, Star, Video, X,
} from 'lucide-react';
import { api, type CallNotes, type VideoCall } from '@/lib/api';
import { RateDialog } from '@/components/ui/RateDialog';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

const initials = (name: string) => name.replace(/^Dr\.?\s+/i, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export function callDuration(sec: number | null, lang: 'en' | 'bn') {
  if (sec == null) return null;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  const text = m ? `${m} min ${s ? `${s} s` : ''}`.trim() : `${s} s`;
  return lang === 'bn'
    ? text.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]).replace('min', 'মিনিট').replace(' s', ' সেকেন্ড')
    : text;
}

/**
 * After a call, or from the call history: this person's own summary of it
 * and the notes it was written from. Nothing here is shared with the other
 * side.
 *
 * When a call has just ended the summary writes and saves itself. It can only
 * be made from the notes: a call is never recorded or transcribed.
 */
export function CallWrapUp({
  call, justEnded, aiSummary, onClose,
}: {
  call: VideoCall | null;
  justEnded: boolean;
  aiSummary: boolean;
  onClose: () => void;
}) {
  const { t, lang, locale } = useT();
  const [loaded, setLoaded] = useState<CallNotes | null>(null);
  const [notes, setNotes] = useState('');
  const [summary, setSummary] = useState('');
  const [source, setSource] = useState<CallNotes['summarySource']>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'drafting' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rating, setRating] = useState<{ id: string; name: string } | null>(null);
  const draftedText = useRef<string | null>(null);

  useEffect(() => {
    if (!call) return undefined;
    let current = true;
    setLoaded(null); setError(null); setState('idle'); setUndo(null); setCopied(false);
    draftedText.current = null;
    (async () => {
      let n: CallNotes = { notes: '', summary: '', summarySource: null, updatedAt: null };
      try {
        n = await api.getCallNotes(call.id);
        if (!current) return;
        const write = justEnded && Boolean(n.notes.trim()) && !n.summary.trim();
        setLoaded(n); setNotes(n.notes); setSummary(n.summary); setSource(n.summarySource);
        if (!write) return;
        setState('drafting');
        const d = await api.draftCallSummary(call.id, n.notes, lang === 'bn' ? 'bn' : 'en');
        const saved = await api.saveCallNotes(call.id, { summary: d.summary, summarySource: d.source });
        if (!current) return;
        draftedText.current = d.summary;
        setLoaded(saved); setSummary(saved.summary); setSource(saved.summarySource); setState('saved');
      } catch (err) {
        if (!current) return;
        setLoaded((l) => l ?? n);
        setError(err instanceof Error ? err.message : String(err));
        setState('error');
      }
    })();
    return () => { current = false; };
    // once per call: a language change must not write the summary again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call, justEnded]);

  useEffect(() => {
    if (!call || rating) return undefined;
    // capture, and stop there: Escape closes this, not the record behind it
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [call, rating, onClose]);

  const dirty = loaded ? notes !== loaded.notes || summary !== loaded.summary : false;

  const draft = async () => {
    if (!call) return;
    setState('drafting'); setError(null);
    try {
      const d = await api.draftCallSummary(call.id, notes, lang === 'bn' ? 'bn' : 'en');
      setUndo(summary);
      setSummary(d.summary);
      setSource(d.source);
      draftedText.current = d.summary;
      setLoaded((l) => (l ? { ...l, notes } : l));       // the draft call saved the notes
      setState('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState('error');
    }
  };

  const save = async () => {
    if (!call) return;
    setState('saving'); setError(null);
    // a draft they then changed is theirs
    const finalSource = !summary.trim() ? null
      : draftedText.current !== null && summary === draftedText.current ? source : summary === loaded?.summary ? source : 'own';
    try {
      const saved = await api.saveCallNotes(call.id, { notes, summary, summarySource: finalSource });
      setLoaded(saved); setSource(saved.summarySource); setUndo(null);
      setState('saved');
      window.setTimeout(() => setState((s) => (s === 'saved' ? 'idle' : s)), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState('error');
    }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(summary); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { /* no clipboard */ }
  };

  if (typeof document === 'undefined') return null;
  const when = call ? new Date(call.answeredAt || call.createdAt) : null;
  const statusWord = call ? t(`call.state.${call.status}`) : '';
  const writing = state === 'drafting';
  const KindIcon = call?.kind === 'audio' ? Phone : Video;

  return createPortal(
    <AnimatePresence>
      {call && (
        <motion.div
          key={call.id}
          className="fixed inset-0 z-[125] flex items-end justify-center p-0 sm:items-center sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.2 } }}
        >
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-md" onClick={onClose} />
          <motion.section
            role="dialog" aria-modal="true" aria-label={t('call.wrap.title', { name: call.with.name })}
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="glass-strong relative flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] shadow-float sm:rounded-[28px]"
          >
            {/* header */}
            <div className="relative flex-none overflow-hidden bg-gradient-to-b from-[#0a8a63] to-[#077150] px-6 pb-5 pt-5 text-white">
              <div className="relative flex items-start gap-3.5">
                <span className="grid h-12 w-12 flex-none place-items-center rounded-2xl bg-white text-base font-extrabold text-emerald-800">
                  {initials(call.with.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-lg font-extrabold">{t('call.wrap.heading')}</h2>
                  <div className="truncate text-[13.5px] font-semibold text-white">{call.with.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-white/90">
                    <span className="flex items-center gap-1"><KindIcon className="h-3.5 w-3.5" />{t(`call.incoming.kind.${call.kind}`)}</span>
                    {when && <span>{when.toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
                    {call.durationSec != null && (
                      <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{callDuration(call.durationSec, lang === 'bn' ? 'bn' : 'en')}</span>
                    )}
                    {call.status !== 'ended' && <span className="rounded-full bg-white/15 px-2 py-0.5 font-bold">{statusWord}</span>}
                  </div>
                </div>
                <button type="button" onClick={onClose} aria-label={t('call.wrap.close')}
                  className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/15 hover:bg-white/25">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* body */}
            <div className="flex-1 overflow-y-auto px-6 pb-4 pt-5">
              {!loaded ? (
                <div className="grid h-40 place-items-center"><Loader2 className="h-6 w-6 animate-spin text-ink-faint" /></div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
                        <Sparkles className="h-3.5 w-3.5 text-emerald-700" /> {t('call.wrap.summary')}
                      </span>
                      {source && summary.trim() && (
                        <span className={cn('rounded-full px-2 py-0.5 text-[10.5px] font-bold',
                          source === 'ai' ? 'bg-violet-500/12 text-violet-700' : source === 'draft' ? 'bg-sky-500/12 text-sky-700' : 'bg-emerald-500/12 text-emerald-700')}>
                          {t(`call.wrap.source.${source}`)}
                        </span>
                      )}
                      <span className="ml-auto flex items-center gap-1.5">
                        {undo !== null && (
                          <button type="button" onClick={() => { setSummary(undo); setUndo(null); setSource(loaded.summarySource); draftedText.current = null; }}
                            className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11.5px] font-bold text-ink-muted hover:bg-white/70 hover:text-ink">
                            <RotateCcw className="h-3.5 w-3.5" /> {t('call.wrap.undo')}
                          </button>
                        )}
                        <button type="button" onClick={() => { void draft(); }} disabled={state === 'drafting' || !notes.trim()}
                          title={!notes.trim() ? t('call.wrap.needNotes') : undefined}
                          className="flex items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-1.5 text-[12px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-45">
                          {state === 'drafting' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                          {aiSummary ? t('call.wrap.draftAi') : t('call.wrap.draft')}
                        </button>
                      </span>
                    </div>
                    {!notes.trim() && !summary.trim() && (
                      <p className="mb-2 text-[13px] leading-relaxed text-ink-soft">{t('call.wrap.nothing')}</p>
                    )}
                    <textarea
                      value={writing && !summary ? t('call.wrap.writing') : summary}
                      readOnly={writing} aria-busy={writing}
                      onChange={(e) => setSummary(e.target.value)} maxLength={8000} rows={summary.trim() || writing ? 9 : 4}
                      placeholder={call.role === 'doctor' ? t('call.wrap.summaryPlaceholderDoctor') : t('call.wrap.summaryPlaceholderMother')}
                      className="w-full resize-y rounded-2xl border border-white/70 bg-white/70 p-3.5 text-[14px] leading-relaxed text-ink placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-brand-400/40"
                    />
                    {source === 'ai' && summary.trim() && (
                      <p className="mt-1.5 text-[11.5px] text-ink-muted">{t('call.wrap.aiCheck')}</p>
                    )}
                  </div>

                  <label className="block">
                    <span className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
                      <NotebookPen className="h-3.5 w-3.5 text-brand-600" /> {t('call.wrap.notes')}
                    </span>
                    <textarea
                      value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={20000} rows={4}
                      placeholder={call.role === 'doctor' ? t('call.notes.placeholderDoctor') : t('call.notes.placeholderMother')}
                      className="w-full resize-y rounded-2xl border border-white/70 bg-white/70 p-3.5 text-[14px] leading-relaxed text-ink placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-brand-400/40"
                    />
                  </label>

                  {error && <p className="rounded-2xl bg-rose-500/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose-700">{error}</p>}

                  {call.answeredAt && (
                    <button type="button" onClick={() => setRating({ id: call.with.id, name: call.with.name })}
                      className="flex items-center gap-1.5 rounded-xl bg-white/70 px-3.5 py-2 text-[13px] font-bold text-ink-soft ring-1 ring-ink/10 transition hover:bg-white hover:text-ink">
                      <Star className="h-4 w-4 text-amber-500" /> {t('call.wrap.rate')}
                    </button>
                  )}

                  <p className="flex items-center gap-1.5 text-[11.5px] text-ink-muted">
                    <Lock className="h-3.5 w-3.5" /> {t('call.wrap.private', { name: call.with.name })}
                  </p>
                </div>
              )}
            </div>

            {/* footer */}
            <div className="flex flex-none items-center gap-2 border-t border-white/60 bg-white/40 px-6 py-3.5">
              {summary.trim() && (
                <button type="button" onClick={() => { void copy(); }}
                  className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12.5px] font-bold text-ink-soft hover:bg-white/70 hover:text-ink">
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <ClipboardCopy className="h-4 w-4" />}
                  {copied ? t('call.wrap.copied') : t('call.wrap.copy')}
                </button>
              )}
              <span className="ml-auto text-[12px] font-semibold text-ink-muted" aria-live="polite">
                {state === 'saved' ? t('call.notes.saved') : dirty ? t('call.wrap.unsaved') : ''}
              </span>
              <button type="button" onClick={onClose}
                className="rounded-xl px-4 py-2 text-[13px] font-bold text-ink-soft hover:bg-white/70 hover:text-ink">
                {t('call.wrap.done')}
              </button>
              <button type="button" onClick={() => { void save(); }} disabled={!loaded || state === 'saving' || !dirty}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 px-4 py-2 text-[13px] font-bold text-white shadow-soft transition hover:brightness-110 disabled:opacity-45">
                {state === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" /> : state === 'saved' ? <Check className="h-4 w-4" /> : null}
                {t('call.wrap.save')}
              </button>
            </div>
          </motion.section>
          <RateDialog person={rating} onClose={() => setRating(null)} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
