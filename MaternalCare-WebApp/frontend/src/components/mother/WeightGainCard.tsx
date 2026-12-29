import { useMemo } from 'react';
import { Info, Scale } from 'lucide-react';
import {
  Area, ComposedChart, Line, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { GlassCard } from '@/components/ui/GlassCard';
import { cn } from '@/lib/cn';
import type { WeightGain } from '@/data/records';
import { useT } from '@/i18n';

const RING = {
  'on-track': 'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25',
  below: 'bg-amber-500/12 text-amber-700 ring-amber-500/25',
  above: 'bg-amber-500/12 text-amber-700 ring-amber-500/25',
};
const YOU = '#3f66f0';
const USUAL = '#2fbf9b';
const tick = { fontSize: 11, fill: '#5b6478', fontWeight: 600 };

/**
 * Her weight through the pregnancy, on top of the usual range.
 *
 * There were two of these: a bar with a marker on it here, and a chart below
 * whose "min" and "max" were the totals for the whole pregnancy drawn flat
 * over today's dates. So the same mother read "a little over" in one and lay
 * under the minimum in the other. This is the one place now. The range grows
 * week by week, and she is inside the green or she is not.
 */
export function WeightGainCard({ data }: { data: WeightGain | null }) {
  const { t, lang } = useT();

  const rows = useMemo(() => {
    if (!data?.band) return [];
    const usual = data.band.map((b) => ({
      week: b.week,
      usual: [data.preWeightKg + b.low, data.preWeightKg + b.high].map((n) => Math.round(n * 10) / 10),
    }));
    const hers = [{ week: 0, kg: data.preWeightKg }, ...(data.weights ?? []).map((w) => ({ week: w.week, kg: w.kg }))];
    return [...usual, ...hers].sort((a, b) => a.week - b.week);
  }, [data]);

  if (!data) return null;

  const last = data.weights?.[data.weights.length - 1];
  const end = Math.max(40, Math.ceil(last?.week ?? 0));
  // even steps of 5 kg (10 when the span is wide), so the scale can be read
  const all = rows.flatMap((r) => ('usual' in r ? r.usual : [r.kg]));
  const step = Math.max(...all) - Math.min(...all) > 30 ? 10 : 5;
  const kgTicks: number[] = [];
  for (let n = Math.floor(Math.min(...all) / step) * step; all.length > 0 && n < Math.max(...all) + step; n += step) kgTicks.push(n);

  return (
    <GlassCard float className="p-5 sm:p-6">
      <div className="flex items-start gap-2.5">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-aqua-500/15 text-aqua-600">
          <Scale className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-ink">{t('vitals.gain')}</span>
            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold ring-1', RING[data.status])}>
              {t(`gain.status.${data.status}`)}
            </span>
          </div>
          <div className="text-[11.5px] text-ink-muted">{t('gain.since', { n: data.week })}</div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-3xl font-extrabold leading-none text-ink">
          {data.gainedKg >= 0 ? '+' : '−'}{Math.abs(data.gainedKg)}
        </span>
        <span className="text-[13px] font-bold text-ink-muted">{t('vitals.kg')}</span>
        <span className="text-[12px] font-semibold text-ink-muted">
          ({data.preWeightKg} → {data.currentWeightKg} {t('vitals.kg')})
        </span>
      </div>
      <p className="mt-2 text-[13px] font-semibold leading-relaxed text-ink">
        {t('gain.usual', { n: data.week, ...data.expected })}
      </p>
      <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-soft">
        {(lang === 'bn' && data.noteBn) || data.note}
      </p>

      {rows.length > 0 && (
        <div className="mt-4">
          <ResponsiveContainer width="100%" height={210}>
            <ComposedChart data={rows} margin={{ top: 8, right: 10, left: -4, bottom: 0 }}>
              <XAxis dataKey="week" type="number" domain={[0, end]} ticks={[0, 10, 20, 30, 40]}
                tickLine={false} axisLine={false} tick={tick} dy={6} />
              <YAxis tickLine={false} axisLine={false} tick={tick} width={34} allowDecimals={false}
                ticks={kgTicks} interval={0} domain={[kgTicks[0], kgTicks[kgTicks.length - 1]]} />
              <Tooltip content={<Tip />} cursor={{ stroke: 'rgba(63,102,240,0.3)', strokeDasharray: '4 4' }} />
              <Area dataKey="usual" type="monotone" connectNulls stroke="none" fill={USUAL} fillOpacity={0.28}
                activeDot={false} isAnimationActive={false} />
              <Line dataKey="kg" type="monotone" connectNulls stroke={YOU} strokeWidth={2.8} dot={false}
                activeDot={{ r: 4.5, strokeWidth: 2, stroke: '#fff' }} animationDuration={900} />
              {last && <ReferenceDot x={last.week} y={last.kg} r={5.5} fill={YOU} stroke="#fff" strokeWidth={2} />}
            </ComposedChart>
          </ResponsiveContainer>
          <div className="mt-0.5 text-center text-[11px] font-semibold text-ink-muted">{t('gain.axis')}</div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] font-semibold text-ink-soft">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-[3px] w-4 rounded-full" style={{ background: YOU }} />{t('gain.legendYou')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-4 rounded" style={{ background: USUAL, opacity: 0.4 }} />{t('gain.legendUsual')}
            </span>
          </div>
        </div>
      )}

      <div className="mt-3 flex items-start gap-1.5 rounded-2xl bg-white/55 px-3 py-2">
        <Info className="mt-[2px] h-3 w-3 flex-none text-ink-muted" />
        <p className="text-[11px] font-medium leading-relaxed text-ink-muted">
          {t(`gain.bmi.${data.category}`, { bmi: data.bmi, ...data.totalRange })}{' '}
          {t('gain.guidance')}
        </p>
      </div>
    </GlassCard>
  );
}

/** Under her finger: the week, her weight there, or the usual range. */
function Tip({ active, payload }: {
  active?: boolean;
  payload?: { payload: { week: number; kg?: number; usual?: number[] } }[];
}) {
  const { t } = useT();
  const at = payload?.[0]?.payload;
  if (!active || !at) return null;
  return (
    <div className="rounded-2xl border border-white/70 bg-white/90 px-3.5 py-2.5 text-xs font-semibold text-ink shadow-glass">
      <div className="mb-0.5 text-ink-muted">{t('gain.week', { n: Math.floor(at.week) })}</div>
      {at.kg !== undefined
        ? <>{t('gain.legendYou')}: {at.kg} {t('vitals.kg')}</>
        : at.usual && <>{t('gain.legendUsual')}: {at.usual[0]}–{at.usual[1]} {t('vitals.kg')}</>}
    </div>
  );
}
