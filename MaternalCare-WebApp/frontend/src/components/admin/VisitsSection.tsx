import { useCallback } from 'react';
import { BadgeCheck } from 'lucide-react';
import { api, type AdminVisitsData } from '@/lib/api';
import { CANCEL_REASON } from './words';
import {
  Bars, ChartPanel, COLOR, FilterRow, hours, Loaded, num, Pair, Panel, percent, plural, Stat, Stats, TablePanel, useAdminData, type Column, type Filters,
} from './kit';

const DOCTORS: Column<AdminVisitsData['doctors'][number]>[] = [
  { label: 'Doctor', get: (d) => d.name, show: (d) => <><b className="text-ink">{d.name}</b>{d.verified && <BadgeCheck aria-label="Verified" className="ml-1 inline h-3.5 w-3.5 text-emerald-600" />}<br /><span className="text-[12px] text-ink-muted">{d.specialty}</span></> },
  { label: 'Booked', get: (d) => d.booked, right: true },
  { label: 'Completed', get: (d) => d.completed, right: true },
  { label: 'Cancelled', get: (d) => d.lost, right: true },
  { label: 'Waiting now', get: (d) => d.waiting, show: (d) => (d.waiting ? <b className="text-ink">{d.waiting}</b> : 0), right: true },
  { label: 'Answers in', get: (d) => hours(d.hours), right: true },
  { label: 'Fees (৳)', get: (d) => d.fees, show: (d) => num(d.fees), right: true },
  { label: 'Private rating', get: (d) => (d.stars === null ? null : Math.round(d.stars * 10) / 10), show: (d) => (d.stars === null ? '–' : `${d.stars.toFixed(1)} of 5`), right: true },
];

export function VisitsSection({ filters, onFilters }: { filters: Filters; onFilters: (f: Filters) => void }) {
  const state = useAdminData(useCallback(() => api.adminStats('visits', filters.range, filters.demo), [filters.range, filters.demo]));
  return (
    <div className="space-y-4">
      <FilterRow value={filters} onChange={onFilters} demoAccounts={state.data?.demoAccounts} />
      <Loaded state={state}>
        {(v) => (
          <>
            <Stats>
              <Stat label="Visits booked" value={num(v.booked.now)} pair={v.booked} range={v.range} />
              <Stat label="Cancelled or declined" value={percent(v.lost.now, v.booked.now)} note={`${num(v.lost.now)} of ${plural(v.booked.now, 'visit')}`} />
              <Stat label="Doctors answer in" value={hours(v.answer.hours)} note={v.answer.n ? `Half of ${plural(v.answer.n, 'request')} were quicker` : 'No requests answered in this period'} />
              <Stat label="Calls answered" value={percent(v.calls.answered, v.calls.all)} note={v.calls.all ? `${v.calls.answered} of ${plural(v.calls.all, 'call')}${v.calls.minutes ? `, usually ${Math.max(1, Math.round(v.calls.minutes))} min` : ''}` : 'No calls in this period'} />
            </Stats>

            <Pair>
              <ChartPanel title="Visits by the day they were booked" period={v} points={v.points}
                series={[{ key: 'completed', label: 'Completed', color: COLOR.blue }, { key: 'open', label: 'Coming up or waiting', color: COLOR.teal }, { key: 'lost', label: 'Cancelled or declined', color: COLOR.orange }]} />
              <Panel title="Why visits were cancelled">
                <Bars color={COLOR.orange} empty="No visits cancelled in this period." rows={v.reasons.map((r) => ({ label: CANCEL_REASON[r.key] ?? r.key, n: r.n, note: r.by === 'doctor' ? 'by the doctor' : 'by the mother' }))} />
              </Panel>
            </Pair>

            <Panel title="Safety" sub="Numbers only. Who raised an SOS is seen by the guardians and doctors it reached.">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
                <Fact label="SOS raised" value={num(v.sos.raised)} note={v.sos.raised ? `${v.sos.safe} marked safe, ${v.sos.cancelled} cancelled` : 'None in this period'} />
                <Fact label="Open now" value={num(v.sos.open)} note={v.sos.open ? 'Not marked safe yet' : 'None'} bad={v.sos.open > 0} />
                <Fact label="Reached somebody" value={percent(v.sos.reached, v.sos.raised)} note={v.sos.minutes ? `Usually closed in ${hours(v.sos.minutes / 60)}` : 'A guardian or a doctor'} />
                <Fact label="Urgent warnings" value={num(v.warnings.emergency + v.warnings.today)} note={v.warnings.people ? `${v.warnings.emergency} to go now, ${v.warnings.today} same day, to ${plural(v.warnings.people, 'mother')}` : 'From what mothers logged'} />
              </dl>
            </Panel>

            <TablePanel title="Doctors" sub="Private ratings are never shown to doctors" name="doctors" columns={DOCTORS} rows={v.doctors} empty="No doctors yet." />
          </>
        )}
      </Loaded>
    </div>
  );
}

function Fact({ label, value, note, bad }: { label: string; value: string; note: string; bad?: boolean }) {
  return (
    <div>
      <dt className="text-[13px] font-semibold text-ink-muted">{label}</dt>
      <dd className={`mt-1 text-2xl font-extrabold tracking-tight ${bad ? 'text-rose-700' : 'text-ink'}`}>{value}</dd>
      <dd className="mt-1 text-[12.5px] text-ink-muted">{note}</dd>
    </div>
  );
}
