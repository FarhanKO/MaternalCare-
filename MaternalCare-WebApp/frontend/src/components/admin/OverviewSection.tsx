import { useCallback } from 'react';
import { ArrowRight, CheckCircle2, Siren } from 'lucide-react';
import { api, type AdminOverviewData, type AdminWaiting } from '@/lib/api';
import { cn } from '@/lib/cn';
import { REPORT_REASON, LEAVE_REASON } from './words';
import {
  ago, ChartPanel, COLOR, Empty, FilterRow, Loaded, num, Pair, Panel, PLAN_NAME, plural, Stat, Stats, taka, useAdminData, type Filters,
} from './kit';
import type { Section } from './sections';

const WAITS: { key: keyof AdminWaiting; one: string; many: string }[] = [
  { key: 'plans', one: 'plan request', many: 'plan requests' },
  { key: 'licences', one: 'doctor to check', many: 'doctors to check' },
  { key: 'reported', one: 'reported post', many: 'reported posts' },
  { key: 'conduct', one: 'conduct concern', many: 'conduct concerns' },
  { key: 'feedback', one: 'unread feedback', many: 'unread feedback' },
];

function say(e: AdminOverviewData['feed'][number]) {
  const who = e.who ?? 'A deleted account';
  switch (e.kind) {
    case 'joined': return `${who} joined${e.detail === 'clinician' ? ' as a doctor' : ''}`;
    case 'plan': return `${who} asked for ${PLAN_NAME[e.detail]}`;
    case 'payment': return `${taka(Number(e.detail))} received from ${who}`;
    case 'visit': return `A visit was booked with ${e.detail}`;
    case 'feedback': return `${who} sent feedback`;
    case 'sos': return e.detail === 'active' ? 'An SOS was raised and is still open' : 'An SOS was raised and closed';
    case 'report': return `A post was reported: ${(REPORT_REASON[e.detail] ?? e.detail).toLowerCase()}`;
    default: return `Somebody deleted their account: ${(LEAVE_REASON[e.detail] ?? 'no reason given').toLowerCase()}`;
  }
}

/** What needs an admin now, then how things are going. */
export function OverviewSection({ filters, onFilters, waiting, go }: { filters: Filters; onFilters: (f: Filters) => void; waiting: AdminWaiting; go: (s: Section) => void }) {
  const state = useAdminData(useCallback(() => api.adminStats('overview', filters.range, filters.demo), [filters.range, filters.demo]));
  const waits = WAITS.filter((w) => waiting[w.key] > 0);
  const d = state.data;
  return (
    <div className="space-y-4">
      <Panel>
        {waits.length === 0 && !d?.sosOpen && !d?.endingSoon ? (
          <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft"><CheckCircle2 className="h-5 w-5 text-emerald-600" /> Nothing is waiting for you.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-2 text-[15px] font-bold text-ink">Waiting for you</h2>
            {!!d?.sosOpen && <Todo urgent onClick={() => go('visits')}><Siren className="h-4 w-4" />{plural(d.sosOpen, 'open SOS', 'open SOS')}</Todo>}
            {waits.map((w) => <Todo key={w.key} onClick={() => go(w.key)}>{num(waiting[w.key])} {waiting[w.key] === 1 ? w.one : w.many}</Todo>)}
            {!!d?.endingSoon && <Todo onClick={() => go('revenue')}>{plural(d.endingSoon, 'plan')} ending soon</Todo>}
          </div>
        )}
      </Panel>

      <FilterRow value={filters} onChange={onFilters} demoAccounts={d?.demoAccounts} />

      <Loaded state={state}>
        {(o) => (
          <>
            <Stats>
              <Stat label="Active mothers" value={num(o.active.now)} pair={o.active} range={o.range} note={`of ${num(o.accounts.mothers)} in all`} onClick={() => go('behaviour')} />
              <Stat label="New mothers" value={num(o.joined.now)} pair={o.joined} range={o.range} onClick={() => go('users')} />
              <Stat label="Visits booked" value={num(o.visits.now)} pair={o.visits} range={o.range} onClick={() => go('visits')} />
              <Stat label="Plan income" value={taka(o.income.now)} pair={o.income} range={o.range} write={taka} note={`${plural(o.paying, 'mother')} on a paid plan now`} onClick={() => go('revenue')} />
            </Stats>
            <Pair>
              <ChartPanel title="Active mothers" sub="Mothers who opened the app" period={o} points={o.points} series={[{ key: 'active', label: 'mothers', color: COLOR.blue }]} form="line" />
              <ChartPanel title="New accounts" period={o} points={o.points} series={[{ key: 'mothers', label: 'Mothers', color: COLOR.blue }, { key: 'doctors', label: 'Doctors', color: COLOR.teal }]} />
            </Pair>
            <Pair>
              <ChartPanel title="Plan income" sub="Payments you confirmed" period={o} points={o.points} series={[{ key: 'income', label: 'received', color: COLOR.blue }]} write={taka} />
              <Panel title="Latest">
                {o.feed.length === 0 ? <Empty>Nothing has happened yet.</Empty> : (
                  <ol className="-my-1 max-h-64 overflow-y-auto">
                    {o.feed.map((e, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-4 border-b border-ink/[0.05] py-2 text-[13px] last:border-0">
                        <span className="min-w-0 text-ink-soft">{say(e)}</span>
                        <time dateTime={e.at} className="flex-none text-[12px] text-ink-muted">{ago(e.at)}</time>
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>
            </Pair>
          </>
        )}
      </Loaded>
    </div>
  );
}

function Todo({ urgent, onClick, children }: { urgent?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={cn('group inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors',
      urgent ? 'bg-rose-600 text-white hover:bg-rose-700' : 'bg-brand-500/10 text-brand-700 hover:bg-brand-500/20')}>
      {children}<ArrowRight className="h-3.5 w-3.5" />
    </button>
  );
}
