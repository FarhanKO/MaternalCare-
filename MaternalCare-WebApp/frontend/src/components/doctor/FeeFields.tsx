import { useId } from 'react';
import { MessageCircle, Video } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Doctor } from '@/data/care';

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

/** What a clinician charges, and for how long: the video visit, then messaging. */
export function FeeFields({ value, onChange, error }: { value: Fees; onChange: (f: Fees) => void; error?: string }) {
  const id = useId();
  const row = (icon: typeof Video, title: string, hint: string, fee: 'visitFeeBdt' | 'chatFeeBdt', time: 'visitMinutes' | 'chatDays', timeLabel: string, options: [string, string][]) => {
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
          </label>
          <label className="block min-w-0">
            <span className="mb-1 block text-[12px] font-semibold text-ink-soft">{timeLabel}</span>
            <select value={value[time]} aria-label={`${title}: ${timeLabel.toLowerCase()}`} onChange={(e) => onChange({ ...value, [time]: e.target.value })} className={cn(box, 'px-3')}>
              {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      </div>
    );
  };
  return (
    <div className="space-y-5">
      {row(Video, 'Video consultation', 'One video visit, at a time she picks.', 'visitFeeBdt', 'visitMinutes', 'How long', ['10', '15', '20', '30', '40'].map((m) => [m, `${m} min`]))}
      {row(MessageCircle, 'Messaging', 'Added to a visit: she can write to you afterwards.', 'chatFeeBdt', 'chatDays', 'For how long', [['7', '7 days'], ['15', '15 days'], ['30', '30 days']])}
      {error && <p role="alert" className="text-[12px] font-semibold text-rose-600">{error}</p>}
    </div>
  );
}
