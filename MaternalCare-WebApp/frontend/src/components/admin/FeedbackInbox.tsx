import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { cn } from '@/lib/cn';
import { api, type FeedbackItem, type FeedbackKind } from '@/lib/api';

const KIND: Record<FeedbackKind, { label: string; className: string }> = {
  problem: { label: 'Problem', className: 'bg-rose-500/10 text-rose-700' },
  idea: { label: 'Idea', className: 'bg-brand-500/10 text-brand-700' },
  praise: { label: 'Praise', className: 'bg-emerald-500/10 text-emerald-700' },
  other: { label: 'Other', className: 'bg-ink/[0.06] text-ink-soft' },
};

const ROLE: Record<string, string> = { mother: 'Mother', clinician: 'Clinician', admin: 'Admin' };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
});

interface Props {
  unread: number;
  onUnread: (n: number) => void;
}

/** What users have said about the app, newest first. */
export function FeedbackInbox({ unread, onUnread }: Props) {
  const [state, setState] = useState<'unread' | 'all'>('unread');
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.adminFeedback(state);
      setItems(r.items);
      onUnread(r.unread);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the feedback');
    }
  }, [state, onUnread]);

  useEffect(() => { void load(); }, [load]);

  const markRead = async (id: string) => {
    setBusy(id);
    try {
      await api.markFeedbackRead(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Which feedback">
        {(['unread', 'all'] as const).map((key) => (
          <button key={key} role="tab" aria-selected={state === key} onClick={() => setState(key)}
            className={cn('rounded-full px-4 py-1.5 text-sm font-semibold ring-1 transition',
              state === key ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white/60 text-ink-soft ring-ink/10 hover:text-ink')}>
            {key === 'unread' ? `Unread${unread ? ` (${unread})` : ''}` : 'All'}
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl bg-rose-500/10 px-3.5 py-2.5 ring-1 ring-rose-500/25">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-rose-600" />
          <span className="text-[13px] font-semibold text-ink-soft">{error}</span>
        </div>
      )}

      <div className="mt-6 space-y-3">
        {items === null && !error && <p className="text-sm text-ink-muted">Loading…</p>}
        {items?.length === 0 && (
          <GlassCard className="p-6 text-sm text-ink-muted">
            {state === 'unread' ? 'No unread feedback.' : 'No feedback yet.'}
          </GlassCard>
        )}
        {items?.map((f) => (
          <GlassCard key={f.id} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('rounded-full px-2.5 py-0.5 text-[11.5px] font-bold', KIND[f.kind].className)}>
                    {KIND[f.kind].label}
                  </span>
                  <span className="text-[13px] font-bold text-ink">{f.from.name}</span>
                  <span className="text-[12.5px] text-ink-muted">
                    {ROLE[f.from.role] ?? f.from.role}{f.from.email ? ` · ${f.from.email}` : ''}
                  </span>
                </div>
                <div className="mt-0.5 text-[12px] text-ink-muted">{when(f.createdAt)}</div>
              </div>
              {f.readAt ? (
                <span className="inline-flex flex-none items-center gap-1 text-[12.5px] font-semibold text-ink-muted">
                  <Check className="h-3.5 w-3.5" /> Read
                </span>
              ) : (
                <LiquidButton size="sm" variant="glass" disabled={busy === f.id} onClick={() => void markRead(f.id)}>
                  {busy === f.id ? 'Saving…' : 'Mark as read'}
                </LiquidButton>
              )}
            </div>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{f.message}</p>
          </GlassCard>
        ))}
      </div>
    </>
  );
}
