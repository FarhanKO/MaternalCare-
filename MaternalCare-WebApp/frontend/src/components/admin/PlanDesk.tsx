import { useCallback, useEffect, useState } from 'react';
import { GlassCard } from '@/components/ui/GlassCard';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { api, type PlanBoard } from '@/lib/api';

const NAME = { free: 'Free', care: 'Care', 'care-plus': 'Care Plus' };
const KIND: Record<string, string> = {
  everyday: 'Everyday suggestions', review: 'Reviews for doctors', vaccine: 'Vaccine explanations', exercise: 'Exercise explanations', call: 'Call summaries', companion: 'Companion messages',
};
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const usd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;

/** Plan requests, plans running, and this month's AI bill. No payment is taken here. */
export function PlanDesk({ onWaiting }: { onWaiting: (n: number) => void }) {
  const [board, setBoard] = useState<PlanBoard | null>(null);
  const [months, setMonths] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = useCallback(async (id: string | null, fn: () => Promise<PlanBoard>) => {
    setBusy(id);
    setError(null);
    try {
      const b = await fn();
      setBoard(b);
      onWaiting(b.plans.filter((p) => p.status === 'requested').length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work');
    } finally {
      setBusy(null);
    }
  }, [onWaiting]);

  useEffect(() => { void act(null, api.adminPlans); }, [act]);

  return (
    <div className="mt-6 space-y-3">
      {error && <p role="alert" className="rounded-2xl bg-rose-500/10 px-3.5 py-2.5 text-[13px] font-semibold text-ink-soft ring-1 ring-rose-500/25">{error}</p>}
      {!board && !error && <p className="text-sm text-ink-muted">Loading…</p>}
      {board && (
        <GlassCard className="p-5">
          <div className="text-base font-bold text-ink">AI this month: {usd(board.month.spentUsd)} of {usd(board.month.budgetUsd)}</div>
          {!board.month.ready && <p className="mt-1 text-[13px] text-ink-soft">The AI is off: no Anthropic key is set on the server.</p>}
          {!board.month.companionReady && <p className="mt-1 text-[13px] text-ink-soft">The companion is off: COMPANION_OPENAI_API_KEY is not set on the server.</p>}
          {board.month.kinds.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-[13px] text-ink-soft">
              {board.month.kinds.map((k) => (
                <li key={k.kind}>{KIND[k.kind] ?? k.kind}: {k.ok} done{k.failed ? `, ${k.failed} failed` : ''}, {usd(k.usd)}</li>
              ))}
            </ul>
          )}
          {board.month.discounts.visits > 0 && (
            <p className="mt-2 text-[13px] text-ink-soft">Care Plus visit discounts this month: {board.month.discounts.visits}, ৳{board.month.discounts.bdt} in all</p>
          )}
          {board.month.lastError && <p className="mt-2 text-[12px] text-ink-muted">Last failure, {day(board.month.lastError.at)}: {board.month.lastError.reason}</p>}
        </GlassCard>
      )}
      {board?.plans.length === 0 && <GlassCard className="p-6 text-sm text-ink-muted">No plan requests and no plans running.</GlassCard>}
      {board?.plans.map((p) => (
        <GlassCard key={p.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-base font-bold text-ink">{p.from.name}</div>
              <div className="mt-0.5 text-[13px] text-ink-soft">
                {p.status === 'requested' ? `Asked for ${NAME[p.plan]} on ${day(p.requestedAt)}` : `${NAME[p.plan]}, ${day(p.startsAt)} to ${day(p.endsAt)}`}
              </div>
              <div className="mt-0.5 text-[12.5px] text-ink-muted">{[p.from.phone, p.from.email].filter(Boolean).join(' · ')}</div>
              {p.note && <div className="mt-1 text-[12.5px] text-ink-muted">Note: {p.note}</div>}
            </div>
            <LiquidButton size="sm" variant="glass" disabled={busy === p.id}
              onClick={() => { if (window.confirm(p.status === 'requested' ? `Decline ${p.from.name}’s request?` : `End ${p.from.name}’s plan now?`)) void act(p.id, () => api.endPlan(p.id)); }}>
              {p.status === 'requested' ? 'Decline' : 'End now'}
            </LiquidButton>
          </div>
          {p.status === 'requested' && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select aria-label="How long" value={months[p.id] ?? 1} onChange={(e) => setMonths((m) => ({ ...m, [p.id]: Number(e.target.value) }))}
                className="rounded-xl border border-ink/15 bg-white/80 px-3 py-2 text-[13px] text-ink">
                {[1, 3, 6, 12].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'month' : 'months'}</option>)}
              </select>
              <input aria-label="Payment note" placeholder="Payment note, e.g. bKash number" maxLength={200} value={notes[p.id] ?? ''}
                onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))}
                className="min-w-0 flex-1 rounded-xl border border-ink/15 bg-white/80 px-3 py-2 text-[13px] text-ink" />
              <LiquidButton size="sm" disabled={busy === p.id} onClick={() => void act(p.id, () => api.activatePlan(p.id, { months: months[p.id] ?? 1, note: notes[p.id] }))}>
                {busy === p.id ? 'Saving…' : 'Paid, turn on'}
              </LiquidButton>
            </div>
          )}
        </GlassCard>
      ))}
    </div>
  );
}
