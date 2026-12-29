import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Lock, Star, X } from 'lucide-react';
import { api, type RatingConcern, type RatingForm } from '@/lib/api';
import { onBack } from '@/lib/backStack';
import { cn } from '@/lib/cn';
import { savedName, useT } from '@/i18n';

const STARS = [1, 2, 3, 4, 5] as const;

interface Props {
  /** who is being rated: a doctor (their doctor id) or a patient; null when closed */
  person: { id: string; name: string } | null;
  onClose: () => void;
}

/**
 * A hidden rating, from a mother about her doctor or the other way round.
 * It goes to the admin and nowhere else, and says so before anything is typed.
 */
export function RateDialog({ person, onClose }: Props) {
  const { t, locale } = useT();
  const [form, setForm] = useState<RatingForm | null>(null);
  const [stars, setStars] = useState(0);
  const [concerns, setConcerns] = useState<RatingConcern[]>([]);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const id = person?.id;

  useEffect(() => {
    if (!id) return undefined;
    let current = true;
    setForm(null); setStars(0); setConcerns([]); setComment(''); setState('idle'); setError(null);
    api.getRatingForm(id)
      .then((f) => { if (current) setForm(f); })
      .catch((err) => { if (current) setError(err instanceof Error ? savedName(t, err.message) : String(err)); });
    return () => { current = false; };
  }, [id]);

  useEffect(() => {
    if (!id) return undefined;
    // capture, and stop there: Escape closes this, not the record behind it
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [id, onClose]);

  useEffect(() => (id ? onBack(onClose) : undefined), [id, onClose]);

  const send = async () => {
    if (!id || !stars) return;
    setState('sending'); setError(null);
    try {
      await api.ratePerson(id, { stars, concerns, comment });
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? savedName(t, err.message) : String(err));
      setState('idle');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {person && (
        <motion.div
          className="fixed inset-0 z-[170] flex items-end justify-center sm:items-center sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }}
        >
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog" aria-modal="true" aria-label={t('rate.title', { name: person.name })}
            initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
            className="relative max-h-[90%] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface-raised p-6 shadow-float sm:rounded-3xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-extrabold tracking-tight text-ink">{t('rate.title', { name: person.name })}</h2>
              <button type="button" onClick={onClose} aria-label={t('common.close')}
                className="-mr-1.5 -mt-1 grid h-9 w-9 flex-none place-items-center rounded-xl text-ink-muted transition hover:bg-ink/5 hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 flex items-start gap-1.5 text-[13px] leading-relaxed text-ink-muted">
              <Lock className="mt-0.5 h-3.5 w-3.5 flex-none" /> {t('rate.private', { name: person.name })}
            </p>

            {state === 'done' ? (
              <div role="status" className="py-9 text-center">
                <Check className="mx-auto h-9 w-9 text-emerald-600" strokeWidth={3} />
                <p className="mt-3 text-[15px] font-bold text-ink">{t('rate.done')}</p>
              </div>
            ) : !form ? (
              !error && <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-ink-faint" aria-hidden />
            ) : !form.mayRate ? (
              <p className="py-8 text-center text-sm text-ink-soft">{t('rate.notYet', { name: person.name })}</p>
            ) : (
              <>
                <fieldset className="mt-5">
                  <legend className="text-[13.5px] font-bold text-ink">{t('rate.stars')}</legend>
                  <div className="mt-1.5 flex items-center gap-1">
                    {STARS.map((s) => (
                      <label key={s} className="cursor-pointer rounded-lg p-1 focus-within:ring-2 focus-within:ring-brand-500/50">
                        <input type="radio" name="stars" value={s} checked={stars === s} onChange={() => setStars(s)}
                          aria-label={t(`rate.star.${s}`)} className="sr-only" />
                        <Star className={cn('h-8 w-8 transition-colors', s <= stars ? 'fill-amber-400 text-amber-500' : 'text-ink/25 hover:text-amber-400')} />
                      </label>
                    ))}
                    <span className="ml-2 text-[13.5px] font-semibold text-ink-soft">
                      {stars ? t(`rate.star.${stars as (typeof STARS)[number]}`) : ''}
                    </span>
                  </div>
                  {form.last && (
                    <p className="mt-1 text-[12.5px] text-ink-muted">{t('rate.last', { n: form.last.stars.toLocaleString(locale) })}</p>
                  )}
                </fieldset>

                <fieldset className="mt-5">
                  <legend className="text-[13.5px] font-bold text-ink">
                    {t('rate.concerns')} <span className="font-medium text-ink-muted">({t('common.optional')})</span>
                  </legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {form.concerns.map((c) => {
                      const on = concerns.includes(c);
                      return (
                        <button key={c} type="button" aria-pressed={on}
                          onClick={() => setConcerns((list) => (on ? list.filter((x) => x !== c) : [...list, c]))}
                          className={cn('rounded-xl px-3 py-2 text-[13px] font-semibold ring-1 transition',
                            on ? 'bg-rose-600 text-white ring-rose-600' : 'bg-white text-ink-soft ring-ink/15 hover:text-ink hover:ring-ink/30')}>
                          {t(`rate.concern.${c}`)}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <label className="mt-5 block">
                  <span className="text-[13.5px] font-bold text-ink">
                    {t('rate.comment')} <span className="font-medium text-ink-muted">({t('common.optional')})</span>
                  </span>
                  <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={1000}
                    placeholder={t('rate.commentHint')}
                    className="mt-1.5 w-full resize-y rounded-xl border border-ink/15 bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-500/40" />
                </label>

                <button type="button" onClick={() => void send()} disabled={!stars || state === 'sending'}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-3 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-45">
                  {state === 'sending' && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t('rate.send')}
                </button>
              </>
            )}

            {error && <p role="alert" className="mt-3 text-[13px] font-semibold text-rose-700">{error}</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
