import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AudioLines, Check, ChevronDown, ClipboardCopy, Clock, Loader2, Lock, MessageSquareText, NotebookPen, Phone, RotateCcw,
  Sparkles, Star, Video, X,
} from 'lucide-react';
import { api, type CallDraft, type CallNotes, type CallRecord, type VideoCall } from '@/lib/api';
import { PlanNote } from '@/components/ui/PlanNote';
import { RateDialog } from '@/components/ui/RateDialog';
import { onBack } from '@/lib/backStack';
import { cn } from '@/lib/cn';
import { useT, type Lang } from '@/i18n';
import { speechSettled } from './callSpeech';
import { PictureAdder, type NewPicture } from './PictureAdder';
import { PictureStrip } from './PictureStrip';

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

const SUMMARY_LANG = 'maternalcare.call.summaryLang';
/** After hanging up, how long the other side's last words may still take to arrive. */
const OTHERS_LAST_WORDS_MS = 3000;
const SAVE_MS = 1200;

const hasMaterial = (r: CallRecord) => Boolean(
  r.notes.trim() || r.theirs?.notes.trim() || r.messages.length || r.transcript.length,
);

/**
 * After a call, or from the call history: this person's summary of it, both
 * people's notes side by side, and the conversation it was made from.
 *
 * The summary writes itself, from what was said, both notes and the messages:
 * here while this is open, on the server a moment after the call when it is
 * not. Everything here saves itself: closing this never loses a word.
 *
 * It is written only where the mother's plan has it. On Free she sees what a
 * paid plan would do, and the doctor may still write a summary by hand.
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
  const [record, setRecord] = useState<CallRecord | null>(null);
  const [notes, setNotes] = useState('');
  const [summary, setSummary] = useState('');
  const [source, setSource] = useState<CallNotes['summarySource']>(null);
  const [from, setFrom] = useState<CallDraft['from'] | null>(null);
  const [undo, setUndo] = useState<{ text: string; source: CallNotes['summarySource'] } | null>(null);
  const [writing, setWriting] = useState(false);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rating, setRating] = useState<{ id: string; name: string } | null>(null);
  const [sumLang, setSumLang] = useState<Lang>(() => {
    const kept = localStorage.getItem(SUMMARY_LANG);
    return kept === 'bn' || kept === 'en' ? kept : lang;
  });

  /* ------------------------------------------------ saving as they type */
  const pending = useRef<{ id: string; notes?: string; summary?: string; summarySource?: CallNotes['summarySource'] } | null>(null);
  const timer = useRef(0);
  const flush = useCallback(async (closing = false) => {
    window.clearTimeout(timer.current);
    const job = pending.current;
    if (!job) return;
    pending.current = null;
    setSaving('saving');
    const { id, ...body } = job;
    try {
      await api.saveCallNotes(id, body, closing);
      setSaving(pending.current ? 'saving' : 'saved');
    } catch (err) {
      // keep it, under anything typed since, and try again
      pending.current = { ...job, ...(pending.current ?? {}) };
      setSaving('error');
      setError(err instanceof Error ? err.message : String(err));
      timer.current = window.setTimeout(() => { void flush(); }, 5000);
    }
  }, []);
  const queue = (id: string, part: Omit<NonNullable<typeof pending.current>, 'id'>) => {
    pending.current = { ...pending.current, ...part, id };
    setSaving('saving'); setError(null);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, SAVE_MS);
  };
  useEffect(() => {
    const save = () => { void flush(true); };
    window.addEventListener('pagehide', save);
    return () => { window.removeEventListener('pagehide', save); save(); };
  }, [flush]);

  /* ----------------------------------------------------- the summary */
  const id = call?.id ?? null;
  const current = useRef<string | null>(null);
  current.current = id;

  /** `missing`: the screen asking by itself, which never replaces a summary there already is */
  const write = useCallback(async (callId: string, notesNow: string, inLang: Lang, missing = false) => {
    setWriting(true); setError(null);
    try {
      await flush();
      const d = await api.draftCallSummary(callId, notesNow, inLang === 'bn' ? 'bn' : 'en', missing);
      if (current.current !== callId) return;
      setSummary(d.summary); setSource(d.source); setFrom(d.from); setSaving('saved');
    } catch (err) {
      if (current.current === callId) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (current.current === callId) setWriting(false);
    }
  }, [flush]);

  useEffect(() => {
    if (!id) return undefined;
    let mine = true;
    setRecord(null); setError(null); setSaving('idle'); setUndo(null); setCopied(false); setFrom(null); setWriting(false);
    (async () => {
      try {
        let r = await api.getCallNotes(id);
        if (!mine) return;
        setRecord(r); setNotes(r.notes); setSummary(r.summary); setSource(r.summarySource);
        // emptied by hand is an answer too: it stays empty
        if (r.summary.trim() || r.summarySource || r.call.status !== 'ended' || !r.call.answeredAt) return;
        if (!r.call.analysis?.auto) return;
        if (!justEnded && !hasMaterial(r)) return;
        setWriting(true);
        const spoke = justEnded && await speechSettled(id);
        if (justEnded && (spoke || r.transcript.length)) await new Promise((done) => { window.setTimeout(done, OTHERS_LAST_WORDS_MS); });
        if (!mine) return;
        r = await api.getCallNotes(id);
        if (!mine) return;
        setRecord(r);
        if (hasMaterial(r)) await write(id, latestNotes.current ?? r.notes, sumLangRef.current, true);
        else setWriting(false);
      } catch (err) {
        if (!mine) return;
        setWriting(false);
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => { mine = false; };
    // once per call: a language change must not write the summary again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, justEnded]);

  /** typed in the box while the summary was still waiting for the last words */
  const latestNotes = useRef<string | null>(null);
  latestNotes.current = record ? notes : null;
  const sumLangRef = useRef(sumLang);
  sumLangRef.current = sumLang;

  /* the other side may still be finishing their notes */
  useEffect(() => {
    if (!id) return undefined;
    const poll = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      api.getCallShared(id, 0)
        .then((s) => { if (current.current === id) setRecord((r) => (r ? { ...r, theirs: s.theirs, messages: s.messages, pictures: s.pictures } : r)); })
        .catch(() => { /* the next one tries again */ });
    }, 6000);
    return () => window.clearInterval(poll);
  }, [id]);

  const close = useCallback(() => { void flush(true); onClose(); }, [flush, onClose]);

  useEffect(() => {
    if (!call || rating) return undefined;
    // capture, and stop there: Escape closes this, not the record behind it
    const onKey = (e: KeyboardEvent) => {
      // a photo open over this closes first
      if (e.key !== 'Escape' || document.querySelector('[data-picture-dialog]')) return;
      e.stopPropagation(); close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [call, rating, close]);

  const isOpen = Boolean(call);
  const closeRef = useRef(close);
  closeRef.current = close;
  // the phone's back button closes it and leaves the page behind it where it is
  useEffect(() => (isOpen ? onBack(() => closeRef.current()) : undefined), [isOpen]);
  const pull = useDragControls();

  const again = (inLang: Lang = sumLang) => {
    if (!id || writing) return;
    if (summary.trim()) setUndo({ text: summary, source });
    void write(id, notes, inLang);
  };

  const addPicture = async (p: NewPicture) => {
    if (!id) return;
    const pic = await api.addCallPicture(id, p);
    setRecord((r) => (r ? { ...r, pictures: [...r.pictures.filter((x) => x.id !== pic.id), pic] } : r));
  };
  const removePicture = async (pictureId: string) => {
    if (!id) return;
    await api.removeCallPicture(id, pictureId);
    setRecord((r) => (r ? { ...r, pictures: r.pictures.filter((x) => x.id !== pictureId) } : r));
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(summary); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { /* no clipboard */ }
  };

  if (typeof document === 'undefined') return null;
  const when = call ? new Date(call.answeredAt || call.createdAt) : null;
  const statusWord = call ? t(`call.state.${call.status}`) : '';
  const material = record ? hasMaterial({ ...record, notes }) : false;
  const analysis = record?.call.analysis;
  const allowed = analysis?.state === 'ok';
  /** nothing can be written for them here, and nothing was: why not, in its place */
  const left = !allowed && source !== 'ai' && source !== 'draft';
  const perMonth = (analysis?.perMonth ?? 0).toLocaleString(locale);
  // 16 px on a phone, or tapping into it makes an iPhone zoom the page
  const box = 'w-full resize-y rounded-2xl border border-white/70 bg-white/70 p-3.5 text-[16px] leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-400/40 sm:text-[14px]';
  const KindIcon = call?.kind === 'audio' ? Phone : Video;

  return createPortal(
    <AnimatePresence>
      {call && (
        <motion.div
          key={call.id}
          className="fixed inset-0 z-[125] flex items-center justify-center p-3 sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.2 } }}
        >
          <div className="absolute inset-0 bg-ink/45 sm:bg-ink/40 sm:backdrop-blur-md" onClick={close} />
          <motion.section
            role="dialog" aria-modal="true" aria-label={t('call.wrap.title', { name: call.with.name })}
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            // pulled down by its head, as sheets on a phone are
            drag="y" dragListener={false} dragControls={pull} dragSnapToOrigin dragConstraints={{ top: 0 }} dragElastic={{ top: 0, bottom: 1 }}
            onDragEnd={(_, d) => { if (d.offset.y > 110 || d.velocity.y > 700) close(); }}
            // a share of what can be seen, not of the screen: with a browser's own
            // bars showing, a height in vh runs past both ends on a phone
            className="glass-strong relative flex max-h-[80%] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] shadow-float sm:max-h-[94%]"
          >
            {/* header */}
            <div onPointerDown={(e) => { if (e.pointerType === 'touch' && !(e.target as HTMLElement).closest('button')) pull.start(e); }}
              className="relative flex-none touch-none overflow-hidden bg-gradient-to-b from-[#0a8a63] to-[#077150] px-4 pb-3 pt-4 text-white sm:px-6 sm:pb-5 sm:pt-5">
              <span aria-hidden className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-white/45 sm:hidden" />
              <div className="relative flex items-start gap-3 sm:gap-3.5">
                <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl bg-white text-[14px] font-extrabold text-emerald-800 sm:h-12 sm:w-12 sm:text-base">
                  {initials(call.with.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[16px] font-extrabold leading-tight sm:text-lg">{t('call.wrap.heading')}</h2>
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
                <button type="button" onClick={close} aria-label={t('call.wrap.close')}
                  className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/15 hover:bg-white/25">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* body */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
              {!record ? (
                <div className="grid h-40 place-items-center">
                  {error ? <p className="text-[13px] font-semibold text-rose-700">{error}</p> : <Loader2 className="h-6 w-6 animate-spin text-ink-faint" />}
                </div>
              ) : (
                <div className="space-y-5 sm:space-y-6">
                  <section>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <h3 className="flex items-center gap-1.5 text-[14px] font-bold text-ink">
                        <Sparkles className="h-4 w-4 text-emerald-700" /> {t('call.wrap.summary')}
                      </h3>
                      {source && summary.trim() && !writing && (
                        <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-bold text-emerald-800">{t(`call.wrap.source.${source}`)}</span>
                      )}
                      {allowed && <span className="ml-auto flex items-center gap-1.5">
                        <span className="flex rounded-xl bg-ink/[0.06] p-0.5" role="group" aria-label={t('call.wrap.lang')}>
                          {(['bn', 'en'] as const).map((l) => (
                            <button key={l} type="button" aria-pressed={sumLang === l} disabled={writing}
                              onClick={() => {
                                if (l === sumLang) return;
                                localStorage.setItem(SUMMARY_LANG, l); setSumLang(l);
                                if (material) again(l);
                              }}
                              className={cn('rounded-[10px] px-2.5 py-1.5 text-[12px] font-bold disabled:opacity-60', sumLang === l ? 'bg-white text-ink shadow-soft' : 'text-ink-muted hover:text-ink')}>
                              {l === 'bn' ? 'বাংলা' : 'English'}
                            </button>
                          ))}
                        </span>
                        {undo !== null && !writing && (
                          <button type="button"
                            onClick={() => { setSummary(undo.text); setSource(undo.source); queue(call.id, { summary: undo.text, summarySource: undo.source }); setUndo(null); }}
                            className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[12px] font-bold text-ink-muted hover:bg-white/70 hover:text-ink">
                            <RotateCcw className="h-3.5 w-3.5" /> {t('call.wrap.undo')}
                          </button>
                        )}
                        <button type="button" onClick={() => again()} disabled={writing || !material}
                          className="flex items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-1.5 text-[12px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-45">
                          {writing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                          {summary.trim() ? t('call.wrap.again') : t('call.wrap.draft')}
                        </button>
                      </span>}
                    </div>
                    {allowed && !writing && !summary.trim() && (!material || !analysis.auto) && (
                      <p className="mb-2 text-[13px] leading-relaxed text-ink-soft">{material ? t('call.wrap.usesOne', { n: perMonth }) : t('call.wrap.nothing')}</p>
                    )}
                    {left && call.answeredAt && (call.role === 'mother' && analysis?.state === 'plan'
                      ? <PlanNote text={t('call.plan')} onOpen={close} />
                      : (
                        <p className="mb-2 text-[13px] leading-relaxed text-ink-soft">
                          {analysis?.state === 'limit' ? t(`call.wrap.limit.${call.role}`, { n: perMonth }) : t('call.wrap.notOnPlan')}
                        </p>
                      ))}
                    {/* a doctor may write one by hand; hers, if she has one, stays */}
                    {(allowed || call.role === 'doctor' || Boolean(record.summary.trim())) && <textarea
                      aria-label={t('call.wrap.summary')}
                      value={writing ? t('call.wrap.writing') : summary}
                      readOnly={writing} aria-busy={writing}
                      onChange={(e) => { setSummary(e.target.value); setSource('own'); queue(call.id, { summary: e.target.value, summarySource: e.target.value.trim() ? 'own' : null }); }}
                      maxLength={8000} rows={summary.trim() && !writing ? 11 : 4}
                      placeholder={call.role === 'doctor' ? t('call.wrap.summaryPlaceholderDoctor') : t('call.wrap.summaryPlaceholderMother')}
                      className={cn(box, summary.trim() && !writing && 'max-sm:h-44')}
                    />}
                    {from && !writing && (
                      <p className="mt-1.5 text-[12px] text-ink-muted">
                        {t('call.wrap.madeFrom', { speech: from.speech.toLocaleString(locale), notes: from.notes.toLocaleString(locale), messages: from.messages.toLocaleString(locale) })}
                        {from.speech === 0 && ` ${t('call.wrap.noSpeech')}`}
                      </p>
                    )}
                    {source && source !== 'own' && summary.trim() && !writing && (
                      <p className="mt-1 text-[12px] text-ink-muted">{t(source === 'ai' ? 'call.wrap.aiCheck' : aiSummary ? 'call.wrap.aiMissed' : 'call.wrap.ruleCheck')}</p>
                    )}
                  </section>

                  <section className={cn('grid gap-4', record.theirs && 'sm:grid-cols-2')}>
                    <div className="flex min-w-0 flex-col gap-2.5">
                    <label className="flex flex-1 flex-col">
                      <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-ink">
                        <NotebookPen className="h-3.5 w-3.5 text-brand-600" /> {t('call.wrap.notes')}
                      </span>
                      <textarea
                        value={notes} onChange={(e) => { setNotes(e.target.value); queue(call.id, { notes: e.target.value }); }}
                        maxLength={20000} rows={6}
                        placeholder={call.role === 'doctor' ? t('call.notes.placeholderDoctor') : t('call.notes.placeholderMother')}
                        className={cn(box, 'flex-1 max-sm:h-28 max-sm:flex-none')}
                      />
                    </label>
                      <PictureStrip pictures={record.pictures.filter((p) => p.sender === call.role)} onRemove={removePicture} />
                      {record.theirs && call.answeredAt && <PictureAdder onAdd={addPicture} />}
                    </div>
                    {record.theirs && (
                      <div className="flex min-w-0 flex-col">
                        <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-ink">
                          <NotebookPen className="h-3.5 w-3.5 text-emerald-700" /> {t(call.role === 'doctor' ? 'call.notes.theirs.mother' : 'call.notes.theirs.doctor')}
                        </span>
                        <div tabIndex={0} className={cn('max-h-80 min-h-[5.5rem] flex-1 max-sm:max-h-48 sm:min-h-[9.5rem] overflow-y-auto whitespace-pre-wrap break-words rounded-2xl border border-emerald-700/15 bg-emerald-500/[0.07] p-3.5 text-[14px] leading-relaxed',
                          record.theirs.notes ? 'text-ink' : 'text-ink-muted')}>
                          {record.theirs.notes || t(call.role === 'doctor' ? 'call.notes.theirs.emptyMother' : 'call.notes.theirs.emptyDoctor')}
                        </div>
                        <div className="mt-2.5 empty:hidden"><PictureStrip pictures={record.pictures.filter((p) => p.sender !== call.role)} /></div>
                      </div>
                    )}
                  </section>

                  {(record.messages.length > 0 || record.transcript.length > 0) && (
                    <section className="space-y-2">
                      {record.messages.length > 0 && (
                        <Lines icon={MessageSquareText} title={t('call.wrap.messages', { n: record.messages.length.toLocaleString(locale) })}
                          rows={record.messages.map((m) => ({ key: m.id, own: m.sender === call.role, text: m.body, at: m.sentAt }))}
                          other={call.with.name} />
                      )}
                      {record.transcript.length > 0 && (
                        <Lines icon={AudioLines} title={t('call.wrap.said', { n: record.transcript.length.toLocaleString(locale) })} note={t('call.wrap.saidNote')}
                          rows={record.transcript.map((l, i) => ({ key: `${l.saidAt}-${i}`, own: l.speaker === call.role, text: l.body, at: l.saidAt }))}
                          other={call.with.name} />
                      )}
                    </section>
                  )}

                  {error && <p role="alert" className="rounded-2xl bg-rose-500/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose-700">{error}</p>}

                  {call.answeredAt && (
                    <button type="button" onClick={() => setRating({ id: call.with.id, name: call.with.name })}
                      className="flex items-center gap-1.5 rounded-xl bg-white/70 px-3.5 py-2 text-[13px] font-bold text-ink-soft ring-1 ring-ink/10 transition hover:bg-white hover:text-ink">
                      <Star className="h-4 w-4 text-amber-500" /> {t('call.wrap.rate')}
                    </button>
                  )}

                  <p className="flex items-start gap-1.5 text-[12px] leading-relaxed text-ink-muted">
                    <Lock className="mt-0.5 h-3.5 w-3.5 flex-none" /> {t(record.theirs ? 'call.wrap.shared' : 'call.wrap.private', { name: call.with.name })}
                  </p>
                </div>
              )}
            </div>

            {/* footer */}
            <div className="flex flex-none items-center gap-2 border-t border-white/60 bg-white/40 px-4 py-2.5 sm:px-6 sm:py-3.5">
              {summary.trim() && (
                <button type="button" onClick={() => { void copy(); }}
                  className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12.5px] font-bold text-ink-soft hover:bg-white/70 hover:text-ink">
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <ClipboardCopy className="h-4 w-4" />}
                  {copied ? t('call.wrap.copied') : t('call.wrap.copy')}
                </button>
              )}
              <span className={cn('ml-auto text-[12px] font-semibold', saving === 'error' ? 'text-rose-700' : 'text-ink-muted')} aria-live="polite">
                {saving === 'saved' ? t('call.notes.saved') : saving === 'saving' ? t('call.notes.saving') : saving === 'error' ? t('call.notes.error') : ''}
              </span>
              <button type="button" onClick={close}
                className="rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 px-5 py-2 text-[13px] font-bold text-white shadow-soft transition hover:brightness-110">
                {t('call.wrap.done')}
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

/** What was typed or said, folded away until someone wants to check the summary against it. */
function Lines({ icon: Icon, title, note, rows, other }: {
  icon: typeof AudioLines; title: string; note?: string; other: string;
  rows: { key: string; own: boolean; text: string; at: string }[];
}) {
  const { t, locale } = useT();
  return (
    <details className="group rounded-2xl bg-white/55 ring-1 ring-ink/[0.07]">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-3 text-[13px] font-bold text-ink [&::-webkit-details-marker]:hidden">
        <Icon className="h-4 w-4 text-brand-600" /> {title}
        <ChevronDown className="ml-auto h-4 w-4 text-ink-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="max-h-72 overflow-y-auto px-3.5 pb-3.5">
        {note && <p className="mb-2 text-[12px] leading-relaxed text-ink-muted">{note}</p>}
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.key} className="grid grid-cols-[auto_1fr] gap-x-3 text-[13.5px] leading-relaxed">
              <time dateTime={r.at} className="pt-px text-[11.5px] tabular-nums text-ink-muted">
                {new Date(r.at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}
              </time>
              <span className="min-w-0 break-words text-ink"><b className={r.own ? 'text-brand-700' : 'text-emerald-800'}>{r.own ? t('call.you') : other}:</b> {r.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
