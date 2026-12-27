import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ClipboardList } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { api, type DoctorReview } from '@/lib/api';

const MAX = 1200;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const day = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="text-[12px] font-bold text-ink">{title}</div>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-ink-soft">
        {items.map((x) => <li key={x}>{x}</li>)}
      </ul>
    </div>
  );
}

function Case({ item, onDone }: { item: DoctorReview; onDone: (list: DoctorReview[]) => void }) {
  const [message, setMessage] = useState(item.draft?.message ?? '');
  const [busy, setBusy] = useState<'share' | 'close' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const d = item.draft;

  const decide = async (action: 'share' | 'close') => {
    setBusy(action);
    setError(null);
    try {
      onDone(await api.decideAiReview(item.id, { action, message: action === 'share' ? message : undefined }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work');
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-ink/10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-[15px] font-bold text-ink">{item.patientName}{item.about === 'child' ? ' (her child)' : ''}</div>
        <div className="text-[12px] text-ink-muted">{when(item.createdAt)}</div>
      </div>
      <div className="mt-3 space-y-3">
        <List title="Why the app’s rules sent this to you" items={item.reasons} />
        {d ? (
          <>
            <p className="rounded-xl bg-violet-500/10 px-3 py-2 text-[12px] leading-relaxed text-violet-900">
              Below is an AI draft (Claude). It can be wrong or miss something, so check it against her record.
              Entries about self-harm, violence or other very private matters were not sent to it.
            </p>
            {d.check.length > 0 && (
              <p className="flex items-start gap-2 rounded-xl bg-amber-500/12 px-3 py-2 text-[12px] font-semibold leading-relaxed text-amber-900">
                <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
                These figures in the draft are not in her record: {d.check.join(', ')}.
              </p>
            )}
            {d.sooner && (
              <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-[12.5px] font-semibold leading-relaxed text-rose-800">
                The draft suggests seeing her sooner: {d.sooner}
              </p>
            )}
            <p className="text-[13.5px] leading-relaxed text-ink">{d.summary}</p>
            <List title="What happened" items={d.timeline.map((x) => `${day(x.date)}: ${x.what}`)} />
            <List title="Patterns" items={d.patterns} />
            <List title="To consider" items={d.toConsider.map((c) => `${c.point} Because: ${c.because}`)} />
            <List title="To ask her" items={d.questions} />
            <List title="Not in the record" items={d.missing} />
          </>
        ) : (
          <p className="text-[13px] leading-relaxed text-ink-muted">The AI draft could not be made. Please look at her record yourself.</p>
        )}
        <div>
          <label htmlFor={`review-${item.id}`} className="text-[13px] font-bold text-ink">
            Your message to her {item.language === 'bn' ? '(she uses the app in Bangla)' : ''}
          </label>
          <textarea id={`review-${item.id}`} value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={MAX}
            className="mt-1.5 w-full rounded-2xl border border-ink/15 bg-white/80 px-3 py-2 text-sm leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/40" />
          <p className="mt-1 text-[11.5px] text-ink-muted">She sees only this message, with your name on it.</p>
        </div>
        {error && <p role="alert" className="text-[12.5px] font-semibold text-rose-600">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <LiquidButton size="sm" disabled={busy !== null || message.trim().length < 10} onClick={() => void decide('share')}>
            {busy === 'share' ? 'Sending…' : 'I have checked this, send'}
          </LiquidButton>
          <LiquidButton size="sm" variant="glass" disabled={busy !== null} onClick={() => void decide('close')}>
            {busy === 'close' ? 'Closing…' : 'Close without a message'}
          </LiquidButton>
        </div>
      </div>
    </div>
  );
}

/** Complex cases: the rules' reasons, the AI's draft, and the doctor's decision. */
export function AiReviews({ onChange, active = true }: { onChange?: (waiting: number) => void; active?: boolean }) {
  const [items, setItems] = useState<DoctorReview[]>([]);
  const [error, setError] = useState(false);

  const take = useCallback((list: DoctorReview[]) => {
    setItems(list);
    setError(false);
    onChange?.(list.filter((r) => r.status === 'waiting').length);
  }, [onChange]);

  useEffect(() => {
    api.getAiReviews().then(take).catch(() => setError(true));
  }, [take, active]);

  const waiting = items.filter((r) => r.status === 'waiting');
  const done = items.filter((r) => r.status !== 'waiting');
  if (error) return <GlassCard className="p-5 text-sm text-ink-muted">Cases to review could not be loaded. Open this tab again to retry.</GlassCard>;
  if (!items.length) return null;

  return (
    <GlassCard className="p-5">
      <div className="flex items-center gap-2.5">
        <ClipboardList className="h-5 w-5 text-brand-600" />
        <h2 className="text-lg font-extrabold tracking-tight text-ink">Cases to review{waiting.length ? ` (${waiting.length})` : ''}</h2>
      </div>
      <div className="mt-4 space-y-4">
        {waiting.map((r) => <Case key={r.id} item={r} onDone={take} />)}
        {!waiting.length && <p className="text-sm text-ink-muted">Nothing waiting.</p>}
      </div>
      {done.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-[13px] font-bold text-ink-soft">Answered in the last 14 days ({done.length})</summary>
          <ul className="mt-2 space-y-2">
            {done.map((r) => (
              <li key={r.id} className="rounded-xl bg-white/50 px-3 py-2 text-[13px] leading-relaxed text-ink-soft">
                <span className="font-bold text-ink">{r.patientName}</span>, {r.decidedAt ? when(r.decidedAt) : ''}:{' '}
                {r.message ?? 'closed without a message'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </GlassCard>
  );
}
