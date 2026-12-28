import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { api } from '@/lib/api';
import { useT, type TKey } from '@/i18n';
import { KIND_COLOR } from '@/data/reminders';
import { type TakenItem, type TakenPaper } from '@/data/prescription';
import { KIND_ICON, useWhen } from '@/components/mother/PrescriptionCheck';

/** What was taken from her prescriptions: after adding them, from the bell, and beside each paper. */
function TakenList({ paper }: { paper: TakenPaper }) {
  const { t } = useT();
  const when = useWhen();
  const { taken } = paper;
  const rows = (list: TakenItem[]) => (
    <ul className="mt-1.5 space-y-1.5">
      {list.map((i, n) => {
        const Icon = KIND_ICON[i.kind];
        return (
          <li key={n} className="flex items-start gap-2.5 rounded-2xl bg-white/80 p-2.5 ring-1 ring-ink/[0.06]">
            <span className="grid h-8 w-8 flex-none place-items-center rounded-xl" style={{ background: `${KIND_COLOR[i.kind]}1f`, color: KIND_COLOR[i.kind] }}><Icon className="h-4 w-4" /></span>
            <span className="min-w-0">
              <span className="block break-words text-[13.5px] font-bold text-ink">{i.name}</span>
              {(i.remind || i.note) && <span className="block text-[12px] leading-relaxed text-ink-soft">{[i.remind && when(i), i.note].filter(Boolean).join(' · ')}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
  const set = taken.items.filter((i) => i.remind);
  const kept = taken.items.filter((i) => !i.remind);
  const words: [TKey, string[]][] = [
    ['rx.conditions', taken.conditions], ['rx.complaints', taken.complaints],
    ['rx.readings', taken.readings.map((r) => `${t(`rx.r.${r.name}` as TKey)} ${r.value}`)],
  ];
  return (
    <div className="space-y-3">
      {set.length > 0 && <div><h4 className="text-[12.5px] font-bold text-ink-soft">{t('rx.done.reminders')}</h4>{rows(set)}</div>}
      {kept.length > 0 && <div><h4 className="text-[12.5px] font-bold text-ink-soft">{t('rx.done.kept')}</h4>{rows(kept)}</div>}
      {words.filter(([, list]) => list.length).map(([title, list]) => (
        <p key={title} className="text-[13px] leading-relaxed text-ink-soft"><span className="font-bold">{t(title)}:</span> {list.join(', ')}</p>
      ))}
      {!!taken.addedConditions?.length && <p className="text-[12px] leading-relaxed text-ink-muted">{t('rx.done.profile', { names: taken.addedConditions.join(', ') })}</p>}
    </div>
  );
}

export function PrescriptionTaken({ papers, onClose, onReminders }: { papers: TakenPaper[] | null; onClose: () => void; onReminders: () => void }) {
  const { t, locale } = useT();
  const open = Boolean(papers?.length);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {papers && open && (
        <motion.div className="fixed inset-0 z-[125] flex items-end justify-center p-3 sm:items-center sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} transition={{ duration: 0.2 }}>
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-md" onClick={onClose} />
          <motion.section role="dialog" aria-modal="true" aria-labelledby="rx-taken"
            initial={{ y: 24 }} animate={{ y: 0 }} exit={{ y: 12 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-4xl bg-surface-raised shadow-float">
            <header className="flex items-start gap-3 px-5 pb-3 pt-5">
              <div className="min-w-0 flex-1">
                <h2 id="rx-taken" className="text-[19px] font-extrabold leading-tight tracking-tight text-ink">{t('rx.done.title')}</h2>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{t('rx.done.sub')}</p>
              </div>
              <button type="button" autoFocus onClick={onClose} aria-label={t('common.close')} className="grid h-10 w-10 flex-none place-items-center rounded-2xl bg-ink/[0.06] text-ink-soft hover:text-ink"><X className="h-4 w-4" /></button>
            </header>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pb-4">
              {papers.map((p) => (
                <article key={p.documentId}>
                  {papers.length > 1 && <h3 className="mb-1.5 text-[14px] font-extrabold text-ink">{p.title}, {new Date(`${p.takenOn}T00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' })}</h3>}
                  <TakenList paper={p} />
                </article>
              ))}
            </div>
            <footer className="flex flex-wrap gap-2 border-t border-ink/[0.07] px-5 py-3.5">
              {papers.some((p) => p.reminders > 0) && (
                <button type="button" onClick={onReminders} className="h-11 flex-1 rounded-2xl bg-brand-600 px-4 text-[13.5px] font-bold text-white transition hover:bg-brand-700">{t('rx.done.see')}</button>
              )}
              <button type="button" onClick={onClose} className="h-11 flex-1 rounded-2xl bg-ink/[0.06] px-4 text-[13.5px] font-bold text-ink-soft transition hover:bg-ink/10">{t('rx.done.ok')}</button>
            </footer>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Beside one paper: the same list, or nothing. */
export function TakenFrom({ documentId }: { documentId: string }) {
  const { t } = useT();
  const [paper, setPaper] = useState<TakenPaper | null>(null);
  useEffect(() => {
    let gone = false;
    setPaper(null);
    api.getTakenFrom(documentId).then((p) => { if (!gone) setPaper(p); }).catch(() => { /* the picture is what matters here */ });
    return () => { gone = true; };
  }, [documentId]);
  if (!paper) return null;
  return (
    <section className="mx-auto mt-4 max-w-xl rounded-3xl bg-white/70 p-4">
      <h3 className="mb-2 text-[14px] font-extrabold text-ink">{t('rx.done.from')}</h3>
      <TakenList paper={paper} />
    </section>
  );
}
