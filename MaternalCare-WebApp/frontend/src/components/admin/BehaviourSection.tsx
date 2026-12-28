import { useCallback } from 'react';
import { api, type AdminBehaviourData } from '@/lib/api';
import { AGE, FEATURE, LANGUAGE, LEAVE_REASON, STAGE } from './words';
import {
  Bars, ChartPanel, COLOR, day, Empty, FilterRow, Loaded, num, Pair, Panel, percent, plural, Stat, Stats, useAdminData, type Filters,
} from './kit';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const AGES = Object.keys(AGE);

export function BehaviourSection({ filters, onFilters, onQuiet }: { filters: Filters; onFilters: (f: Filters) => void; onQuiet: () => void }) {
  const state = useAdminData(useCallback(() => api.adminStats('behaviour', filters.range, filters.demo), [filters.range, filters.demo]));
  return (
    <div className="space-y-4">
      <FilterRow value={filters} onChange={onFilters} demoAccounts={state.data?.demoAccounts} />
      <Loaded state={state}>
        {(b) => (
          <>
            <Stats>
              <Stat label="Active today" value={num(b.today)} note={`${num(b.week)} in the last 7 days, ${num(b.month)} in the last 30`} />
              <Stat label="Active in this period" value={num(b.active.now)} pair={b.active} range={b.range} />
              <Stat label="Days each one came" value={b.daysEach ? b.daysEach.toFixed(1) : '–'} note="On average, in this period" />
              <Stat label="Gone quiet" value={num(b.steps.quiet)} note="Not seen for 14 days. See who" onClick={onQuiet} />
            </Stats>

            <ChartPanel title="Active mothers" sub="Mothers who opened the app" period={b} points={b.points} form="line" height={240} series={[{ key: 'active', label: 'mothers', color: COLOR.blue }]} />

            <Pair>
              <Panel title="What they use" sub={b.active.now ? `Of ${plural(b.active.now, 'active mother')}` : undefined}>
                <Bars of={Math.max(b.active.now, ...b.features.map((f) => f.people))} rows={b.features.filter((f) => f.people).map((f) => ({ label: FEATURE[f.key] ?? f.key, n: f.people, note: plural(f.times, 'time') }))} />
              </Panel>
              <Panel title="How far mothers get" sub="All mothers with an account">
                <Bars of={b.steps.joined} empty="No mothers yet." rows={([['Made an account', b.steps.joined], ['Logged something', b.steps.logged], ['Booked a visit', b.steps.booked], ['Connected a guardian', b.steps.guardian], ['Paid for a plan', b.steps.paid]] as const)
                  .map(([label, n]) => ({ label, n, note: label === 'Made an account' ? undefined : percent(n, b.steps.joined) }))} />
              </Panel>
            </Pair>

            <Pair>
              <Panel title="Do they come back?" sub="Of the mothers who joined in a month, how many opened the app in a later week"><Cohorts data={b} /></Panel>
              <Panel title="Which days" sub="Mothers active on an average day">
                <Bars write={(n) => (n >= 10 ? num(n) : n.toFixed(1))} rows={b.weekdays.map((w) => ({ label: DAYS[w.dow - 1], n: w.average }))} />
              </Panel>
            </Pair>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Panel title="Stage"><Bars empty="No mothers yet." rows={b.stage.map((s) => ({ label: STAGE[s.key] ?? s.key, n: s.n }))} /></Panel>
              <Panel title="Age"><Bars empty="No mothers yet." rows={[...b.age].sort((x, y) => AGES.indexOf(x.key) - AGES.indexOf(y.key)).map((s) => ({ label: AGE[s.key] ?? s.key, n: s.n }))} /></Panel>
              <Panel title="Language"><Bars empty="No mothers yet." rows={b.language.map((s) => ({ label: LANGUAGE[s.key] ?? s.key, n: s.n }))} /></Panel>
              <Panel title="Website or app"><Bars empty="Counted from the day this page went live." rows={b.via.map((s) => ({ label: s.key === 'app' ? 'Android app' : 'Website', n: s.n }))} /></Panel>
            </div>

            <Panel title="Why people left" sub="Accounts deleted in this period">
              <Bars color={COLOR.orange} empty="Nobody deleted their account in this period." rows={b.left.reasons.map((r) => ({ label: LEAVE_REASON[r.key] ?? r.key, n: r.n }))} />
              {b.left.words.length > 0 && (
                <ul className="mt-5 space-y-2.5 text-[13px] text-ink-soft">
                  {b.left.words.map((w, i) => <li key={i}>“{w.text}” <span className="text-ink-muted">{day(w.at)}</span></li>)}
                </ul>
              )}
            </Panel>
          </>
        )}
      </Loaded>
    </div>
  );
}

/** One row a month, one hue: the darker, the more of them came back. */
function Cohorts({ data }: { data: AdminBehaviourData }) {
  if (!data.cohorts.length) return <Empty>Nobody joined in the last six months.</Empty>;
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full border-separate border-spacing-[3px] text-center text-[12.5px]">
        <thead>
          <tr className="text-[12px] text-ink-muted">
            <th scope="col" className="px-1 pb-1 text-left font-semibold">Joined</th>
            <th scope="col" className="px-1 pb-1 font-semibold">Mothers</th>
            {data.weeks.map((w) => <th key={w} scope="col" className="whitespace-nowrap px-1 pb-1 font-semibold">Week {w}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.cohorts.map((c) => (
            <tr key={c.month}>
              <th scope="row" className="whitespace-nowrap px-1 text-left font-semibold text-ink-soft">{new Date(`${c.month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</th>
              <td className="tabular-nums text-ink-soft">{c.size}</td>
              {c.weeks.map((w, i) => {
                const share = w ? w.came / w.of : 0;
                return (
                  <td key={data.weeks[i]} title={w ? `${w.came} of ${w.of}` : 'Too early to know'} className="h-9 rounded-lg font-semibold tabular-nums text-ink"
                    style={w ? { background: `rgba(51, 82, 212, ${0.05 + share * 0.45})` } : undefined}>
                    {w ? percent(w.came, w.of) : <span className="text-ink-faint">–</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
