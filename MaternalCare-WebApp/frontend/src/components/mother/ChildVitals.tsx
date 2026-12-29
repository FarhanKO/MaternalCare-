import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, Baby, Check, Droplets, Info, Loader2, Milk, Moon, Thermometer,
} from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { GlassCard } from '@/components/ui/GlassCard';
import { NumberField } from '@/components/ui/NumberField';
import { Reveal } from '@/components/ui/Reveal';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import type { ChildLogState } from '@/data/records';
import { useT, type TKey } from '@/i18n';
import { ACCEPT, CHILD_ASKED } from '@clinical';

/**
 * The child's half of the vitals screen.
 *
 * Shown only to a new mother or the parent of a young child, because those are
 * the two stages where half of what needs watching is not happening in her own
 * body. The mother's own readings stay exactly where they were above this —
 * the point is that both are asked, not that one replaces the other.
 *
 * The questions are the ones a paediatrician asks first: how many feeds, how
 * many wet nappies, roughly how long they slept, and a temperature if anything
 * seemed off. Nappies are the one people underestimate — it is how a parent
 * and a midwife tell whether a baby is getting enough milk, days before any
 * weight is lost.
 *
 * Every figure here is a row in `child_logs`. Nothing on this screen is a
 * fixture, and where nothing has been logged it says so rather than drawing a
 * line through invented points.
 */

const C = { mint: '#2fbf9b', aqua: '#22b8c4', brand: '#3f66f0', peach: '#fb7534' };

const MOOD_FACE: Record<string, string> = {
  Content: '🙂', Playful: '😄', Sleepy: '😴', Fussy: '😣', Unsettled: '😖',
};

/** What the child's moods are called; the stored word stays English. */
const moodKey = (m: string): TKey | null => (m in MOOD_FACE ? `childDay.mood.${m}` as TKey : null);

const axisTick = { fontSize: 11, fill: '#9aa3ba', fontWeight: 600 };

function Stepper({
  label, icon: Icon, value, unit, step = 1, max, onChange, tint,
}: {
  label: string;
  icon: typeof Milk;
  value: number | undefined;
  unit?: string;
  step?: number;
  max: number;
  onChange: (next: number) => void;
  tint: string;
}) {
  const { t } = useT();
  const current = value ?? 0;
  return (
    <div className="rounded-2xl border border-white/60 bg-white/60 p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-faint">
        <Icon className="h-3.5 w-3.5" style={{ color: tint }} /> {label}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <button
          onClick={() => onChange(Math.max(0, Math.round((current - step) * 10) / 10))}
          aria-label={t('childDay.less', { what: label })}
          className="grid h-8 w-8 flex-none place-items-center rounded-xl bg-ink/[0.05] text-lg font-bold text-ink-soft transition hover:bg-ink/10"
        >
          −
        </button>
        <div className="text-center">
          <span className="text-2xl font-extrabold tracking-tight text-ink">
            {value === undefined ? '—' : value}
          </span>
          {unit && <span className="block text-[11px] font-bold leading-none text-ink-faint sm:ml-0.5 sm:inline">{unit}</span>}
        </div>
        <button
          onClick={() => onChange(Math.min(max, Math.round((current + step) * 10) / 10))}
          aria-label={t('childDay.more', { what: label })}
          className="grid h-8 w-8 flex-none place-items-center rounded-xl bg-ink/[0.05] text-lg font-bold text-ink-soft transition hover:bg-ink/10"
        >
          +
        </button>
      </div>
    </div>
  );
}

/**
 * A temperature is typed, not counted up to. "+" from an empty box used to
 * save 30 °C, which is a reading of a child in danger that nobody took.
 */
function Temperature({ value, onSave }: { value: number | undefined; onSave: (n: number) => void }) {
  const { t } = useT();
  const [wrong, setWrong] = useState(false);
  return (
    <div className="rounded-2xl border border-white/60 bg-white/60 p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-faint">
        <Thermometer className="h-3.5 w-3.5" style={{ color: C.peach }} /> {t('childDay.temp')}
      </div>
      <div className="mt-2 flex items-center justify-center gap-1.5">
        <NumberField
          value={value}
          placeholder="—"
          aria-label={t('childDay.tempAria')}
          onDone={(v) => {
            const { min, max } = ACCEPT.temp_c;
            const bad = v !== undefined && (v < min || v > max);
            setWrong(bad);
            if (v !== undefined && !bad && v !== value) onSave(v);
          }}
          className="h-10 w-24 rounded-xl border border-white/70 bg-white/80 text-center text-2xl font-extrabold tabular-nums tracking-tight text-ink outline-none placeholder:text-ink-faint focus:border-brand-400"
        />
        <span className="text-[11px] font-bold text-ink-faint">°C</span>
      </div>
      {wrong && (
        <p className="mt-1.5 text-center text-[11px] font-semibold text-rose-600">
          {t('childDay.tempRange', { min: ACCEPT.temp_c.min, max: ACCEPT.temp_c.max })}
        </p>
      )}
    </div>
  );
}

export function ChildVitals({ stamp = 0, onToday }: {
  /** changes when another card has saved something about the child */
  stamp?: number;
  /** today's entry after each save made here */
  onToday?: (today: ChildLogState['today']) => void;
}) {
  const { t, lang } = useT();
  const [state, setState] = useState<ChildLogState | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'none' | 'offline'>('loading');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await api.getChildLog(lang));
      setStatus('ready');
    } catch (err) {
      setStatus(err instanceof Error && /no child/i.test(err.message) ? 'none' : 'offline');
    }
  }, [lang]);

  useEffect(() => { load(); }, [load, stamp]);

  /**
   * Writes through on every change, sending only the field that moved.
   * The model COALESCEs, so answering the nappies question in the morning and
   * the sleep question at night does not blank the first answer.
   */
  const put = async (patch: Record<string, number | string>) => {
    setSaving(true);
    // optimistic, so holding "+" feels like a counter and not a form
    setState((s) => (s ? { ...s, today: { ...s.today, ...patch } } : s));
    try {
      const r = await api.saveChildLog(patch, lang);
      setState((s) => (s ? { ...s, today: r.today, flags: r.flags } : s));
      onToday?.(r.today);
    } catch {
      load();
    } finally {
      setSaving(false);
    }
  };

  if (status === 'none') return null;

  if (status === 'loading' || status === 'offline' || !state) {
    return (
      <div className="mt-9">
        <GlassCard className="p-6">
          <p className="py-6 text-center text-[12px] font-semibold text-ink-faint">
            {t(status === 'loading' ? 'common.loading' : 'childDay.offline')}
          </p>
        </GlassCard>
      </div>
    );
  }

  const { child, today, history, summary, flags, moods } = state;
  const logged = history.filter((h) => h.feeds != null || h.wetNappies != null || h.sleepHours != null);
  const asks = (what: keyof typeof CHILD_ASKED) => child.ageMonths < CHILD_ASKED[what];

  return (
    <div className="mt-9">
      <Reveal className="mb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-extrabold tracking-tight text-ink">
            {t('childDay.title', { name: child.name })}
          </h2>
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-faint" />}
        </div>
        <p className="text-sm text-ink-muted">
          {t('childDay.sub')}
        </p>
      </Reveal>

      {/* anything the entry itself raises */}
      {flags.length > 0 && (
        <Reveal className="mb-4">
          <div className="space-y-2">
            {flags.map((f) => (
              <div
                key={f.text}
                className={cn(
                  'flex items-start gap-2.5 rounded-2xl px-4 py-3 ring-1',
                  f.level === 'urgent' ? 'bg-rose-500/10 ring-rose-500/25'
                    : f.level === 'warn' ? 'bg-amber-500/10 ring-amber-500/25'
                      : 'bg-ink/[0.04] ring-transparent',
                )}
              >
                <AlertTriangle className={cn('mt-0.5 h-4 w-4 flex-none',
                  f.level === 'urgent' ? 'text-rose-600' : 'text-amber-600')}
                />
                <span className="text-[12.5px] font-semibold leading-relaxed text-ink-soft">
                  {f.title && <b className="block text-ink">{f.title}</b>}
                  {f.text}
                </span>
              </div>
            ))}
          </div>
        </Reveal>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
        {/* today's answers */}
        <Reveal>
          <GlassCard className="h-full p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500/12 text-emerald-600">
                <Baby className="h-[18px] w-[18px]" />
              </span>
              <div>
                <div className="text-sm font-bold text-ink">{t('childDay.today')}</div>
                <div className="text-xs text-ink-muted">{t('childDay.todaySub')}</div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {asks('feeds') && <Stepper
                label={t('childDay.feeds')} icon={Milk} tint={C.mint} max={30}
                value={today.feeds}
                onChange={(n) => put({ feeds: n })}
              />}
              {asks('wetNappies') && <Stepper
                label={t('childDay.nappies')} icon={Droplets} tint={C.aqua} max={30}
                value={today.wetNappies}
                onChange={(n) => put({ wetNappies: n })}
              />}
              <Stepper
                label={t('childDay.sleep')} icon={Moon} tint={C.brand} unit={t('vitals.hours')} step={0.5} max={24}
                value={today.sleepHours}
                onChange={(n) => put({ sleepHours: n })}
              />
              <Temperature value={today.tempC} onSave={(n) => put({ tempC: n })} />
            </div>

            <div className="mt-4">
              <div className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">
                {t('childDay.seem')}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {moods.map((m) => (
                  <button
                    key={m}
                    onClick={() => put({ mood: m })}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-bold ring-1 transition',
                      today.mood === m
                        ? 'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25'
                        : 'bg-white/60 text-ink-muted ring-transparent hover:text-ink',
                    )}
                  >
                    <span aria-hidden>{MOOD_FACE[m] ?? '🙂'}</span> {moodKey(m) ? t(moodKey(m)!) : m}
                  </button>
                ))}
              </div>
            </div>

            {/* the reassurance that belongs next to a nappy count */}
            {asks('wetNappies') && <p className="mt-4 flex items-start gap-1.5 rounded-xl bg-ink/[0.04] px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
              <Info className="mt-0.5 h-3.5 w-3.5 flex-none" />
              {t('childDay.nappyNote')}
            </p>}
          </GlassCard>
        </Reveal>

        {/* the last fortnight */}
        <Reveal>
          <GlassCard className="h-full p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-ink">{t('childDay.fortnight')}</div>
                <div className="text-xs text-ink-muted">
                  {summary.days > 0
                    ? t('childDay.days', { n: summary.days })
                    : t('childDay.nothing')}
                </div>
              </div>
              {summary.commonMood && (
                <span className="rounded-full bg-white/70 px-2.5 py-1 text-[11px] font-bold text-ink-soft">
                  {t('childDay.mostly', { mood: (moodKey(summary.commonMood) ? t(moodKey(summary.commonMood)!) : summary.commonMood).toLowerCase() })}
                </span>
              )}
            </div>

            {logged.length === 0 ? (
              <div className="mt-4 grid h-[260px] place-items-center rounded-2xl border border-dashed border-ink/12 px-4 text-center">
                <div>
                  <div className="text-[13px] font-bold text-ink-soft">{t('childDay.none')}</div>
                  <div className="mt-0.5 text-[11px] text-ink-faint">
                    {t('childDay.noneSub')}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 flex gap-4">
                  {[
                    ...(asks('feeds') ? [{ n: summary.avgFeeds, l: t('childDay.avgFeeds') }] : []),
                    ...(asks('wetNappies') ? [{ n: summary.avgNappies, l: t('childDay.avgNappies') }] : []),
                    { n: summary.avgSleepHours, l: t('childDay.avgSleep') },
                  ].map((s) => (
                    <div key={s.l}>
                      <div className="text-xl font-extrabold text-ink">{s.n ?? '—'}</div>
                      <div className="text-[10px] font-bold uppercase tracking-wide text-ink-faint">
                        {s.l}
                      </div>
                    </div>
                  ))}
                </div>

                {asks('wetNappies') && <div className="mt-4">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">
                    {t('childDay.chart')}
                  </div>
                  <ResponsiveContainer width="100%" height={150}>
                    <BarChart data={logged} margin={{ top: 8, right: 6, left: -4, bottom: 0 }}>
                      <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(8)}
                        tickLine={false} axisLine={false} tick={axisTick} dy={6} />
                      <YAxis tickLine={false} axisLine={false} tick={axisTick} width={26} />
                      <Tooltip />
                      {asks('feeds') && <Bar dataKey="feeds" name={t('childDay.feeds')} fill={C.mint} radius={[5, 5, 0, 0]} barSize={9} />}
                      <Bar dataKey="wetNappies" name={t('childDay.nappies')} fill={C.aqua} radius={[5, 5, 0, 0]} barSize={9} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>}

                <div className="mt-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">
                    {t('childDay.sleep')}
                  </div>
                  <ResponsiveContainer width="100%" height={110}>
                    <AreaChart data={logged} margin={{ top: 8, right: 6, left: -4, bottom: 0 }}>
                      <defs>
                        <linearGradient id="childSleep" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={C.brand} stopOpacity={0.28} />
                          <stop offset="100%" stopColor={C.brand} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(8)}
                        tickLine={false} axisLine={false} tick={axisTick} dy={6} />
                      <YAxis tickLine={false} axisLine={false} tick={axisTick} width={26} />
                      <Tooltip />
                      <Area type="monotone" dataKey="sleepHours" name={t('childDay.hours')}
                        stroke={C.brand} strokeWidth={2.4} fill="url(#childSleep)"
                        dot={{ r: 2.5, fill: C.brand }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </GlassCard>
        </Reveal>
      </div>

      <p className="mt-3 flex items-start gap-1.5 text-[10.5px] font-medium leading-relaxed text-ink-faint">
        <Check className="mt-0.5 h-3 w-3 flex-none" />
        {t('childDay.stored', { name: child.name })}
      </p>
    </div>
  );
}
