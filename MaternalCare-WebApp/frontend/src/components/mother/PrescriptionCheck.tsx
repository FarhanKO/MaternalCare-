import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell, BellOff, CalendarCheck, Dumbbell, FlaskConical, Loader2, Pill, Plus, Sparkles, Syringe, X, type LucideIcon,
} from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { todayISO } from '@/lib/fileDate';
import { useT, type TKey } from '@/i18n';
import { formatTime, KIND_COLOR, type ReminderKind } from '@/data/reminders';
import {
  draftOf, isDaily, missingIn, type DraftItem, type ReadPrescription, type RxStatus, type Taken, type TakenItem,
} from '@/data/prescription';

/**
 * What AI read off one prescription, under its picture, for her to put right.
 *
 * Nothing on this list is used until she adds the paper to her record: she can
 * change a name, cross a line out, or turn its reminder off. It says what is
 * on the paper and nothing about whether a medicine is right.
 */

export const KIND_ICON: Record<ReminderKind, LucideIcon> = {
  medicine: Pill, exercise: Dumbbell, vaccination: Syringe, test: FlaskConical, doctor: CalendarCheck,
};
/** The longest course that can be set in days. */
const MAX_DAYS = 120;

/** "Every day, 8:00 AM, 9:00 PM. For 28 days" */
export function useWhen() {
  const { t, locale } = useT();
  return (i: TakenItem) => {
    const at = i.times.map((x) => { const [h, m] = x.split(':').map(Number); return formatTime(new Date(2000, 0, 1, h, m)); }).join(', ');
    if (!isDaily(i.kind)) return `${i.date ? new Date(`${i.date}T00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' }) : ''}, ${at}`;
    const often = i.every === 1 ? t('rx.every1') : i.every === 2 ? t('rx.every2') : i.every === 7 ? t('rx.every7') : t('rx.everyN', { n: i.every.toLocaleString(locale) });
    return `${often}, ${at}. ${i.ongoing ? t('rx.untilRemoved') : t('rx.forN', { n: (i.days ?? 0).toLocaleString(locale) })}`;
  };
}

/** What the upload box needs to know about one paper. */
export interface Checked { busy: boolean; missing: boolean; taken: Taken | null }

/* two at a time: a folder of papers must not be a burst of requests */
let running = 0;
const line: (() => void)[] = [];
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((go) => { line.push(go); });
  running += 1;
  try { return await work(); } finally { running -= 1; line.shift()?.(); }
}

const field = 'h-9 rounded-xl border border-ink/10 bg-white px-2.5 text-[12.5px] font-semibold text-ink outline-none transition focus:border-brand-400';

function Line({ item, onChange, onDrop }: { item: DraftItem; onChange: (to: Partial<DraftItem>) => void; onDrop: () => void }) {
  const { t } = useT();
  const Icon = KIND_ICON[item.kind];
  const daily = isDaily(item.kind);
  const missing = missingIn(item);
  const when = useWhen();
  const [editing, setEditing] = useState(false);
  // what is missing is asked for straight away, and stays open while it is filled in
  if (missing && missing !== 'name' && !editing) setEditing(true);
  const open = item.remind && editing;
  const name = item.name || t(`rx.kind.${item.kind}` as TKey);
  const setTime = (n: number, v: string) => onChange({ times: item.times.map((x, i) => (i === n ? v : x)).filter(Boolean) });

  return (
    <li className={cn('rounded-2xl bg-white/80 p-2.5 ring-1', missing ? 'ring-amber-500/50' : 'ring-ink/[0.07]')}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-xl" title={t(`rx.kind.${item.kind}` as TKey)}
          style={{ background: `${KIND_COLOR[item.kind]}1f`, color: KIND_COLOR[item.kind] }}>
          <Icon className="h-4 w-4" />
        </span>
        {/* grows with the name: the end of it is the strength, and must not be cut off */}
        <textarea value={item.name} maxLength={160} rows={Math.max(1, Math.ceil(item.name.length / 20))}
          onChange={(e) => onChange({ name: e.target.value.replace(/\s*\n\s*/g, ' ') })}
          aria-label={t('rx.name', { kind: t(`rx.kind.${item.kind}` as TKey) })}
          className={cn(field, 'h-auto min-w-0 flex-1 resize-none py-[7px] font-bold leading-snug [field-sizing:content]')} />
        <button type="button" onClick={onDrop} aria-label={t('rx.drop', { name })} title={t('rx.drop', { name })}
          className="grid h-9 w-9 flex-none place-items-center rounded-xl text-ink-muted transition hover:bg-rose-500/10 hover:text-rose-600">
          <X className="h-4 w-4" />
        </button>
      </div>
      <input value={item.note} maxLength={300} onChange={(e) => onChange({ note: e.target.value })}
        aria-label={t('rx.directions', { name })} placeholder={t('rx.directionsHint')}
        className="mt-1 h-8 w-full rounded-lg bg-transparent px-2 text-[12px] font-medium text-ink-soft outline-none transition placeholder:text-ink-faint focus:bg-white focus:ring-1 focus:ring-brand-400" />

      {item.unclear && <p className="px-2 pb-1 text-[11.5px] font-semibold text-amber-700">{t('rx.unclear')}</p>}
      {item.already && <p className="px-2 pb-1 text-[11.5px] text-ink-muted">{t('rx.already')}</p>}
      {item.ended && <p className="px-2 pb-1 text-[11.5px] text-ink-muted">{t(daily ? 'rx.ended' : 'rx.passed')}</p>}
      {item.asNeeded && <p className="px-2 pb-1 text-[11.5px] text-ink-muted">{t('rx.asNeeded')}</p>}

      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-pressed={item.remind} onClick={() => { onChange({ remind: !item.remind }); setEditing(!item.remind); }}
          className={cn('inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-bold transition',
            item.remind ? 'bg-brand-600 text-white' : 'bg-ink/[0.06] text-ink-soft hover:bg-ink/10')}>
          {item.remind ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          {t(item.remind ? 'rx.remindOn' : 'rx.remindOff')}
        </button>
        {item.remind && !open && (
          <button type="button" onClick={() => setEditing(true)} className="min-h-9 px-1.5 text-left text-[12.5px] leading-snug text-ink-soft">
            {when(item)} <span className="font-bold text-brand-700 underline underline-offset-2">{t('rx.change')}</span>
          </button>
        )}
        {open && (
          <>
            {!daily && (
              <input type="date" min={todayISO()} value={item.date ?? ''} aria-label={t('rx.date', { name })}
                onChange={(e) => onChange({ date: e.target.value || null })} className={field} />
            )}
            {item.times.map((time, n) => (
              // by position: a time being typed must keep its box
              <span key={n} className="relative">
                <input type="time" value={time} onChange={(e) => { if (e.target.value) setTime(n, e.target.value); }}
                  aria-label={t('rx.time', { name })} className={cn(field, daily && 'pr-7')} />
                {daily && (
                  <button type="button" onClick={() => setTime(n, '')} aria-label={t('rx.timeDrop', { time })}
                    className="absolute right-0 top-0 grid h-9 w-7 place-items-center text-ink-faint hover:text-rose-600"><X className="h-3 w-3" /></button>
                )}
              </span>
            ))}
            {daily && item.times.length < 6 && (
              <button type="button" onClick={() => onChange({ times: [...item.times, ['08:00', '14:00', '21:00', '18:00', '11:00', '06:00'].find((x) => !item.times.includes(x)) ?? '12:00'] })}
                className="inline-flex h-9 items-center gap-1 rounded-xl px-2 text-[12px] font-bold text-brand-700 hover:bg-brand-500/10">
                <Plus className="h-3.5 w-3.5" />{t('rx.timeAdd')}
              </button>
            )}
          </>
        )}
      </div>
      {open && daily && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <select value={item.every} onChange={(e) => onChange({ every: Number(e.target.value) })} aria-label={t('rx.how', { name })} className={field}>
            {[...new Set([1, 2, 7, item.every])].map((n) => (
              <option key={n} value={n}>{n === 1 ? t('rx.every1') : n === 2 ? t('rx.every2') : n === 7 ? t('rx.every7') : t('rx.everyN', { n })}</option>
            ))}
          </select>
          <select value={item.ongoing ? 'on' : 'days'} aria-label={t('rx.long', { name })} className={field}
            onChange={(e) => onChange({ ongoing: e.target.value === 'on' })}>
            <option value="days">{t('rx.forDays')}</option>
            <option value="on">{t('rx.ongoing')}</option>
          </select>
          {!item.ongoing && (
            <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-soft">
              <input type="number" inputMode="numeric" min={1} max={MAX_DAYS} value={item.days ?? ''} aria-label={t('rx.days', { name })}
                onChange={(e) => { const n = Math.min(MAX_DAYS, Math.floor(Number(e.target.value))); onChange({ days: n >= 1 ? n : null }); }}
                className={cn(field, 'w-16')} />
              {t('rx.daysUnit')}
            </label>
          )}
        </div>
      )}
      {missing && <p role="alert" className="mt-1.5 px-1 text-[11.5px] font-semibold text-amber-700">{t(`rx.missing.${missing}` as TKey)}</p>}
    </li>
  );
}

function Chips({ title, items, onDrop }: { title: string; items: string[]; onDrop: (n: number) => void }) {
  const { t } = useT();
  if (!items.length) return null;
  return (
    <div className="mt-2.5">
      <p className="text-[11.5px] font-bold text-ink-soft">{title}</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {items.map((x, n) => (
          <li key={`${n}${x}`} className="inline-flex max-w-full items-center gap-0.5 rounded-xl bg-white/80 pl-2.5 text-[12px] font-semibold text-ink ring-1 ring-ink/[0.07]">
            <span className="min-w-0 break-words py-1">{x}</span>
            <button type="button" onClick={() => onDrop(n)} aria-label={t('rx.drop', { name: x })}
              className="grid h-8 w-8 flex-none place-items-center text-ink-muted hover:text-rose-600"><X className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SAY: Partial<Record<RxStatus, TKey>> = {
  nothing: 'rx.nothing', 'too-long': 'rx.tooLong', unavailable: 'rx.unavailable', limit: 'rx.limit',
};

export function PrescriptionCheck({ dataUrl, takenOn, onDate, onChange }: {
  dataUrl: string;
  takenOn: string;
  /** a date was read off the paper */
  onDate: (date: string) => void;
  /** null when the paper is taken away */
  onChange: (c: Checked | null) => void;
}) {
  const { t, locale } = useT();
  const [status, setStatus] = useState<RxStatus | 'reading'>('reading');
  const [read, setRead] = useState<ReadPrescription | null>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const here = useRef(true);
  /** the picture that was read: reading one again costs one of her month's */
  const asked = useRef<string | null>(null);
  const tell = useRef({ onDate, onChange });
  tell.current = { onDate, onChange };

  const start = () => {
    asked.current = dataUrl;
    setStatus('reading');
    void inTurn(async () => {
      if (!here.current) return;
      const out = await api.readPrescription({ dataUrl, takenOn }).catch(() => ({ status: 'unavailable' as const, reading: null }));
      if (!here.current) return;
      setStatus(out.status);
      setRead(out.reading ?? null);
      setItems(out.reading ? draftOf(out.reading) : []);
      if (out.reading?.writtenOn) tell.current.onDate(out.reading.writtenOn);
    });
  };
  useEffect(() => {
    here.current = true;
    if (!asked.current) start();
    return () => { here.current = false; };
    // once per paper; another crop is read when she asks for it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const taken: Taken | null = read && status === 'ok' ? {
    items: items.map(({ key: _k, ended: _e, already: _a, unclear: _u, ...i }) => i),
    conditions: read.conditions.map((c) => c.name),
    complaints: read.complaints,
    readings: read.readings,
  } : null;
  const report = JSON.stringify({ busy: status === 'reading', missing: status === 'ok' && items.some((i) => missingIn(i)), taken });
  useEffect(() => { tell.current.onChange(JSON.parse(report) as Checked); }, [report]);
  useEffect(() => () => { tell.current.onChange(null); }, []);

  if (status === 'reading') {
    return (
      <p role="status" className="mt-2 flex items-center gap-2 rounded-2xl bg-white/70 px-3 py-2.5 text-[12.5px] font-semibold text-ink-soft">
        <Loader2 className="h-4 w-4 flex-none animate-spin text-brand-600 motion-reduce:animate-none" />{t('rx.reading')}
      </p>
    );
  }
  if (status !== 'ok' || !read) {
    const say = SAY[status];
    return say ? (
      <p className="mt-2 rounded-2xl bg-white/70 px-3 py-2.5 text-[12.5px] leading-relaxed text-ink-soft">
        {t(say)}{' '}
        {status !== 'limit' && <button type="button" onClick={start} className="font-bold text-brand-700 underline underline-offset-2">{t('rx.again')}</button>}
      </p>
    ) : null;
  }

  const drop = <K extends 'conditions' | 'complaints' | 'readings'>(k: K, n: number) => setRead((r) => r && { ...r, [k]: r[k].filter((_, i) => i !== n) });
  const own = read.conditions.filter((c) => c.profile);
  const empty = !items.length && !read.conditions.length && !read.complaints.length && !read.readings.length;
  const reminders = items.filter((i) => i.remind).length;

  return (
    <section aria-label={t('rx.title')} className="mt-3">
      <h3 className="flex items-center gap-1.5 px-1 text-[13px] font-extrabold text-ink"><Sparkles className="h-4 w-4 flex-none text-brand-600" />{t('rx.title')}</h3>
      <p className="mt-0.5 px-1 text-[12px] leading-relaxed text-ink-soft">{empty ? t('rx.empty') : t('rx.check')}</p>
      {items.length > 0 && (
        <>
          <ul className="mt-2 space-y-2">
            {items.map((i) => (
              <Line key={i.key} item={i}
                onChange={(to) => setItems((now) => now.map((x) => (x.key === i.key ? { ...x, ...to } : x)))}
                onDrop={() => setItems((now) => now.filter((x) => x.key !== i.key))} />
            ))}
          </ul>
          <p className="mt-2 px-1 text-[12px] font-semibold text-ink-soft" role="status">{reminders ? t('rx.willSet', { n: reminders.toLocaleString(locale) }) : t('rx.willSetNone')}</p>
        </>
      )}
      <Chips title={t('rx.conditions')} items={read.conditions.map((c) => c.name)} onDrop={(n) => drop('conditions', n)} />
      {own.length > 0 && <p className="mt-1 px-1 text-[11.5px] leading-relaxed text-ink-muted">{t('rx.conditionsNote', { names: own.map((c) => c.name).join(', ') })}</p>}
      <Chips title={t('rx.complaints')} items={read.complaints} onDrop={(n) => drop('complaints', n)} />
      <Chips title={t('rx.readings')} items={read.readings.map((r) => `${t(`rx.r.${r.name}` as TKey)}: ${r.value}`)} onDrop={(n) => drop('readings', n)} />
      {asked.current !== dataUrl && (
        <button type="button" onClick={start} className="mt-2 px-1 text-[12px] font-bold text-brand-700 underline underline-offset-2">{t('rx.againCrop')}</button>
      )}
    </section>
  );
}

/** On the Free plan: what a paid one would do with these papers. */
export function PlanNote({ text }: { text: string }) {
  const { t } = useT();
  return (
    <div className="mb-2.5 flex items-center gap-3 rounded-xl border border-brand-500/40 bg-brand-500/[0.09] py-2 pl-3 pr-2">
      <p className="min-w-0 flex-1 text-[12px] leading-snug text-ink-soft">{text}</p>
      <Link to="/plans" className="inline-flex h-8 flex-none items-center rounded-lg bg-brand-600 px-3 text-[11.5px] font-bold text-white transition hover:bg-brand-700">{t('plans.see')}</Link>
    </div>
  );
}

/** Above the papers: her yes or no the first time, or why there is no list. `of` is prescriptions (rx) or test reports (rr). */
export function ReadingOffer({ of, status, onAllow }: { of: 'rx' | 'rr'; status: RxStatus; onAllow: () => Promise<void> }) {
  const { t } = useT();
  const DECLINED = `mc-${of}-declined`;
  const [declined, setDeclined] = useState(() => localStorage.getItem(DECLINED) === '1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const decline = (no: boolean) => { setDeclined(no); if (no) localStorage.setItem(DECLINED, '1'); else localStorage.removeItem(DECLINED); };

  if (status === 'plan') return <PlanNote text={t(`${of}.plan`)} />;
  if (status === 'limit') return <p className="mb-2 px-1 text-[12px] leading-relaxed text-ink-soft">{t(`${of}.limit`)}</p>;
  if (status !== 'consent') return null;
  if (declined) {
    return <button type="button" onClick={() => decline(false)} className="mb-2 px-1 text-left text-[12px] font-bold text-brand-700 underline underline-offset-2">{t(`${of}.askAgain`)}</button>;
  }
  return (
    <section aria-labelledby={`${of}-consent`} className="mb-2.5 rounded-2xl bg-white/85 p-3.5 ring-1 ring-brand-500/20">
      <h3 id={`${of}-consent`} className="text-[14px] font-extrabold text-ink">{t(`${of}.consent.title`)}</h3>
      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12.5px] leading-relaxed text-ink-soft marker:text-brand-600">
        <li>{t(`${of}.consent.1`)}</li>
        <li>{t(`${of}.consent.2`)}</li>
        <li>{t(`${of}.consent.3`)}</li>
      </ul>
      {error && <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-600">{t('rx.consent.error')}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy}
          onClick={() => { setBusy(true); setError(false); onAllow().catch(() => setError(true)).finally(() => setBusy(false)); }}
          className="h-10 rounded-xl bg-brand-600 px-4 text-[12.5px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">{t('rx.consent.yes')}</button>
        <button type="button" disabled={busy} onClick={() => decline(true)}
          className="h-10 rounded-xl px-3 text-[12.5px] font-bold text-ink-soft transition hover:bg-ink/[0.06]">{t(`${of}.consent.no`)}</button>
      </div>
    </section>
  );
}
