import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, FileText, Loader2, NotebookPen, Phone, PhoneMissed, PhoneOff, Video } from 'lucide-react';
import { api, type VideoCall } from '@/lib/api';
import { PlanNote } from '@/components/ui/PlanNote';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { useOptionalCall } from './CallProvider';
import { callDuration } from './CallWrapUp';

const PAGE = 20;
/** the server's own limit for one answer */
const MOST = 100;
/** while a summary is being written: how often to look, and for how long */
const LOOK_MS = 6000;
const LOOKS = 20;

/**
 * Past calls, newest first, each with the first points of this person's
 * summary. A call they talked on opens both people's notes and the whole
 * summary; one nobody answered is a line and no button.
 * Older ones come a page at a time. A clinician's list can be narrowed to one patient
 * (the record drawer).
 */
export function CallHistory({ patientId, empty, first = PAGE }: { patientId?: string; empty?: string; first?: number }) {
  const { t, lang, locale } = useT();
  const ctx = useOptionalCall();
  const version = ctx?.version ?? 0;
  const [calls, setCalls] = useState<VideoCall[] | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [look, setLook] = useState(0);
  /** the calls on the screen, for a refresh that must not fold the list up again */
  const shown = useRef<VideoCall[]>([]);
  /** bumped by every refresh, so an older page asked for before it is not added after it */
  const round = useRef(0);

  useEffect(() => { shown.current = []; setCalls(null); }, [patientId]);
  useEffect(() => { setLook(0); }, [patientId, version]);

  useEffect(() => {
    round.current += 1;
    let alive = true;
    const had = shown.current;
    const limit = Math.min(Math.max(had.length, first), MOST);
    api.getCallHistory({ patientId, limit })
      .then((r) => {
        if (!alive) return;
        // past what one answer holds, the older ones already here stay
        const last = r.calls[r.calls.length - 1];
        const at = had.length > MOST && last ? had.findIndex((c) => c.id === last.id) : -1;
        const rest = at >= 0 ? had.slice(at + 1) : [];
        shown.current = [...r.calls, ...rest];
        setCalls(shown.current); setError(null);
        if (!rest.length) setMore(r.more);
      })
      .catch((err) => { if (alive) { setCalls((c) => c ?? []); setError(err instanceof Error ? err.message : String(err)); } });
    return () => { alive = false; };
  }, [patientId, version, look, first]);

  const coming = Boolean(calls?.some((c) => c.summaryComing));
  useEffect(() => {
    if (!coming || look >= LOOKS) return undefined;
    const timer = window.setTimeout(() => setLook((n) => n + 1), LOOK_MS);
    return () => window.clearTimeout(timer);
  }, [coming, look]);

  const older = async () => {
    const last = shown.current[shown.current.length - 1];
    if (!last || loading) return;
    const mine = round.current;
    setLoading(true);
    try {
      const r = await api.getCallHistory({ patientId, limit: PAGE, before: last.id });
      if (mine !== round.current) return;
      shown.current = [...shown.current, ...r.calls];
      setCalls(shown.current); setMore(r.more); setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally { setLoading(false); }
  };

  if (!calls) {
    return <div className="grid h-20 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-ink-faint" /></div>;
  }
  if (error && !calls.length) return <p className="text-[12px] font-semibold text-rose-600">{error}</p>;
  if (!calls.length) {
    return (
      <div className="rounded-2xl border border-dashed border-ink/15 px-4 py-6 text-center text-[12px] font-semibold text-ink-muted">
        {empty ?? t('call.history.empty')}
      </div>
    );
  }

  // on Free: said once above her calls, not under each
  const notOnFree = calls.some((c) => c.role === 'mother' && c.answeredAt && !c.hasSummary && c.analysis?.state === 'plan');
  const without = (c: VideoCall) => {
    if (c.summaryComing) return t('call.history.writing');
    if (c.analysis?.state === 'limit') return t('call.history.limit', { n: c.analysis.perMonth.toLocaleString(locale) });
    if (c.analysis?.state === 'plan') return c.role === 'doctor' ? t('call.history.notOnPlan') : null;
    return t('call.history.noSummary');
  };

  return (
    <>
    {notOnFree && <PlanNote text={t('call.plan')} />}
    <ul className="space-y-2">
      {calls.map((c) => {
        const talked = Boolean(c.answeredAt);
        // a clinician can write while it rings: what was written stays within reach
        const opens = talked || c.hasNotes;
        const Icon = talked ? (c.kind === 'audio' ? Phone : Video) : c.status === 'missed' ? PhoneMissed : PhoneOff;
        const when = new Date(c.answeredAt || c.createdAt);
        const row = 'flex w-full items-start gap-3 rounded-2xl border border-white/60 bg-white/55 p-3 text-left';
        const inside = (
          <>
            <span className={cn('grid h-10 w-10 flex-none place-items-center rounded-xl',
              talked ? 'bg-brand-500/12 text-brand-600' : c.status === 'missed' ? 'bg-rose-500/12 text-rose-600' : 'bg-ink/[0.06] text-ink-muted')}>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-bold text-ink">{c.with.name}</span>
              <span className="block text-[11.5px] text-ink-muted">
                {when.toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                {' · '}
                {talked ? callDuration(c.durationSec, lang === 'bn' ? 'bn' : 'en') ?? t('call.state.active') : t(`call.state.${c.status}`)}
              </span>
              {c.gist?.length ? (
                <span className="mt-1.5 block space-y-1">
                  {c.gist.map((line, i) => (
                    <span key={i} className="flex gap-1.5 text-[12.5px] leading-snug text-ink-soft">
                      <span aria-hidden className="mt-[7px] h-1 w-1 flex-none rounded-full bg-violet-500" />
                      <span className="line-clamp-2 min-w-0 break-words">{line}</span>
                    </span>
                  ))}
                </span>
              ) : c.status === 'ended' && talked && !c.hasSummary && without(c) && (
                <span className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-muted">
                  {c.summaryComing && <Loader2 className="h-3 w-3 animate-spin" />}
                  {without(c)}
                </span>
              )}
            </span>
            <span className="flex flex-none items-center gap-1">
              {c.hasNotes && (
                <span title={t('call.history.hasNotes')} className="grid h-6 w-6 place-items-center rounded-lg bg-sky-500/12 text-sky-700">
                  <NotebookPen className="h-3.5 w-3.5" />
                </span>
              )}
              {c.hasSummary && (
                <span title={t('call.history.hasSummary')} className="grid h-6 w-6 place-items-center rounded-lg bg-violet-500/12 text-violet-700">
                  <FileText className="h-3.5 w-3.5" />
                </span>
              )}
              {opens && <ChevronRight className="h-4 w-4 text-ink-faint transition group-hover:translate-x-0.5" />}
            </span>
          </>
        );
        return (
          <li key={c.id}>
            {opens ? (
              <button type="button" onClick={() => ctx?.openNotes(c)} disabled={!ctx}
                className={cn(row, 'group transition hover:bg-white/80')}>
                {inside}
              </button>
            ) : <div className={row}>{inside}</div>}
          </li>
        );
      })}
    </ul>
    {error && <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-600">{error}</p>}
    {more && (
      <button type="button" onClick={() => { void older(); }} disabled={loading}
        className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-white/55 text-[13px] font-bold text-brand-700 ring-1 ring-ink/10 transition hover:bg-white/80 disabled:opacity-60">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronDown className="h-4 w-4" />}
        {t('call.history.older')}
      </button>
    )}
    </>
  );
}
