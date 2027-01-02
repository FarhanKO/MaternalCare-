import { useEffect, useId, useState } from 'react';
import { MessageCircle, Video } from 'lucide-react';
import { Problem } from '@/components/ui/Problem';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import type { Doctor, FeeHint } from '@/data/care';

/** As typed: an empty charge is not a zero. */
export interface Fees { visitFeeBdt: string; visitMinutes: string; chatFeeBdt: string; chatDays: string }
export const NO_FEES: Fees = { visitFeeBdt: '', visitMinutes: '20', chatFeeBdt: '', chatDays: '30' };
export const feesOf = (d: Doctor | null | undefined): Fees => (d
  ? { visitFeeBdt: String(d.feeBdt), visitMinutes: String(d.visitMinutes ?? 20), chatFeeBdt: String(d.chatFeeBdt), chatDays: String(d.chatDays) }
  : NO_FEES);
export const feesToSend = (f: Fees) => ({
  visitFeeBdt: Number(f.visitFeeBdt), visitMinutes: Number(f.visitMinutes), chatFeeBdt: Number(f.chatFeeBdt), chatDays: Number(f.chatDays),
});
export const FEE_FIELDS = ['visitFeeBdt', 'visitMinutes', 'chatFeeBdt', 'chatDays'];

const box = 'h-12 w-full min-w-0 rounded-2xl border border-ink/10 bg-white/70 text-[15px] font-medium text-ink outline-none transition-all placeholder:text-ink-faint focus:border-peach-500 focus:bg-white focus:ring-4 focus:ring-peach-500/15';

const taka = ({ low, high }: { low: number; high: number }) => (low === high ? `৳${low}` : `৳${low}–৳${high}`);

/** One line on what others charge, so the price is not a guess. Rules in models/feeGuideModel. */
function hintLine({ start, peers }: FeeHint, per = '') {
  if (!peers) return `A fair start for you: ৳${start}${per}`;
  if (peers.anyTime) return `Most charge ${taka(peers.usual)} (any length)`;
  return `Most ${peers.who === 'like-you' ? 'doctors like you' : 'in your specialty'} charge ${taka(peers.usual)}`;
}

/** Whose price it is; the hint needs all three. */
export interface FeeFor { specialty: string; years: number; country: string }

/** What a clinician charges, and for how long: the video visit, then messaging. */
export function FeeFields({ value, onChange, error, problems, about }: { value: Fees; onChange: (f: Fees) => void; error?: string; /** by field, each said under its own box */ problems?: Record<string, string>; about?: FeeFor }) {
  const id = useId();
  const [hints, setHints] = useState<{ visit: FeeHint; chat: FeeHint } | null>(null);
  const { specialty, years, country } = about ?? { specialty: '', years: 0, country: '' };
  const { visitMinutes, chatDays } = value;
  useEffect(() => {
    if (!specialty) { setHints(null); return undefined; }
    let current = true;
    api.feeGuide({ specialty, years, country, minutes: visitMinutes, days: chatDays })
      .then((h) => { if (current) setHints(h); })
      .catch(() => { if (current) setHints(null); });       // only a hint: the form works without it
    return () => { current = false; };
  }, [specialty, years, country, visitMinutes, chatDays]);
  const row = (icon: typeof Video, title: string, hint: string, fee: 'visitFeeBdt' | 'chatFeeBdt', time: 'visitMinutes' | 'chatDays', timeLabel: string, options: [string, string][], tip: string | null) => {
    const Icon = icon;
    return (
      <div>
        <div className="flex items-center gap-2 text-[14px] font-bold text-ink"><Icon className="h-4 w-4 flex-none text-peach-600" /> {title}</div>
        <p className="mt-0.5 text-[12px] font-medium leading-snug text-ink-muted">{hint}</p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="block min-w-0">
            <span className="mb-1 block text-[12px] font-semibold text-ink-soft">Charge</span>
            <span className="relative block">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-bold text-ink-muted" aria-hidden="true">৳</span>
              <input id={`${id}-${fee}`} type="number" inputMode="numeric" required min={50} max={20000} step={1} value={value[fee]} placeholder="0"
                aria-label={`${title}: charge in taka`} onChange={(e) => onChange({ ...value, [fee]: e.target.value })} className={cn(box, 'pl-9 pr-3')} />
            </span>
            <Problem text={problems?.[fee]} />
          </label>
          <label className="block min-w-0">
            <span className="mb-1 block text-[12px] font-semibold text-ink-soft">{timeLabel}</span>
            <select value={value[time]} aria-label={`${title}: ${timeLabel.toLowerCase()}`} onChange={(e) => onChange({ ...value, [time]: e.target.value })} className={cn(box, 'px-3')}>
              {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
        {tip && <p aria-live="polite" className="mt-2 text-[12px] font-medium leading-snug text-ink-muted">{tip}</p>}
      </div>
    );
  };
  return (
    <div className="space-y-5">
      {row(Video, 'Video consultation', 'One video call, at a time she picks.', 'visitFeeBdt', 'visitMinutes', 'How long', ['10', '15', '20', '30', '40'].map((m) => [m, `${m} min`]), hints && hintLine(hints.visit))}
      {row(MessageCircle, 'Messaging', 'She writes, you reply when it suits you.', 'chatFeeBdt', 'chatDays', 'For how long', [['7', '7 days'], ['15', '15 days'], ['30', '30 days']], hints && hintLine(hints.chat, ' for 30 days'))}
      {error && <p role="alert" className="text-[12px] font-semibold text-rose-600">{error}</p>}
    </div>
  );
}
