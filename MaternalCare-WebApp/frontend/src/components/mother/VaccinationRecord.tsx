import { motion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle, Baby, Check, FileText, ImageOff, Loader2, Paperclip, Syringe, Trash2,
  Undo2, User,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { LIST_PAGE, LoadMore } from '@/components/ui/LoadMore';
import { Reveal } from '@/components/ui/Reveal';
import { cn } from '@/lib/cn';
import { IMAGE_ACCEPT, prepareDocument } from '@/lib/imagePrep';
import { api } from '@/lib/api';
import { FileImage } from '@/components/ui/FileImage';
import { DocumentViewer } from '@/components/mother/DocumentViewer';
import { prettyDate, prettySize, type CareDocument } from '@/data/care';
import type { Vaccination, VaccinationStats } from '@/data/records';
import { useT } from '@/i18n';
import { savedName, type TKey } from '@/i18n/translate';

/**
 * The digital vaccination record.
 *
 * Two halves, and only one of them existed in this app. Marking a dose
 * complete was reachable through the API but had no screen here; filing the
 * card that proves it went into the general document store with nothing tying
 * it to the dose, so a clinician reading the record could see a claim and not
 * its evidence. Both live here now, on the same row.
 */

const SUBJECT: Record<'mother' | 'child', { label: TKey; icon: typeof User }> = {
  mother: { label: 'vaxRecord.forYou', icon: User },
  child: { label: 'vaxRecord.forBaby', icon: Baby },
};

const STATUS: Record<'done' | 'due' | 'upcoming', { label: TKey; chip: string }> = {
  done: { label: 'vaxRecord.done', chip: 'bg-emerald-500/15 text-emerald-700' },
  due: { label: 'vaxRecord.due', chip: 'bg-rose-500/12 text-rose-700' },
  upcoming: { label: 'vaxRecord.upcoming', chip: 'bg-brand-500/10 text-brand-700' },
};

/**
 * Takes the server's rows in the order already on screen. The server puts
 * given doses last, so without this a dose marked done would drop out of the
 * few being shown — and take its Undo button with it. The server's order
 * comes back the next time the section is opened fresh.
 */
const inPlace = (prev: Vaccination[], next: Vaccination[]) => {
  const rank = new Map(prev.map((v, i) => [v.id, i]));
  if (!next.every((v) => rank.has(v.id))) return next;
  return [...next].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
};

function Dose({
  v, enterDelay, onDone, onUndo, onCard, onOpenCard, onRemoveCard, busy,
}: {
  v: Vaccination;
  /** seconds; set only on rows "Load more" added — the first ones arrive with the card */
  enterDelay?: number;
  onDone: (id: string) => void;
  onUndo: (id: string) => void;
  onCard: (id: string, file: File) => void;
  onOpenCard: (doc: CareDocument) => void;
  onRemoveCard: (doseId: string, doc: CareDocument) => void;
  busy: string | null;
}) {
  const { t, locale } = useT();
  const meta = SUBJECT[v.subject] ?? SUBJECT.mother;
  const status = STATUS[v.status];
  const working = busy === v.id;

  return (
    <motion.div
      initial={enterDelay == null ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: enterDelay, ease: [0.22, 1, 0.36, 1] }}
      className="rounded-2xl border border-white/60 bg-white/60 p-3"
    >
      {/* on a phone the buttons take their own line: beside the name they covered it */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2.5 sm:flex-nowrap">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl bg-amber-500/15 text-amber-600">
          <Syringe className="h-[18px] w-[18px]" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13.5px] font-extrabold text-ink">{savedName(t, v.name)}</span>
            {v.dose && <span className="text-[11px] font-semibold text-ink-muted">{savedName(t, v.dose)}</span>}
            <span className={cn('rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide', status.chip)}>
              {t(status.label)}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-ink-faint">
            <meta.icon className="h-3 w-3" />
            {t(meta.label)}
            <span aria-hidden>·</span>
            {v.status === 'done' && v.completedOn
              ? t('vaxRecord.given', { completedOn: prettyDate(v.completedOn, locale) })
              : t('vaxRecord.due2', { dueDate: prettyDate(v.dueDate, locale) })}
          </div>
        </div>

        <div className="flex w-full flex-none items-center gap-1.5 [&>*]:flex-1 [&>*]:justify-center max-sm:[&>*]:py-2 sm:w-auto sm:[&>*]:flex-none">
          {v.status !== 'done' ? (
            <button
              onClick={() => onDone(v.id)}
              disabled={working}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={3} />{' '}{t('vaxRecord.markDone')}
            </button>
          ) : (
            /*
             * One tap marked this given, and nothing could take it back. On a
             * vaccination record a dose wrongly shown as given is a dose that
             * may then never be given, so the way back sits on the same row as
             * the way in.
             */
            <button
              onClick={() => onUndo(v.id)}
              disabled={working}
              aria-label={t('vaxRecord.undoWasNotGiven', { name: savedName(t, v.name) })}
              title={t('vaxRecord.markedByMistakePut')}
              className="inline-flex items-center gap-1 rounded-xl border border-white/70 bg-white/70 px-2.5 py-1.5 text-[11px] font-bold text-ink-soft transition hover:bg-white hover:text-rose-600 disabled:opacity-60"
            >
              {working
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <Undo2 className="h-3.5 w-3.5" strokeWidth={2.5} />}
              {t('vaxRecord.undo')}
            </button>
          )}

          {/* the card is the proof; it belongs on the same row as the claim */}
          <label
            className={cn(
              'inline-flex cursor-pointer items-center gap-1 rounded-xl border border-white/70 bg-white/70 px-2.5 py-1.5 text-[11px] font-bold text-ink-soft transition hover:bg-white hover:text-ink',
              working && 'pointer-events-none opacity-60',
            )}
          >
            {working
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <Paperclip className="h-3.5 w-3.5" />}
            {t('vaxRecord.card')}
            <input
              type="file"
              accept={`${IMAGE_ACCEPT},application/pdf`}
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';           // so the same file can be re-picked
                if (file) onCard(v.id, file);
              }}
            />
          </label>
        </div>
      </div>

      {/* what has been filed against this dose */}
      {v.cards.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-white/60 pt-2.5">
          {v.cards.map((c) => (
            <span
              key={c.id}
              className="group flex items-center gap-1 rounded-xl border border-white/60 bg-white/70 p-1 pr-1 transition hover:bg-white"
            >
            <button
              onClick={() => c.available !== false && onOpenCard(c)}
              disabled={c.available === false}
              className={cn('flex items-center gap-2 pr-1.5 text-left',
                c.available === false && 'cursor-default')}
            >
              <span className={cn(
                'grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-lg',
                c.available === false ? 'bg-amber-500/15 text-amber-600' : 'bg-ink/5',
              )}>
                {/*
                  A row whose file has gone used to render a broken image: the
                  browser asks for the bytes, gets a 404, and draws its torn
                  page. That reads as the page being broken. It is the card
                  that is missing, and only saying so tells her to photograph
                  it again.
                */}
                {c.available === false
                  ? <ImageOff className="h-3.5 w-3.5" />
                  : c.mime.startsWith('image/')
                    ? <FileImage path={c.url} alt="" className="h-full w-full object-cover" />
                    : <FileText className="h-3.5 w-3.5 text-ink-faint" />}
              </span>
              <span className="min-w-0">
                <span className="block max-w-[10rem] truncate text-[11px] font-bold text-ink">
                  {c.title}
                </span>
                <span className={cn('block text-[9.5px] font-semibold',
                  c.available === false ? 'text-amber-600' : 'text-ink-faint')}>
                  {c.available === false
                    ? t('vaxRecord.fileMissingPhotographThe')
                    : t('vaxRecord.filed', { size: prettySize(c.size), takenOn: prettyDate(c.takenOn, locale) })}
                </span>
              </span>
            </button>
            {/* the wrong photograph can be filed as easily as the wrong dose ticked */}
            <button
              onClick={() => onRemoveCard(v.id, c)}
              disabled={working}
              aria-label={t('vaxRecord.removeTheCard', { title: c.title })}
              title={t('vaxRecord.removeThisCard')}
              className="grid h-7 w-7 flex-none place-items-center rounded-lg text-ink-faint transition-colors hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            </span>
          ))}
        </div>
      )}
    </motion.div>
  );
}

export function VaccinationRecord({
  rows, stats: initialStats, loading, onDataChange, withChild,
}: {
  rows: Vaccination[];
  stats: VaccinationStats | null;
  loading: boolean;
  onDataChange: (data: { rows: Vaccination[]; stats: VaccinationStats }) => void;
  /** only for a new mother or a parent; otherwise every dose here is hers */
  withChild: boolean;
}) {
  const { t } = useT();
  const [list, setList] = useState(rows);
  const [stats, setStats] = useState<VaccinationStats | null>(initialStats);
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>(loading ? 'loading' : initialStats ? 'ready' : 'offline');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<CareDocument | null>(null);
  const [who, setWho] = useState<'all' | 'mother' | 'child'>('all');
  const [limit, setLimit] = useState(LIST_PAGE);

  useEffect(() => {
    setList((prev) => inPlace(prev, rows));
    setStats(initialStats);
    setState(loading ? 'loading' : initialStats ? 'ready' : 'offline');
  }, [rows, initialStats, loading]);

  const applyData = useCallback((data: { rows: Vaccination[]; stats: VaccinationStats }) => {
    setList((prev) => inPlace(prev, data.rows));
    setStats(data.stats);
    setState('ready');
    onDataChange(data);
  }, [onDataChange]);

  const load = useCallback(async () => {
    try {
      const r = await api.getVaccinations();
      applyData(r);
    } catch {
      setState('offline');
    }
  }, [applyData]);

  const markDone = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      const r = await api.markVaccinationDone(id);
      applyData(r);
    } catch (e) {
      setError(e instanceof Error ? savedName(t, e.message) : t('vaxRecord.couldNotUpdateThat'));
    } finally {
      setBusy(null);
    }
  };

  /*
   * Undo a completion. The server decides what the status becomes, because
   * it depends on the due date, so the answer is taken from the response
   * rather than guessed here.
   */
  const undoDone = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      const r = await api.undoVaccinationDone(id);
      applyData(r);
    } catch (e) {
      setError(e instanceof Error ? savedName(t, e.message) : t('vaxRecord.couldNotUndoThat'));
    } finally {
      setBusy(null);
    }
  };

  /*
   * Removing a card deletes the document itself — it is filed in her documents
   * as well as shown here, and leaving it in one place while removing it from
   * the other would be the confusing half-answer.
   */
  const removeCard = async (doseId: string, doc: CareDocument) => {
    setBusy(doseId);
    setError(null);
    try {
      await api.deleteDocument(doc.id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? savedName(t, e.message) : t('vaxRecord.couldNotRemoveThat'));
    } finally {
      setBusy(null);
    }
  };

  const attach = async (id: string, file: File) => {
    setError(null);
    setBusy(id);
    try {
      // filed at once, with no preview to check a crop in, so the photo stays whole
      const { dataUrl, name } = await prepareDocument(file, { crop: false });
      const r = await api.uploadVaccinationCard(id, { dataUrl, originalName: name });
      applyData(r);
    } catch (e) {
      setError(e instanceof Error ? savedName(t, e.message) : t('vaxRecord.couldNotFileThat'));
    } finally {
      setBusy(null);
    }
  };

  const shown = who === 'all' || !withChild ? list : list.filter((v) => v.subject === who);
  const cardCount = list.reduce((n, v) => n + v.cards.length, 0);

  return (
    <div className="mt-9">
      <Reveal className="mb-4">
        <h2 className="text-lg font-extrabold tracking-tight text-ink">{t('vaxRecord.vaccinationRecord')}</h2>
        <p className="text-sm text-ink-muted">
          {t('vaxRecord.markEachDoseAs')}
        </p>
      </Reveal>

      <Reveal>
        <GlassCard className="p-5 sm:p-6">
          {/* coverage */}
          {stats && (
            <div className="flex flex-wrap items-center gap-4">
              <div className="min-w-[8rem] flex-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-extrabold text-ink">{stats.pct}%</span>
                  <span className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">
                    {t('vaxRecord.complete')}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/[0.07]">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-aqua-400"
                    initial={{ width: 0 }}
                    animate={{ width: `${stats.pct}%` }}
                    transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              </div>
              <div className="flex gap-4 text-center">
                {[
                  { n: stats.done, l: t('vaxRecord.nDone') },
                  { n: stats.due, l: t('vaxRecord.nDue') },
                  { n: cardCount, l: cardCount === 1 ? t('vaxRecord.cardFiled') : t('vaxRecord.cardsFiled') },
                ].map((s) => (
                  <div key={s.l}>
                    <div className="text-lg font-extrabold text-ink">{s.n}</div>
                    <div className="text-[10px] font-bold uppercase tracking-wide text-ink-faint">{s.l}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* whose doses */}
          {withChild && <div className="mt-4 flex gap-1.5">
            {([
              { k: 'all', label: t('vaxRecord.all') },
              { k: 'mother', label: t('vaxRecord.forYou') },
              { k: 'child', label: t('vaxRecord.forBaby') },
            ] as const).map((t) => (
              <button
                key={t.k}
                onClick={() => { setWho(t.k); setLimit(LIST_PAGE); }}
                className={cn('flex-1 rounded-xl px-2 py-2 text-[11.5px] font-bold ring-1 transition',
                  who === t.k
                    ? 'bg-amber-500/15 text-amber-700 ring-amber-500/25'
                    : 'bg-white/60 text-ink-muted ring-transparent hover:text-ink')}
              >
                {t.label}
                <span className="ml-1 font-semibold opacity-70">
                  {t.k === 'all' ? list.length : list.filter((v) => v.subject === t.k).length}
                </span>
              </button>
            ))}
          </div>}

          {error && (
            <div className="mt-3 flex items-start gap-2 rounded-2xl bg-rose-500/10 px-3.5 py-2.5 ring-1 ring-rose-500/25">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-rose-600" />
              <span className="text-[12px] font-semibold text-ink-soft">{error}</span>
            </div>
          )}

          {state === 'loading' && (
            // the rows' own height, so the page does not jump when they arrive
            <div className="mt-3 space-y-2" role="status" aria-label={t('vaxRecord.loadingTheRecord')}>
              {Array.from({ length: LIST_PAGE }, (_, i) => <div key={i} className="skeleton h-[108px] sm:h-[66px]" />)}
            </div>
          )}
          {state === 'offline' && (
            <p className="py-8 text-center text-[12px] font-semibold text-ink-muted">
              {t('vaxRecord.cannotReachTheClinic')}
            </p>
          )}

          <div className="mt-3 space-y-2">
            {shown.slice(0, limit).map((v, i) => (
              <Dose
                key={v.id}
                v={v}
                enterDelay={i < LIST_PAGE ? undefined : (i % LIST_PAGE) * 0.04}
                busy={busy}
                onDone={markDone}
                onUndo={undoDone}
                onCard={attach}
                onOpenCard={setOpen}
                onRemoveCard={removeCard}
              />
            ))}
          </div>
          <LoadMore shown={limit} total={shown.length} onMore={() => setLimit((n) => n + LIST_PAGE)} />

          <p className="mt-3 text-[10.5px] font-medium leading-relaxed text-ink-faint">
            {t('vaxRecord.cardsAreStoredWith')}
          </p>
        </GlassCard>
      </Reveal>

      <DocumentViewer
        doc={open}
        siblings={list.flatMap((v) => v.cards)}
        onClose={() => setOpen(null)}
        onSelect={setOpen}
      />
    </div>
  );
}
