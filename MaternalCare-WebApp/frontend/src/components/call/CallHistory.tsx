import { useEffect, useState } from 'react';
import { ChevronRight, FileText, Loader2, NotebookPen, Phone, PhoneMissed, PhoneOff, Video } from 'lucide-react';
import { api, type VideoCall } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { useOptionalCall } from './CallProvider';
import { callDuration } from './CallWrapUp';

/**
 * Past calls, newest first. Each opens both people's notes and this person's summary.
 * A clinician's list can be narrowed to one patient (the record drawer).
 */
export function CallHistory({ patientId, empty, limit }: { patientId?: string; empty?: string; limit?: number }) {
  const { t, lang, locale } = useT();
  const ctx = useOptionalCall();
  const version = ctx?.version ?? 0;
  const [calls, setCalls] = useState<VideoCall[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.getCallHistory(patientId)
      .then((c) => { if (alive) { setCalls(c); setError(null); } })
      .catch((err) => { if (alive) { setCalls([]); setError(err instanceof Error ? err.message : String(err)); } });
    return () => { alive = false; };
  }, [patientId, version]);

  if (!calls) {
    return <div className="grid h-20 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-ink-faint" /></div>;
  }
  if (error) return <p className="text-[12px] font-semibold text-rose-600">{error}</p>;
  if (!calls.length) {
    return (
      <div className="rounded-2xl border border-dashed border-ink/15 px-4 py-6 text-center text-[12px] font-semibold text-ink-muted">
        {empty ?? t('call.history.empty')}
      </div>
    );
  }

  const shown = limit ? calls.slice(0, limit) : calls;
  return (
    <ul className="space-y-2">
      {shown.map((c) => {
        const talked = Boolean(c.answeredAt);
        const Icon = talked ? (c.kind === 'audio' ? Phone : Video) : c.status === 'missed' ? PhoneMissed : PhoneOff;
        const when = new Date(c.answeredAt || c.createdAt);
        return (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => ctx?.openNotes(c)}
              disabled={!ctx}
              className="group flex w-full items-center gap-3 rounded-2xl border border-white/60 bg-white/55 p-3 text-left transition hover:bg-white/80"
            >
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
                <ChevronRight className="h-4 w-4 text-ink-faint transition group-hover:translate-x-0.5" />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
