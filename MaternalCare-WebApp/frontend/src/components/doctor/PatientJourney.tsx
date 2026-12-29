import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity, AlertTriangle, Baby, ChevronDown, FileText, HeartPulse, Loader2, NotebookPen, Phone,
  Pill, Siren, Smile, Stethoscope, Syringe, Video, X, type LucideIcon,
} from 'lucide-react';
import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { StartCallButton } from '@/components/call/StartCallButton';
import { DocumentViewer } from '@/components/mother/DocumentViewer';
import { FileImage } from '@/components/ui/FileImage';
import { ReportButton } from '@/components/ui/ReportButton';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { DOC_META, prettyTime, type CareDocument } from '@/data/care';
import {
  RISK_META, ageLine, joinParts, stageLine, type Patient, type TimelineDay, type TimelineOverview,
  type TimelineShow,
} from '@/data/doctor';
import { INTENSITIES, INTENSITY_LABEL, type Intensity } from '@/data/symptoms';
import { inEnglish } from '@/i18n/translate';

/** Two sides write on the road, and anything outside a safe range is marked. */
const TONE = {
  patient: { fill: '#3f66f0', label: 'From the patient' },
  clinic: { fill: '#ea5c1d', label: 'From the clinic' },
  alert: { fill: '#c81e3a', label: 'Needs attention' },
} as const;
type Tone = keyof typeof TONE;

/** One hue, light to dark: how strong a symptom was. Always written out as well. */
const STRENGTH: Record<Intensity, string> = {
  mild: '#ffb48a', mid: '#fb7534', high: '#d94f14', severe: '#9a3412',
};

const FILTERS: { key: TimelineShow; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'symptoms', label: 'Symptoms' },
  { key: 'files', label: 'Images and files' },
  { key: 'readings', label: 'Readings' },
  { key: 'care', label: 'Visits and care' },
];

const local = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const dayGap = (newer: string, older: string) => Math.round((local(newer).getTime() - local(older).getTime()) / 86400000);
const shortDate = (iso: string) => local(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const monthOf = (iso: string) => local(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function agoLine(iso: string) {
  const now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - local(iso).getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}

/** What the marker on the road shows for a day: the thing that mattered most. */
function markerOf(d: TimelineDay): { icon: LucideIcon; tone: Tone } {
  if (d.sos?.length) return { icon: Siren, tone: 'alert' };
  if (d.readings?.some((r) => r.outside.length)) return { icon: HeartPulse, tone: 'alert' };
  if (d.symptoms?.some((s) => s.intensity === 'severe')) return { icon: Activity, tone: 'alert' };
  if (d.calls?.length) return { icon: d.calls[0].kind === 'audio' ? Phone : Video, tone: 'clinic' };
  if (d.visits?.length) return { icon: Stethoscope, tone: 'clinic' };
  if (d.files?.length || d.photos?.length) {
    const hers = d.files?.some((f) => f.uploadedBy === 'mother') || d.photos?.some((p) => p.from === 'mother');
    return { icon: FileText, tone: hers ? 'patient' : 'clinic' };
  }
  if (d.care?.length) return { icon: Pill, tone: 'clinic' };
  if (d.vaccines?.length) return { icon: Syringe, tone: 'clinic' };
  if (d.symptoms?.length) return { icon: Activity, tone: 'patient' };
  if (d.readings?.length) return { icon: HeartPulse, tone: 'patient' };
  if (d.childLogs?.length || d.growth?.length || d.milestones?.length) return { icon: Baby, tone: 'patient' };
  return { icon: Smile, tone: 'patient' };
}

/* ------------------------------------------------------- the summary side */

function Pressure({ data }: { data: TimelineOverview['bloodPressure'] }) {
  if (data.length < 2) return null;
  const last = data[data.length - 1];
  // in thirties, from below the lowest reading to above the highest
  const low = Math.floor(Math.min(60, ...data.map((d) => d.diastolic)) / 30) * 30;
  const high = Math.ceil(Math.max(150, ...data.map((d) => d.systolic)) / 30) * 30;
  const ticks = Array.from({ length: (high - low) / 30 + 1 }, (_, i) => low + i * 30);
  return (
    <section>
      <h3 className="text-sm font-bold text-ink">Blood pressure</h3>
      <div className="mt-1 flex flex-wrap gap-x-4 text-[12.5px] text-ink-soft">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-[#3352d4]" />Systolic, last {last.systolic}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-[#0f97a6]" />Diastolic, last {last.diastolic}</span>
      </div>
      <div className="mt-2 h-40">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#0d1526" strokeOpacity={0.07} />
            <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} minTickGap={36} tick={{ fontSize: 11, fill: '#6b7590' }} />
            <YAxis domain={[ticks[0], ticks[ticks.length - 1]]} ticks={ticks}
              tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#6b7590' }} />
            <ReferenceLine y={140} stroke="#c81e3a" strokeOpacity={0.55} strokeDasharray="4 4" />
            <ReferenceLine y={90} stroke="#c81e3a" strokeOpacity={0.55} strokeDasharray="4 4" />
            <Tooltip content={({ active, payload }) => {
              const p = active && (payload?.[0]?.payload as TimelineOverview['bloodPressure'][number] | undefined);
              return p ? (
                <div className="rounded-xl bg-white px-3 py-2 text-[12.5px] shadow-soft ring-1 ring-ink/10">
                  <div className="font-bold text-ink">{p.systolic}/{p.diastolic} mmHg</div>
                  <div className="text-ink-muted">{shortDate(p.date)}</div>
                </div>
              ) : null;
            }} />
            <Line type="monotone" dataKey="systolic" stroke="#3352d4" strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
            <Line type="monotone" dataKey="diastolic" stroke="#0f97a6" strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-[12px] text-ink-muted">Dashed lines: 140 and 90, the upper limits.</p>
    </section>
  );
}

function Summary({ patient, overview }: { patient: Patient; overview: TimelineOverview | null }) {
  const most = overview?.symptoms[0]?.days ?? 1;
  // some conditions are also a line of her history, which says more
  const conditions = patient.conditions.filter((c) => !patient.history.some((h) => h.label === c));
  return (
    <div className="space-y-7">
      {overview && (
        <dl className="space-y-1.5 text-[13.5px]">
          {[
            ['Record starts', overview.since ? local(overview.since).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'No entries yet'],
            ['Days with symptoms', overview.counts.symptomDays],
            ['Images and files', overview.counts.files],
            ['Visits', overview.counts.visits],
            ['Calls with you', overview.counts.calls],
            ['Next visit', patient.nextVisit],
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="text-right font-bold tabular-nums text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {overview && <Pressure data={overview.bloodPressure} />}

      {overview && overview.symptoms.length > 0 && (
        <section>
          <h3 className="text-sm font-bold text-ink">Most frequent symptoms</h3>
          <ul className="mt-2.5 space-y-2.5">
            {overview.symptoms.map((s) => (
              <li key={s.name}>
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="min-w-0 truncate font-semibold text-ink">{s.name}</span>
                  <span className="flex-none text-ink-muted">{plural(s.days, 'day')}, worst {INTENSITY_LABEL[s.worst].toLowerCase()}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-ink/[0.07]">
                  <div className="h-full rounded-full" style={{ width: `${(s.days / most) * 100}%`, background: STRENGTH[s.worst] }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(conditions.length > 0 || patient.history.length > 0) && (
        <section>
          <h3 className="text-sm font-bold text-ink">Background</h3>
          {conditions.length > 0 && <p className="mt-1.5 text-[13.5px] text-ink-soft">{conditions.join(', ')}</p>}
          <dl className="mt-2 space-y-1.5 text-[13px]">
            {patient.history.map((h) => (
              <div key={h.id} className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-muted">{h.label}</dt>
                <dd className={cn('text-right font-semibold', h.tone === 'warn' ? 'text-amber-800' : 'text-ink')}>{h.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}

/* --------------------------------------------------------- one day's card */

function Part({ icon: Icon, title, tone, children }: { icon: LucideIcon; title: string; tone: Tone; children: ReactNode }) {
  return (
    <section className="flex gap-3">
      <Icon className="mt-0.5 h-4 w-4 flex-none" style={{ color: TONE[tone].fill }} aria-hidden />
      <div className="min-w-0 flex-1">
        <h4 className="text-[12.5px] font-semibold text-ink-muted">{title}</h4>
        <div className="mt-1 text-[14px] leading-relaxed text-ink">{children}</div>
      </div>
    </section>
  );
}

function Strength({ level }: { level: Intensity }) {
  const n = INTENSITIES.indexOf(level);
  return (
    <span className="inline-flex flex-none items-center gap-2 text-[12.5px] font-semibold text-ink-soft">
      <span className="flex gap-0.5" aria-hidden>
        {INTENSITIES.map((k, i) => (
          <span key={k} className="h-2 w-3.5 rounded-sm" style={{ background: i <= n ? STRENGTH[level] : 'rgba(13,21,38,0.09)' }} />
        ))}
      </span>
      <span className="w-12">{INTENSITY_LABEL[level]}</span>
    </span>
  );
}

function Value({ label, value, unit, out }: { label: string; value: ReactNode; unit?: string; out?: boolean }) {
  return (
    <div className={cn('rounded-xl px-3 py-1.5', out ? 'bg-rose-500/10' : 'bg-ink/[0.04]')}>
      <div className={cn('text-[12px]', out ? 'font-semibold text-rose-800' : 'text-ink-muted')}>{label}{out ? ', out of range' : ''}</div>
      <div className="text-[14.5px] font-bold tabular-nums text-ink">{value}{unit && <span className="ml-1 text-[12px] font-semibold text-ink-muted">{unit}</span>}</div>
    </div>
  );
}

const has = (v: unknown) => v !== null && v !== undefined && v !== '';

function DayCard({ day, onFile, onPhoto }: {
  day: TimelineDay;
  onFile: (d: CareDocument) => void;
  onPhoto: (url: string) => void;
}) {
  const files = day.files ?? [];
  const photos = day.photos ?? [];
  const kids = [...new Set([...(day.childLogs ?? []), ...(day.growth ?? []), ...(day.milestones ?? [])].map((c) => c.child))];

  return (
    <div className="space-y-4 rounded-3xl bg-white p-5 shadow-soft">
      {day.sos?.map((s) => (
        <Part key={s.at} icon={Siren} title="Emergency alert" tone="alert">
          <span className="font-bold">SOS sent at {clock(s.at)}</span>, {s.status === 'active' ? 'still open' : s.status === 'safe' ? 'closed as safe' : 'cancelled'}
        </Part>
      ))}

      {day.symptoms && (
        <Part icon={Activity} title="Symptoms" tone="patient">
          <ul className="space-y-1.5">
            {day.symptoms.map((s) => (
              <li key={`${s.child ?? ''}${s.name}`} className="flex flex-wrap items-center justify-between gap-x-3">
                <span className="font-semibold">
                  {s.name}
                  {s.child && <span className="font-normal text-ink-muted"> ({s.child})</span>}
                  {s.dayNumber > 1 && <span className="ml-1.5 text-[12.5px] font-normal text-ink-muted">day {s.dayNumber}</span>}
                </span>
                <Strength level={s.intensity} />
              </li>
            ))}
          </ul>
        </Part>
      )}

      {day.readings && (
        <Part icon={HeartPulse} title="Readings" tone="patient">
          {day.readings.map((r, i) => (
            <div key={i} className="mt-1.5 flex flex-wrap gap-1.5">
              {has(r.systolic) && has(r.diastolic) && (
                <Value label="Blood pressure" value={`${r.systolic}/${r.diastolic}`} unit="mmHg" out={r.outside.includes('systolic') || r.outside.includes('diastolic')} />
              )}
              {has(r.sugar) && <Value label="Glucose" value={r.sugar} unit="mg/dL" out={r.outside.includes('sugar')} />}
              {has(r.fetalBpm) && <Value label="Baby’s heart" value={r.fetalBpm} unit="bpm" out={r.outside.includes('fetal_bpm')} />}
              {has(r.tempC) && <Value label="Temperature" value={r.tempC} unit="°C" out={r.outside.includes('temp_c')} />}
              {has(r.weightKg) && <Value label="Weight" value={r.weightKg} unit="kg" />}
            </div>
          ))}
        </Part>
      )}

      {(files.length > 0 || photos.length > 0) && (
        <Part icon={FileText} title={files.length ? 'Prescriptions, reports and images' : 'Images'} tone={markerOf({ date: day.date, week: null, files: day.files, photos: day.photos }).tone}>
          <div className="mt-1.5 grid grid-cols-2 gap-3">
            {files.map((f) => {
              const image = f.mime !== 'application/pdf' && f.available !== false;
              return (
                <button key={f.id} type="button" onClick={() => onFile(f)} className="group min-w-0 text-left">
                  <span className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-2xl bg-ink/[0.05] ring-1 ring-ink/10 transition group-hover:ring-2 group-hover:ring-peach-500/60">
                    {image
                      ? <FileImage path={f.url} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
                      : <span className="text-center text-[12.5px] font-semibold text-ink-muted"><FileText className="mx-auto mb-1 h-6 w-6" />{f.available === false ? 'File missing' : 'PDF'}</span>}
                  </span>
                  <span className="mt-1.5 block truncate text-[13.5px] font-bold">{f.title}</span>
                  <span className="block text-[12.5px] text-ink-muted">{inEnglish(DOC_META[f.kind].label)}, {f.uploadedBy === 'mother' ? 'from the patient' : 'from the clinic'}</span>
                </button>
              );
            })}
            {photos.map((p) => (
              <button key={p.id} type="button" onClick={() => onPhoto(p.url)} className="group min-w-0 text-left">
                <span className="block aspect-[4/3] w-full overflow-hidden rounded-2xl bg-ink/[0.05] ring-1 ring-ink/10 transition group-hover:ring-2 group-hover:ring-peach-500/60">
                  <FileImage path={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                </span>
                <span className="mt-1.5 block truncate text-[13.5px] font-bold">{p.caption || 'Photo in your chat'}</span>
                <span className="block text-[12.5px] text-ink-muted">{p.from === 'mother' ? 'Sent by the patient' : 'Sent by you'}, {clock(p.at)}</span>
              </button>
            ))}
          </div>
        </Part>
      )}

      {day.visits?.map((v) => (
        <Part key={v.id} icon={Stethoscope} title={v.status === 'cancelled' ? 'Visit, cancelled' : 'Visit'} tone="clinic">
          <div className={cn('font-semibold', v.status === 'cancelled' && 'text-ink-muted line-through')}>{v.reason || 'Consultation'}</div>
          <div className="text-[13px] text-ink-muted">{joinParts(v.doctor, v.time && prettyTime(v.time))}</div>
          {v.note && <p className="mt-1 text-[13.5px]">{v.note}</p>}
        </Part>
      ))}

      {day.calls?.map((c) => (
        <Part key={c.id} icon={c.kind === 'audio' ? Phone : Video} title={`${c.kind === 'audio' ? 'Audio' : 'Video'} call with you`} tone="clinic">
          <div className="font-semibold">
            {c.seconds === null ? { missed: 'Not answered', declined: 'Declined', cancelled: 'Cancelled' }[c.status] ?? 'Not connected'
              : c.seconds < 60 ? 'Under a minute' : plural(Math.round(c.seconds / 60), 'minute')}
            <span className="font-normal text-ink-muted"> at {clock(c.at)}</span>
          </div>
          {c.summary && <p className="mt-1 whitespace-pre-wrap text-[13.5px]">{c.summary}</p>}
        </Part>
      ))}

      {day.care && (
        <Part icon={Pill} title="Prescribed and scheduled" tone="clinic">
          <ul className="space-y-1.5">
            {day.care.map((c) => (
              <li key={c.id}>
                <span className="font-semibold">{c.title}</span>
                <span className="text-[13px] text-ink-muted"> {joinParts(clock(c.at), c.repeat !== 'once' && c.repeat, c.by)}</span>
                {c.note && <div className="text-[13.5px]">{c.note}</div>}
              </li>
            ))}
          </ul>
        </Part>
      )}

      {day.vaccines && (
        <Part icon={Syringe} title="Vaccines given" tone="clinic">
          {day.vaccines.map((v) => (
            <div key={`${v.child}${v.name}${v.dose}`} className="font-semibold">
              {v.name}<span className="font-normal text-ink-muted"> {joinParts(v.dose, v.child)}</span>
            </div>
          ))}
        </Part>
      )}

      {day.logs?.map((l, i) => (
        <Part key={i} icon={NotebookPen} title="Daily log" tone="patient">
          {[
            l.mood && `Mood: ${l.mood.toLowerCase()}`,
            has(l.kicks) && plural(l.kicks!, 'kick'),
            has(l.waterLitres) && `${l.waterLitres} L water`,
            has(l.sleepHours) && `${l.sleepHours} h sleep`,
          ].filter(Boolean).join(', ') || 'Opened, nothing filled in'}
        </Part>
      ))}

      {kids.map((child) => (
        <Part key={child} icon={Baby} title={child} tone="patient">
          {day.childLogs?.filter((c) => c.child === child).map((c, i) => (
            <div key={`l${i}`}>
              {[
                has(c.feeds) && plural(c.feeds!, 'feed'), has(c.wetNappies) && plural(c.wetNappies!, 'wet nappy', 'wet nappies'),
                has(c.sleepHours) && `${c.sleepHours} h sleep`, has(c.tempC) && `${c.tempC} °C`, c.mood && c.mood.toLowerCase(), c.note,
              ].filter(Boolean).join(', ')}
            </div>
          ))}
          {day.growth?.filter((g) => g.child === child).map((g, i) => (
            <div key={`g${i}`}>
              {[has(g.weightKg) && `${g.weightKg} kg`, has(g.heightCm) && `${g.heightCm} cm tall`, has(g.headCm) && `head ${g.headCm} cm`].filter(Boolean).join(', ')}
            </div>
          ))}
          {day.milestones?.filter((m) => m.child === child).map((m) => <div key={m.title} className="font-semibold">Reached: {m.title}</div>)}
        </Part>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------- the road */

/** The stretch of road beside one day. It winds on a wide screen and runs straight on a narrow one. */
function Road({ side, last }: { side: 'left' | 'right'; last: boolean }) {
  // toward the side the card is not on
  const x = side === 'left' ? 118 : 22;
  const bend = `M70 0 C70 22 ${x} 26 ${x} 50 S70 78 70 100`;
  const line = (d: string) => (
    <>
      <path d={d} fill="none" stroke="#c3d1ee" strokeWidth={18} strokeLinecap="butt" vectorEffect="non-scaling-stroke" />
      <path d={d} fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="9 9" vectorEffect="non-scaling-stroke" />
    </>
  );
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0', last && '[mask-image:linear-gradient(#000_60%,transparent)]')}>
      <svg viewBox="0 0 140 100" preserveAspectRatio="none" className="absolute inset-0 hidden h-full w-full overflow-visible xl:block">{line(bend)}</svg>
      <svg viewBox="0 0 44 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible xl:hidden">{line('M22 0 V100')}</svg>
    </div>
  );
}

function RoadDay({ day, older, side, complete, onFile, onPhoto }: {
  day: TimelineDay;
  /** everything is showing, so a gap on the road is a gap in her record */
  complete: boolean;
  /** the next day down the road, for the gap between them */
  older: TimelineDay | undefined;
  side: 'left' | 'right';
  onFile: (d: CareDocument) => void;
  onPhoto: (url: string) => void;
}) {
  const { icon: Icon, tone } = markerOf(day);
  const quiet = older && complete ? dayGap(day.date, older.date) - 1 : 0;
  const title = (
    <>
      <div className="text-lg font-extrabold leading-tight tracking-tight text-ink">
        {local(day.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      </div>
      <div className="text-[13px] text-ink-muted">{joinParts(agoLine(day.date), day.week !== null && `week ${day.week}`)}</div>
    </>
  );

  return (
    <li className="relative grid grid-cols-[44px_minmax(0,1fr)] gap-x-3 xl:grid-cols-[minmax(0,1fr)_140px_minmax(0,1fr)] xl:gap-x-0">
      {/* the date faces the card across the road */}
      <div className={cn('hidden pt-2.5 xl:row-start-1 xl:block', side === 'left' ? 'xl:col-start-3 xl:pl-1' : 'text-right xl:col-start-1 xl:pr-1')}>{title}</div>

      <div className="relative col-start-1 row-start-1 xl:col-start-2">
        <Road side={side} last={!older} />
        <span className="relative mx-auto mt-2 grid h-11 w-11 place-items-center rounded-full text-white ring-4 ring-surface-base" style={{ background: TONE[tone].fill }}>
          <Icon className="h-5 w-5" aria-hidden />
          <span className="sr-only">{TONE[tone].label}</span>
        </span>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -40px 0px' }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className={cn('col-start-2 row-start-1 min-w-0 pb-9 pt-2', side === 'left' ? 'xl:col-start-1' : 'xl:col-start-3')}
      >
        <div className="mb-2.5 xl:hidden">{title}</div>
        <DayCard day={day} onFile={onFile} onPhoto={onPhoto} />
        {quiet > 0 && <p className={cn('mt-3 text-[12.5px] text-ink-muted', side === 'left' && 'xl:text-right')}>Nothing recorded for {plural(quiet, 'day')} before this</p>}
      </motion.div>
    </li>
  );
}

/* --------------------------------------------------------------- the page */

/**
 * One patient's whole record on one screen: a summary on the left, and a road
 * through every day that has something on it, newest first.
 */
export function PatientJourney({ patient, onClose }: { patient: Patient | null; onClose: () => void }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {patient && <Journey key={patient.id} patient={patient} onClose={onClose} />}
    </AnimatePresence>,
    document.body,
  );
}

function Journey({ patient, onClose }: { patient: Patient; onClose: () => void }) {
  const [show, setShow] = useState<TimelineShow>('all');
  const [days, setDays] = useState<TimelineDay[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [overview, setOverview] = useState<TimelineOverview | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<CareDocument | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  /** on a narrow screen the two halves take turns */
  const [half, setHalf] = useState<'days' | 'summary'>('days');

  const load = useCallback(() => {
    let current = true;
    setDays(null); setError(null);
    api.getPatientTimeline(patient.id, { show })
      .then((t) => { if (!current) return; setDays(t.days); setNext(t.next); if (t.overview) setOverview(t.overview); })
      .catch((err) => { if (current) setError(err instanceof Error ? err.message : 'Her record could not be loaded'); });
    return () => { current = false; };
  }, [patient.id, show]);
  useEffect(() => load(), [load]);

  const more = async () => {
    if (!next) return;
    setLoadingMore(true);
    try {
      const t = await api.getPatientTimeline(patient.id, { show, before: next });
      setDays((d) => [...(d ?? []), ...t.days]);
      setNext(t.next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Earlier days could not be loaded');
    }
    setLoadingMore(false);
  };

  useEffect(() => {
    // capture, and stop there: Escape closes what is on top, not the drawer behind it
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (file) setFile(null); else if (photo) setPhoto(null); else onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [file, photo, onClose]);

  const files = useMemo(() => (days ?? []).flatMap((d) => d.files ?? []), [days]);
  const closeFile = useCallback(() => setFile(null), []);

  return (
    <motion.div
      className="fixed inset-0 z-[110] sm:p-3 lg:p-4"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }}
    >
      <div className="absolute inset-0 bg-ink/45" onClick={onClose} />
      <motion.div
        role="dialog" aria-modal="true" aria-label={`Full overview of ${patient.name}`}
        initial={{ y: 24, scale: 0.985 }} animate={{ y: 0, scale: 1 }} exit={{ y: 16 }}
        transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        className="relative flex h-full flex-col overflow-hidden bg-surface-base shadow-float sm:rounded-3xl"
      >
        <header className="flex flex-none flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink/10 bg-white px-4 py-3 sm:px-6">
          <span className="grid h-12 w-12 flex-none place-items-center rounded-2xl text-base font-extrabold text-white" style={{ background: RISK_META[patient.risk].color }}>
            {patient.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-extrabold tracking-tight text-ink">{patient.name}</h2>
            <p className="truncate text-[13px] text-ink-muted">
              {joinParts(ageLine(patient), stageLine(patient), patient.bloodGroup, `${RISK_META[patient.risk].label.toLowerCase()} risk`)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StartCallButton patient={patient} variant="icon" />
            <ReportButton patientId={patient.id} patientName={patient.name} variant="quiet" label="Health report" className="hidden sm:inline-flex" />
            <button type="button" onClick={onClose} aria-label="Close full overview"
              className="grid h-9 w-9 place-items-center rounded-xl bg-ink/[0.06] text-ink-soft transition hover:bg-ink/10 hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {patient.allergies && (
          <p className="flex flex-none items-start gap-2 bg-rose-100 px-4 py-2.5 text-[13.5px] font-semibold text-rose-800 sm:px-6">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" /><span>Allergies: {patient.allergies}</span>
          </p>
        )}

        <div className="flex flex-none gap-1.5 bg-white px-4 pb-3 pt-1 sm:px-6 lg:hidden" role="group" aria-label="View">
          {([['days', 'Day by day'], ['summary', 'Summary']] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={half === key} onClick={() => setHalf(key)}
              className={cn('flex-1 rounded-xl py-2.5 text-[13.5px] font-bold transition',
                half === key ? 'bg-peach-500/15 text-peach-700' : 'bg-ink/[0.04] text-ink-muted hover:text-ink')}>
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:overflow-hidden">
          <aside className={cn('border-ink/10 px-5 py-6 sm:px-6 lg:block lg:overflow-y-auto lg:border-r', half !== 'summary' && 'hidden')}>
            <Summary patient={patient} overview={overview} />
          </aside>

          <section aria-label="Her record day by day" className={cn('lg:block lg:overflow-y-auto', half !== 'days' && 'hidden')}>
            <div className="sticky top-0 z-20 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-ink/10 bg-surface-base px-4 py-3 sm:px-6">
              <div className="no-scrollbar -mx-1 flex max-w-full gap-1 overflow-x-auto px-1" role="tablist" aria-label="What to show">
                {FILTERS.map((f) => (
                  <button key={f.key} type="button" role="tab" aria-selected={show === f.key} onClick={() => setShow(f.key)}
                    className={cn('flex-none rounded-xl px-3 py-1.5 text-[13px] font-bold transition',
                      show === f.key ? 'bg-ink text-white' : 'text-ink-soft hover:bg-ink/[0.06] hover:text-ink')}>
                    {f.label}
                  </button>
                ))}
              </div>
              <Legend className="hidden sm:flex" />
            </div>

            <div className="mx-auto max-w-5xl px-3 pb-16 pt-5 sm:px-6">
              <Legend className="mb-4 flex sm:hidden" />
              {error && (
                <p role="alert" className="mb-4 text-sm font-semibold text-rose-700">
                  {error} <button type="button" onClick={load} className="underline">Try again</button>
                </p>
              )}
              {!days && !error && <Loader2 className="mx-auto mt-24 h-7 w-7 animate-spin text-ink-faint" aria-label="Loading her record" />}
              {days?.length === 0 && (
                <p className="mt-20 text-center text-sm text-ink-muted">
                  {show === 'all' ? 'Nothing on her record yet. What she logs, uploads and is prescribed will appear here.' : 'Nothing of this kind on her record yet.'}
                </p>
              )}
              {days && days.length > 0 && (
                <ol>
                  {days.map((d, i) => {
                    const month = monthOf(d.date);
                    const newMonth = i === 0 || monthOf(days[i - 1].date) !== month;
                    return (
                      <WithMonth key={d.date} month={newMonth ? month : null}>
                        <RoadDay day={d} complete={show === 'all'} older={days[i + 1]} side={i % 2 ? 'right' : 'left'} onFile={setFile} onPhoto={setPhoto} />
                      </WithMonth>
                    );
                  })}
                </ol>
              )}
              {days && next && (
                <div className="mt-2 flex justify-center">
                  <button type="button" onClick={() => void more()} disabled={loadingMore}
                    className="inline-flex items-center gap-2 rounded-2xl bg-ink px-5 py-3 text-sm font-bold text-white transition hover:bg-ink-soft disabled:opacity-60">
                    {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronDown className="h-4 w-4" />} Show earlier days
                  </button>
                </div>
              )}
              {days && days.length > 0 && !next && <p className="mt-2 text-center text-[13px] text-ink-muted">{show === 'all' ? 'This is where her record starts.' : 'Nothing of this kind before then.'}</p>}
            </div>
          </section>
        </div>
      </motion.div>

      {photo && (
        <div className="fixed inset-0 z-[130] grid place-items-center bg-ink/80 p-4" onClick={() => setPhoto(null)}>
          <FileImage path={photo} alt="Photo from your chat" className="max-h-[88vh] max-w-full rounded-2xl object-contain" />
          <button type="button" aria-label="Close photo" className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-xl bg-white text-ink"><X className="h-4 w-4" /></button>
        </div>
      )}
      <DocumentViewer doc={file} siblings={files} onClose={closeFile} onSelect={setFile} />
    </motion.div>
  );
}

function Legend({ className }: { className: string }) {
  return (
    <ul className={cn('flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-soft', className)}>
      {(Object.keys(TONE) as Tone[]).map((k) => (
        <li key={k} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: TONE[k].fill }} />{TONE[k].label}</li>
      ))}
    </ul>
  );
}

/** A month sign standing on the road ahead of its first day. */
function WithMonth({ month, children }: { month: string | null; children: ReactNode }) {
  return (
    <>
      {month && (
        <li className="relative grid grid-cols-[44px_minmax(0,1fr)] gap-x-3 xl:block">
          <div className="absolute inset-y-0 left-0 w-11 xl:left-1/2 xl:w-[140px] xl:-translate-x-1/2"><Straight /></div>
          <div className="relative col-start-2 py-3 xl:text-center">
            <span className="inline-block rounded-xl bg-ink px-4 py-1.5 text-[13.5px] font-bold text-white">{month}</span>
          </div>
        </li>
      )}
      {children}
    </>
  );
}

function Straight() {
  return (
    <svg aria-hidden viewBox="0 0 44 100" preserveAspectRatio="none" className="h-full w-full overflow-visible">
      <path d="M22 0 V100" stroke="#c3d1ee" strokeWidth={18} vectorEffect="non-scaling-stroke" />
      <path d="M22 0 V100" stroke="#fff" strokeWidth={2} strokeDasharray="9 9" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
