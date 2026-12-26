import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check, Star } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { cn } from '@/lib/cn';
import { api, type ConductPerson, type ConductRating } from '@/lib/api';

const ROLE = { mother: 'Patient', doctor: 'Doctor' } as const;

const when = (iso: string) => new Date(iso).toLocaleString(undefined, {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
});

function Stars({ n }: { n: number }) {
  return (
    <span role="img" className="inline-flex" aria-label={`${n} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} className={cn('h-4 w-4', s <= Math.round(n) ? 'fill-amber-400 text-amber-500' : 'text-ink/20')} />
      ))}
    </span>
  );
}

interface Props {
  open: number;
  onOpen: (n: number) => void;
}

/**
 * What patients and doctors privately say about each other. Violations and
 * very low ratings wait here until an admin has dealt with them.
 */
export function ConductReview({ open, onOpen }: Props) {
  const [state, setState] = useState<'open' | 'all' | 'people'>('open');
  const [ratings, setRatings] = useState<ConductRating[] | null>(null);
  const [people, setPeople] = useState<ConductPerson[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.adminConduct(state === 'open' ? 'open' : 'all');
      setRatings(r.ratings);
      setPeople(r.people);
      onOpen(r.open);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the ratings');
    }
  }, [state, onOpen]);

  useEffect(() => { void load(); }, [load]);

  const tabs = [
    { key: 'open' as const, label: `To review${open ? ` (${open})` : ''}` },
    { key: 'all' as const, label: 'All ratings' },
    { key: 'people' as const, label: 'By person' },
  ];

  return (
    <>
      <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Which ratings">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={state === t.key} onClick={() => setState(t.key)}
            className={cn('rounded-full px-4 py-1.5 text-sm font-semibold ring-1 transition',
              state === t.key ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white/60 text-ink-soft ring-ink/10 hover:text-ink')}>
            {t.label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 text-sm font-semibold text-rose-700">{error}</p>}
      {ratings === null && !error && <p className="mt-6 text-sm text-ink-muted">Loading…</p>}

      {ratings && state === 'people' && (
        people.length === 0
          ? <GlassCard className="mt-6 p-6 text-sm text-ink-muted">Nobody has been rated yet.</GlassCard>
          : (
            <GlassCard className="mt-6 divide-y divide-ink/10">
              {people.map((p) => (
                <div key={p.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-ink">{p.name}</div>
                    <div className="text-[12.5px] text-ink-muted">{ROLE[p.role]}</div>
                  </div>
                  <Stars n={p.average} />
                  <span className="text-sm font-bold tabular-nums text-ink">{p.average.toFixed(1)}</span>
                  <span className="w-28 text-right text-[12.5px] text-ink-muted">
                    {p.raters} {p.raters === 1 ? 'person' : 'people'}
                    {p.concerns > 0 && <span className="block font-semibold text-rose-700">{p.concerns} with concerns</span>}
                  </span>
                </div>
              ))}
            </GlassCard>
          )
      )}

      {ratings && state !== 'people' && (
        <div className="mt-6 space-y-3">
          {ratings.length === 0 && (
            <GlassCard className="p-6 text-sm text-ink-muted">
              {state === 'open' ? 'Nothing to review. Violations and ratings of one or two stars appear here.' : 'No ratings yet.'}
            </GlassCard>
          )}
          {ratings.map((r) => <Rating key={r.id} rating={r} onDone={load} />)}
        </div>
      )}
    </>
  );
}

function Rating({ rating: r, onDone }: { rating: ConductRating; onDone: () => Promise<void> }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const review = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.reviewConduct(r.id, note);
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work');
    }
    setBusy(false);
  };

  const needsReview = !r.reviewedAt && (r.violation || r.stars <= 2);

  return (
    <GlassCard className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
          <span className="font-semibold text-ink-soft">{r.from}</span>
          <ArrowRight className="h-3.5 w-3.5 text-ink-muted" aria-label="about" />
          <span className="font-bold text-ink">{r.about}</span>
          <span className="text-[12.5px] text-ink-muted">({ROLE[r.author === 'mother' ? 'doctor' : 'mother'].toLowerCase()})</span>
        </div>
        <Stars n={r.stars} />
      </div>
      <div className="mt-0.5 text-[12.5px] text-ink-muted">{when(r.createdAt)}</div>

      {r.concerns.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {r.concerns.map((c) => (
            <li key={c.key} className={cn('rounded-lg px-2.5 py-1 text-[12.5px] font-bold',
              c.violation ? 'bg-rose-500/[0.12] text-rose-800' : 'bg-ink/[0.06] text-ink-soft')}>
              {c.label}
            </li>
          ))}
        </ul>
      )}
      {r.comment && <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{r.comment}</p>}

      {r.reviewedAt && (
        <p className="mt-3 flex items-start gap-1.5 text-[13px] text-ink-muted">
          <Check className="mt-0.5 h-3.5 w-3.5 flex-none text-emerald-700" />
          <span>Reviewed{r.reviewedBy ? ` by ${r.reviewedBy}` : ''} · {when(r.reviewedAt)}{r.reviewNote ? ` · ${r.reviewNote}` : ''}</span>
        </p>
      )}
      {needsReview && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
            aria-label="What you did about it" placeholder="What did you do about it? (optional)"
            className="min-w-[200px] flex-1 rounded-xl border border-ink/15 bg-white/80 px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-500/40" />
          <LiquidButton size="sm" variant="glass" disabled={busy} onClick={() => void review()}>
            {busy ? 'Saving…' : 'Mark as reviewed'}
          </LiquidButton>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-rose-700">{error}</p>}
    </GlassCard>
  );
}
