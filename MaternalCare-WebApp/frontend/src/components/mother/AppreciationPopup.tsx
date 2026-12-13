import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, MapPin, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import type { Note } from '@/lib/appreciation';
import type { NoteKind, NoteTone } from '@/data/appreciation';

/** The card's wash and its accent, per tone. */
const TONES: Record<NoteTone, { wash: string; glow: string; accent: string; chip: string }> = {
  celebrate: { wash: 'from-rose-100 via-fuchsia-50 to-violet-100', glow: '#f472b6', accent: 'text-rose-600', chip: 'bg-rose-500/12 text-rose-700' },
  gentle: { wash: 'from-emerald-50 via-white to-teal-100', glow: '#34d399', accent: 'text-emerald-700', chip: 'bg-emerald-500/12 text-emerald-700' },
  urgent: { wash: 'from-rose-100 via-white to-orange-50', glow: '#fb7185', accent: 'text-rose-700', chip: 'bg-rose-500/15 text-rose-700' },
  sunny: { wash: 'from-amber-100 via-orange-50 to-yellow-50', glow: '#fbbf24', accent: 'text-amber-700', chip: 'bg-amber-500/15 text-amber-800' },
  rain: { wash: 'from-sky-100 via-indigo-50 to-blue-100', glow: '#60a5fa', accent: 'text-indigo-700', chip: 'bg-indigo-500/12 text-indigo-700' },
  cool: { wash: 'from-cyan-50 via-white to-sky-100', glow: '#67e8f9', accent: 'text-sky-700', chip: 'bg-sky-500/12 text-sky-700' },
  calm: { wash: 'from-violet-100 via-indigo-50 to-white', glow: '#a78bfa', accent: 'text-violet-700', chip: 'bg-violet-500/12 text-violet-700' },
};

const KIND_EMOJI: Record<NoteKind, string> = { milestone: '🎉', care: '🤍', weather: '🌦️', everyday: '💌' };

/** Emoji that drift up and around the big one; still for reduced motion. */
function Sparkles({ items, still }: { items: string[]; still: boolean }) {
  const spots = [
    { x: '-58%', y: '-18%', d: 0 }, { x: '62%', y: '-30%', d: 0.4 }, { x: '-70%', y: '42%', d: 0.8 },
    { x: '72%', y: '34%', d: 1.2 }, { x: '-8%', y: '-78%', d: 1.6 }, { x: '18%', y: '78%', d: 2 },
  ];
  return (
    <>
      {spots.map((s, i) => (
        <motion.span
          key={i}
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 select-none text-xl"
          style={{ x: s.x, y: s.y, translateX: '-50%', translateY: '-50%' }}
          initial={{ opacity: 0, scale: 0.4 }}
          animate={still ? { opacity: 0.85, scale: 1 } : {
            opacity: [0, 1, 1, 0], scale: [0.4, 1, 1, 0.8], y: ['0%', '-25%', '-45%', '-70%'],
          }}
          transition={still ? { duration: 0.3 } : { duration: 3.2, delay: s.d, repeat: Infinity, repeatDelay: 0.6, ease: 'easeOut' }}
        >
          {items[i % items.length]}
        </motion.span>
      ))}
    </>
  );
}

export interface AppreciationPopupProps {
  open: boolean;
  notes: Note[];
  onClose: () => void;
  /** whether weather is in the notes, and how to add it */
  weatherState: 'idle' | 'asking' | 'ready' | 'denied' | 'unavailable';
  onShareWeather: () => void;
}

/**
 * "A note for you": today's appreciation notes, one card at a time. The
 * chips along the top act as tabs, one per note (milestone, care, weather,
 * just for you); the first is the one that matters most today.
 */
export function AppreciationPopup({ open, notes, onClose, weatherState, onShareWeather }: AppreciationPopupProps) {
  const { t } = useT();
  const still = !!useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => { if (open) setI(0); }, [open]);
  const note = notes[Math.min(i, notes.length - 1)];

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((v) => Math.min(notes.length - 1, v + 1));
      if (e.key === 'ArrowLeft') setI((v) => Math.max(0, v - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, notes.length, onClose]);

  if (typeof document === 'undefined') return null;
  const tone = note ? TONES[note.tone] : TONES.celebrate;
  const last = i >= notes.length - 1;

  return createPortal(
    <AnimatePresence>
      {open && note && (
        <motion.div
          className="fixed inset-0 z-[118] flex items-center justify-center p-4"
          initial={{ opacity: 1 }} animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.22 } }}
        >
          <motion.div
            className="absolute inset-0 bg-ink/35"
            onClick={onClose}
            initial={{ opacity: 0, backdropFilter: 'blur(0px)', WebkitBackdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)' }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />

          <motion.section
            role="dialog" aria-modal="true" aria-label={t('note.title')}
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 250, damping: 24 }}
            className="glass-strong ring-gradient relative w-full max-w-md overflow-hidden rounded-4xl shadow-float"
          >
            {/* the tabs: one chip per note */}
            <div className="relative z-10 flex items-center gap-1.5 overflow-x-auto px-4 pt-4 [scrollbar-width:none]">
              {notes.map((nt, k) => (
                <button
                  key={nt.id} type="button" onClick={() => setI(k)}
                  aria-pressed={k === i}
                  className={cn('flex-none rounded-full px-2.5 py-1 text-[11px] font-bold transition',
                    k === i ? cn(TONES[nt.tone].chip, 'ring-1 ring-current/20') : 'bg-white/55 text-ink-muted hover:bg-white')}
                >
                  {KIND_EMOJI[nt.kind]} {t(`note.kind.${nt.kind}`)}
                </button>
              ))}
              <button
                type="button" onClick={onClose} aria-label={t('note.close')}
                className="ml-auto grid h-8 w-8 flex-none place-items-center rounded-full bg-white/60 text-ink-soft transition hover:bg-white hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={note.id}
                initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }}
                transition={{ duration: still ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="px-6 pb-6 pt-3"
              >
                {/* the big emoji, on a soft wash, with its sparkles */}
                <div className={cn('relative mx-auto mt-1 grid h-44 place-items-center overflow-hidden rounded-3xl bg-gradient-to-br', tone.wash)}>
                  <div aria-hidden className="absolute h-32 w-32 rounded-full opacity-40 blur-2xl" style={{ background: tone.glow }} />
                  <div className="relative h-24 w-24">
                    <Sparkles items={note.sparkles} still={still} />
                    <motion.div
                      aria-hidden
                      className="grid h-24 w-24 place-items-center rounded-full bg-white/80 text-[52px] shadow-soft ring-1 ring-white"
                      animate={still ? undefined : { y: [0, -6, 0], rotate: [0, -4, 4, 0] }}
                      transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                    >
                      {note.emoji}
                    </motion.div>
                  </div>
                </div>

                <h2 className={cn('mt-5 text-center text-[22px] font-extrabold leading-tight tracking-tight', tone.accent)}>
                  {note.title}
                </h2>
                <p className="mx-auto mt-2.5 max-w-sm text-center text-[14.5px] leading-relaxed text-ink-soft">{note.text}</p>

                {/* a quiet offer to add the weather, only before she has */}
                {weatherState !== 'ready' && weatherState !== 'denied' && last && (
                  <button
                    type="button" onClick={onShareWeather} disabled={weatherState === 'asking'}
                    className="mx-auto mt-4 flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1.5 text-[11.5px] font-semibold text-ink-soft ring-1 ring-ink/10 transition hover:bg-white disabled:opacity-60"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    {weatherState === 'asking' ? t('note.weatherAsking') : t('note.weatherShare')}
                  </button>
                )}

                {/* paging */}
                <div className="mt-6 flex items-center gap-3">
                  <button
                    type="button" onClick={() => setI((v) => Math.max(0, v - 1))} disabled={i === 0}
                    aria-label={t('note.back')}
                    className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-white/60 text-ink-soft ring-1 ring-ink/10 transition hover:bg-white disabled:opacity-30"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <div className="flex flex-1 justify-center gap-1.5" aria-hidden>
                    {notes.map((nt, k) => (
                      <span key={nt.id} className={cn('h-1.5 rounded-full transition-all', k === i ? 'w-5 bg-ink/60' : 'w-1.5 bg-ink/20')} />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => (last ? onClose() : setI((v) => v + 1))}
                    className="flex h-11 flex-none items-center gap-1.5 rounded-2xl bg-gradient-to-r from-brand-500 to-rose-400 px-5 text-[13.5px] font-bold text-white shadow-soft transition hover:brightness-110"
                  >
                    {last ? t('note.thanks') : <>{t('note.next')} <ChevronRight className="h-4 w-4" /></>}
                  </button>
                </div>
              </motion.div>
            </AnimatePresence>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
