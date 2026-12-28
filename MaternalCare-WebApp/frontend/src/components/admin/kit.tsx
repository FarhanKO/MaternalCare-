/**
 * The pieces every admin section is made of: figures, charts, tables, and the
 * period they are about.
 *
 * Colours follow the thing, not its place in a list: Care is blue and Care
 * Plus is red everywhere. Every chart can be read as a table and saved.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, BarChart3, Download, Table2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { AdminPair, AdminPeriod, AdminRange } from '@/lib/api';

export const COLOR = { blue: '#3f66f0', red: '#e11d48', teal: '#0f97a6', orange: '#ea5c1d' };
export const PLAN_NAME: Record<string, string> = { free: 'Free', care: 'Care', 'care-plus': 'Care Plus' };

/* --------------------------------------------------------------- writing */

export const num = (n: number) => Math.round(n).toLocaleString('en-US');
export const taka = (n: number) => `৳${num(n)}`;
export const usd = (n: number) => `$${n.toFixed(n > 0 && n < 1 ? 3 : 2)}`;
export const percent = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : '–');
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** A server day ('2026-12-28') is a date, not a moment: no time zone may move it. */
const asDate = (day: string) => new Date(day.length === 10 ? `${day}T00:00:00` : day);
export const day = (iso: string | null) => (iso ? asDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
const short = (iso: string) => asDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const month = (iso: string) => asDate(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

/** "5 min ago", "yesterday", "12 Dec 2026" */
export function ago(iso: string | null) {
  if (!iso) return 'never';
  const minutes = Math.floor((Date.now() - asDate(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (60 * 24));
  if (days < 7) return days === 1 ? 'yesterday' : `${days} days ago`;
  return day(iso);
}
/** 0.4 → "24 min", 5.2 → "5.2 h", 60 → "2.5 days" */
export function hours(h: number | null) {
  if (h === null) return '–';
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h < 10 ? Math.round(h * 10) / 10 : Math.round(h)} h`;
  return `${Math.round((h / 24) * 10) / 10} days`;
}

const RANGES: { key: AdminRange; label: string }[] = [
  { key: '7d', label: '7 days' }, { key: '30d', label: '30 days' }, { key: '90d', label: '3 months' }, { key: '12m', label: '12 months' },
];

/* --------------------------------------------------------------- loading */

/** Loads, and keeps what is on screen while the next period loads. */
export function useAdminData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const turn = useRef(0);
  const reload = useCallback(() => {
    turn.current += 1;
    const mine = turn.current;
    setBusy(true);
    load()
      .then((d) => { if (mine === turn.current) { setData(d); setError(null); } })
      .catch((err) => { if (mine === turn.current) setError(err instanceof Error ? err.message : 'Could not load this'); })
      .finally(() => { if (mine === turn.current) setBusy(false); });
  }, [load]);
  useEffect(() => { reload(); return () => { turn.current += 1; }; }, [reload]);
  return { data, error, busy, reload, setData };
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-2xl bg-rose-500/10 px-3.5 py-2.5 ring-1 ring-rose-500/25">
      <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-rose-600" />
      <span className="text-[13px] font-semibold text-ink-soft">{children}</span>
    </div>
  );
}

/** Error, first load, or the section itself, dimmed while a new period loads. */
export function Loaded<T>({ state, children }: { state: { data: T | null; error: string | null; busy: boolean }; children: (data: T) => ReactNode }) {
  return (
    <div className="space-y-4">
      {state.error && <Problem>{state.error}</Problem>}
      {!state.data && !state.error && (
        <div aria-label="Loading" role="status" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 rounded-3xl bg-white/60 ring-1 ring-ink/[0.06] motion-safe:animate-pulse" />)}
        </div>
      )}
      {state.data && <div aria-busy={state.busy} className={cn('space-y-4 transition-opacity duration-200', state.busy && 'opacity-60')}>{children(state.data)}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- period */

export interface Filters { range: AdminRange; demo: boolean }

export function FilterRow({ value, onChange, demoAccounts, withDemo = true }: { value: Filters; onChange: (f: Filters) => void; demoAccounts?: number; withDemo?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div role="group" aria-label="Period" className="flex rounded-full bg-white/70 p-1 ring-1 ring-ink/[0.08]">
        {RANGES.map((r) => (
          <button key={r.key} aria-pressed={value.range === r.key} onClick={() => onChange({ ...value, range: r.key })}
            className={cn('whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors sm:px-3.5',
              value.range === r.key ? 'bg-brand-600 text-white' : 'text-ink-soft hover:text-ink')}>
            {r.label}
          </button>
        ))}
      </div>
      {withDemo && (
        <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-ink-soft">
          <input type="checkbox" checked={value.demo} onChange={(e) => onChange({ ...value, demo: e.target.checked })} className="h-4 w-4 rounded accent-brand-600" />
          Count demo accounts{demoAccounts ? ` (${demoAccounts})` : ''}
        </label>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- figures */

export function Panel({ title, sub, action, children, className }: { title?: string; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('min-w-0 rounded-3xl bg-white/75 p-5 shadow-soft ring-1 ring-ink/[0.06]', className)}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-bold text-ink">{title}</h2>}
            {sub && <p className="mt-0.5 text-[12.5px] text-ink-muted">{sub}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const SPAN: Record<AdminRange, string> = { '7d': 'the 7 days before', '30d': 'the 30 days before', '90d': 'the 3 months before', '12m': 'the year before' };

/**
 * How it changed. Below ten a percentage says more than is known ("+200%" for
 * one more person), so small numbers show the plain difference.
 */
function Change({ pair, range, up = 'good', write = num }: { pair: AdminPair; range: AdminRange; up?: 'good' | 'bad' | 'plain'; write?: (n: number) => string }) {
  const diff = pair.now - pair.before;
  if (!pair.now && !pair.before) return <span className="text-ink-muted">None before either</span>;
  if (!pair.before) return <span className="text-ink-muted">Up from 0 in {SPAN[range]}</span>;
  if (!diff) return <span className="text-ink-muted">Same as {SPAN[range]}</span>;
  const text = pair.before >= 10 ? `${diff > 0 ? '+' : '−'}${Math.round((Math.abs(diff) / pair.before) * 100)}%` : `${diff > 0 ? '+' : '−'}${write(Math.abs(diff))}`;
  const good = up === 'plain' ? null : (diff > 0) === (up === 'good');
  return (
    <span className="text-ink-muted">
      <span className={cn('font-bold', good === null ? 'text-ink-soft' : good ? 'text-emerald-700' : 'text-rose-700')}>{diff > 0 ? '▲' : '▼'} {text}</span> on {SPAN[range]}
    </span>
  );
}

export function Stat({ label, value, note, pair, range, up, write, onClick }: {
  label: string; value: string; note?: ReactNode; pair?: AdminPair; range?: AdminRange; up?: 'good' | 'bad' | 'plain'; write?: (n: number) => string; onClick?: () => void;
}) {
  const inner = (
    <>
      <span className="block text-[13px] font-semibold text-ink-muted">{label}</span>
      <span className="mt-1.5 block text-[23px] font-extrabold leading-none tracking-tight text-ink sm:text-[28px]">{value}</span>
      <span className="mt-2.5 block text-[12.5px] leading-snug text-ink-muted">{pair && range ? <Change pair={pair} range={range} up={up} write={write} /> : note}</span>
      {pair && note && <span className="mt-1 block text-[12.5px] leading-snug text-ink-muted">{note}</span>}
    </>
  );
  const look = 'min-w-0 rounded-3xl bg-white/75 p-4 text-left sm:p-5 shadow-soft ring-1 ring-ink/[0.06]';
  return onClick
    ? <button onClick={onClick} className={cn(look, 'flex flex-col items-start justify-start transition-shadow hover:ring-brand-500/40')}>{inner}</button>
    : <div className={look}>{inner}</div>;
}

export const Stats = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{children}</div>;
export const Pair = ({ children }: { children: ReactNode }) => <div className="grid gap-4 lg:grid-cols-2">{children}</div>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-[13px] text-ink-muted">{children}</p>;

/* ---------------------------------------------------------------- tables */

export interface Column<R> { label: string; get: (r: R) => string | number | null; show?: (r: R) => ReactNode; right?: boolean }

export function DataTable<R>({ columns, rows, empty = 'Nothing in this period.' }: { columns: Column<R>[]; rows: R[]; empty?: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-ink/10">
            {columns.map((c) => <th key={c.label} scope="col" className={cn('whitespace-nowrap py-2 pr-4 text-left text-[12px] font-semibold text-ink-muted last:pr-0', c.right && 'text-right')}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-ink/[0.05] last:border-0">
              {columns.map((c, n) => <td key={c.label} className={cn('py-2.5 pr-4 align-top text-ink-soft last:pr-0', n === 0 && 'min-w-[8.5rem]', c.right && 'whitespace-nowrap text-right tabular-nums')}>{c.show ? c.show(r) : c.get(r) ?? '–'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A cell that starts like a formula would run in Excel, so it is quoted. */
const cell = (v: string | number | null) => {
  const s = String(v ?? '');
  return `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
export function saveCsv<R>(name: string, columns: Column<R>[], rows: R[]) {
  const text = [columns.map((c) => cell(c.label)), ...rows.map((r) => columns.map((c) => cell(c.get(r))))].map((l) => l.join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\ufeff${text}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const tool = 'inline-flex h-8 flex-none items-center gap-1.5 rounded-xl px-2.5 text-[12.5px] font-semibold text-ink-muted transition-colors hover:bg-ink/[0.05] hover:text-ink';
export function SaveButton(props: { onClick: () => void }) {
  return <button {...props} className={tool}><Download className="h-3.5 w-3.5" /> CSV</button>;
}

/** A table with its own title and a way to save it. */
export function TablePanel<R>({ title, sub, name, columns, rows, empty, className }: { title: string; sub?: ReactNode; name: string; columns: Column<R>[]; rows: R[]; empty?: string; className?: string }) {
  return (
    <Panel title={title} sub={sub} className={className} action={rows.length > 0 && <SaveButton onClick={() => saveCsv(name, columns, rows)} />}>
      <DataTable columns={columns} rows={rows} empty={empty} />
    </Panel>
  );
}

/* ---------------------------------------------------------------- charts */

export interface Series { key: string; label: string; color: string }
type Point = { start: string; end: string } & Record<string, string | number>;

const tickOf = (unit: AdminPeriod['unit'], start: string) => (unit === 'month' ? asDate(start).toLocaleDateString('en-GB', { month: 'short' }) : short(start));
const spanOf = (unit: AdminPeriod['unit'], p: Point) => (unit === 'month' ? month(p.start) : unit === 'week' ? `${short(p.start)} to ${short(p.end)}` : day(p.start));
const axis = { fontSize: 11.5, fill: '#6b7590', fontWeight: 500 };
/** 0 and up in steps of 1, 2 or 5 (times ten, a hundred...): 0 10 20 30, not 0 9 18 27. */
function ticksTo(top: number) {
  const rough = Math.max(1, top / 4);
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((k) => k * size).find((s) => s >= rough)!;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step);
}
const compact = (n: number) => (n >= 10000 ? `${Math.round(n / 100) / 10}K` : num(n));

function Tip({ active, payload, unit, series, write }: any) {
  const p = payload?.[0]?.payload as Point | undefined;
  if (!active || !p) return null;
  return (
    <div className="rounded-2xl bg-white px-3.5 py-2.5 text-[12.5px] shadow-glass ring-1 ring-ink/[0.08]">
      <div className="mb-1 text-ink-muted">{spanOf(unit, p)}</div>
      {series.map((s: Series) => (
        <div key={s.key} className="flex items-center gap-2 text-ink-soft">
          <span className="h-2 w-2 flex-none rounded-full" style={{ background: s.color }} />
          <b className="text-ink">{write(Number(p[s.key]))}</b> {s.label}
        </div>
      ))}
    </div>
  );
}

/** One piece of a column: a 2px gap below the next piece, and a round top on the last. */
function Piece({ x, y, width, height, fill, payload, above }: any) {
  if (!height || height < 0) return null;
  const topmost = !above.some((k: string) => Number(payload[k]) > 0);
  const h = topmost ? height : Math.max(1, height - 2);
  const top = topmost ? y : y + 2;
  const r = topmost ? Math.min(4, h, width / 2) : 0;
  return <path fill={fill} d={`M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + width - r} Q${x + width},${top} ${x + width},${top + r} V${top + h} Z`} />;
}

/**
 * Columns for things that add up (money, visits), a line for how many people
 * were there. Same frame, same hover, and a table behind the button.
 */
export function ChartPanel({ title, sub, period, points, series, form = 'columns', write = num, height = 220, className }: {
  title: string; sub?: ReactNode; period: AdminPeriod; points: Point[]; series: Series[]; form?: 'columns' | 'line'; write?: (n: number) => string; height?: number; className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const id = useId().replace(/:/g, '');
  const columns: Column<Point>[] = [
    { label: period.unit === 'month' ? 'Month' : period.unit === 'week' ? 'Week' : 'Day', get: (p) => spanOf(period.unit, p) },
    ...series.map((s) => ({ label: s.label, get: (p: Point) => Number(p[s.key]), show: (p: Point) => write(Number(p[s.key])), right: true })),
  ];
  const any = points.some((p) => series.some((s) => Number(p[s.key]) > 0));
  const top = Math.max(...points.map((p) => series.reduce((t, s) => t + Number(p[s.key]), 0)));
  const ticks = ticksTo(top);
  const common = { data: points, margin: { top: 8, right: 8, left: 0, bottom: 0 } };
  const frame = (
    <>
      <CartesianGrid vertical={false} stroke="#0d1526" strokeOpacity={0.07} />
      <XAxis dataKey="start" tickFormatter={(d) => tickOf(period.unit, d)} tickLine={false} axisLine={{ stroke: '#0d1526', strokeOpacity: 0.15 }} tick={axis} dy={6} minTickGap={18} interval="preserveStartEnd" />
      <YAxis tickFormatter={(n) => compact(n)} tickLine={false} axisLine={false} tick={axis} width={top >= 1000 ? 46 : 30} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} interval={0} />
    </>
  );
  return (
    <Panel title={title} sub={sub} className={className} action={any && (
      <div className="-mr-1.5 -mt-1 flex">
        <button className={tool} onClick={() => setAsTable((t) => !t)}>{asTable ? <><BarChart3 className="h-3.5 w-3.5" /> Chart</> : <><Table2 className="h-3.5 w-3.5" /> Table</>}</button>
        <SaveButton onClick={() => saveCsv(title.toLowerCase().replace(/[^a-z]+/g, '-'), columns, points)} />
      </div>
    )}>
      {series.length > 1 && any && !asTable && (
        <ul className="-mt-1 mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-soft">
          {series.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}</li>)}
        </ul>
      )}
      {!any ? <Empty>Nothing in this period yet.</Empty> : asTable ? <div className="max-h-72 overflow-y-auto"><DataTable columns={columns} rows={points} /></div> : (
        <div role="img" aria-label={`${title}. ${series.map((s) => `${s.label}: ${write(points.reduce((t, p) => Math.max(t, Number(p[s.key])), 0))} at most`).join('. ')}. The Table button lists every value.`}>
          <ResponsiveContainer width="100%" height={height}>
            {form === 'line' ? (
              <AreaChart {...common}>
                {frame}
                <Tooltip content={<Tip unit={period.unit} series={series} write={write} />} cursor={{ stroke: '#0d1526', strokeOpacity: 0.25 }} />
                {series.map((s) => (
                  <Area key={`${id}${s.key}`} type="linear" dataKey={s.key} stroke={s.color} strokeWidth={2} strokeLinejoin="round" fill={s.color} fillOpacity={0.1} dot={false} activeDot={{ r: 4.5, strokeWidth: 2, stroke: '#fff' }} isAnimationActive={false} />
                ))}
              </AreaChart>
            ) : (
              <BarChart {...common} barCategoryGap="28%">
                {frame}
                <Tooltip content={<Tip unit={period.unit} series={series} write={write} />} cursor={{ fill: '#0d1526', fillOpacity: 0.04 }} />
                {series.map((s, i) => (
                  <Bar key={`${id}${s.key}`} dataKey={s.key} stackId="all" fill={s.color} maxBarSize={24} isAnimationActive={false} shape={<Piece above={series.slice(i + 1).map((x) => x.key)} />} />
                ))}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

/** Ranked bars in one colour: the length is the number, the words say what it is. */
export function Bars({ rows, of, write = num, empty = 'Nothing in this period yet.', color = COLOR.blue }: {
  rows: { label: string; n: number; note?: string }[]; of?: number; write?: (n: number) => string; empty?: string; color?: string;
}) {
  const top = of ?? Math.max(0, ...rows.map((r) => r.n));
  if (!rows.length || !top) return <Empty>{empty}</Empty>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={`${r.label}|${r.note ?? ''}`} title={`${r.label}: ${write(r.n)}${r.note ? `, ${r.note}` : ''}`}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 text-ink-soft">{r.label}{r.note && <span className="text-ink-muted"> · {r.note}</span>}</span>
            <span className="flex-none font-bold tabular-nums text-ink">{write(r.n)}</span>
          </div>
          <div className="mt-1.5 h-2 rounded-r-full bg-ink/[0.05]">
            <div className="h-full rounded-r-full" style={{ width: `${Math.max(r.n ? 1 : 0, Math.min(100, (r.n / top) * 100))}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const STATUS: Record<string, string> = {
  good: 'bg-emerald-500/10 text-emerald-800', warn: 'bg-amber-500/15 text-amber-900', bad: 'bg-rose-500/10 text-rose-800', plain: 'bg-ink/[0.06] text-ink-soft', care: 'bg-brand-500/10 text-brand-700', plus: 'bg-rose-500/10 text-rose-800',
};
export function Tag({ tone = 'plain', children }: { tone?: keyof typeof STATUS; children: ReactNode }) {
  return <span className={cn('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', STATUS[tone])}>{children}</span>;
}
export const PlanTag = ({ plan }: { plan: string | null }) => (plan && plan !== 'free' ? <Tag tone={plan === 'care' ? 'care' : 'plus'}>{PLAN_NAME[plan]}</Tag> : <span className="text-ink-muted">Free</span>);
