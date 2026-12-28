import { useCallback } from 'react';
import { api, type AdminRevenueData } from '@/lib/api';
import { METHOD } from './words';
import {
  Bars, ChartPanel, COLOR, DataTable, day, FilterRow, Loaded, num, Pair, Panel, percent, PLAN_NAME, PlanTag, plural, Stat, Stats, TablePanel, taka, usd, useAdminData, type Column, type Filters,
} from './kit';

const PAYMENTS: Column<AdminRevenueData['list'][number]>[] = [
  { label: 'Date', get: (p) => day(p.paidAt) },
  { label: 'From', get: (p) => p.name ?? 'Deleted account' },
  { label: 'Plan', get: (p) => PLAN_NAME[p.plan], show: (p) => <PlanTag plan={p.plan} /> },
  { label: 'Months', get: (p) => p.months, right: true },
  { label: 'Amount (৳)', get: (p) => p.amountBdt, show: (p) => <b className="text-ink">{num(p.amountBdt)}</b>, right: true },
  { label: 'Note', get: (p) => p.note },
  { label: 'Confirmed by', get: (p) => p.recordedBy },
];
const DOCTORS: Column<AdminRevenueData['byDoctor'][number]>[] = [
  { label: 'Doctor', get: (d) => d.name },
  { label: 'Paid visits', get: (d) => d.visits, right: true },
  { label: 'Fees (৳)', get: (d) => d.fees, show: (d) => <b className="text-ink">{num(d.fees)}</b>, right: true },
  { label: 'Discounts (৳)', get: (d) => d.discounts, show: (d) => num(d.discounts), right: true },
];

export function RevenueSection({ filters, onFilters }: { filters: Filters; onFilters: (f: Filters) => void }) {
  const state = useAdminData(useCallback(() => api.adminStats('revenue', filters.range, filters.demo), [filters.range, filters.demo]));
  return (
    <div className="space-y-4">
      <FilterRow value={filters} onChange={onFilters} demoAccounts={state.data?.demoAccounts} />
      <Loaded state={state}>
        {(r) => {
          const paying = r.paying.care + r.paying.plus;
          return (
            <>
              <Stats>
                <Stat label="Plan income" value={taka(r.income.now)} pair={r.income} range={r.range} write={taka} note={plural(r.payments.now, 'payment')} />
                <Stat label="Monthly, from plans" value={taka(r.monthlyBdt)} note="What the plans running now bring in a month, at today’s prices" />
                <Stat label="Mothers paying now" value={num(paying)} note={`${r.paying.care} on Care, ${r.paying.plus} on Care Plus. ${(r.paying.share * 100).toFixed(paying && r.paying.share < 0.1 ? 1 : 0)}% of all mothers.`} />
                <Stat label="AI cost" value={usd(r.aiUsd.now)} pair={r.aiUsd} range={r.range} up="plain" write={usd} />
              </Stats>

              <ChartPanel title="Plan income" sub="Payments you confirmed" period={r} points={r.points} write={taka} height={240}
                series={[{ key: 'care', label: 'Care', color: COLOR.blue }, { key: 'plus', label: 'Care Plus', color: COLOR.red }]} />

              <Pair>
                <ChartPanel title="Visit fees booked" sub="Checkout is a demonstration: no money moves yet, so this is not income." period={r} points={r.points} write={taka}
                  series={[{ key: 'fees', label: 'booked', color: COLOR.teal }]} />
                <Panel title="Visit fees in this period">
                  <dl className="space-y-2.5 text-[13.5px]">
                    <Line label={plural(r.paidVisits.now, 'paid visit')} value={taka(r.fees.now)} strong />
                    <Line label={`Care Plus discounts, ${plural(r.discounts.visits, 'visit')}`} value={taka(r.discounts.now)} />
                    <Line label={`Paid, then cancelled, ${plural(r.refunds.visits, 'visit')}`} value={taka(r.refunds.bdt)} />
                  </dl>
                  <h3 className="mb-3 mt-6 text-[13px] font-bold text-ink">How they chose to pay</h3>
                  <Bars color={COLOR.teal} write={taka} rows={r.methods.map((m) => ({ label: METHOD[m.method] ?? m.method, n: m.fees, note: plural(m.visits, 'visit') }))} />
                </Panel>
              </Pair>

              <Pair>
                <Panel title="Plan requests" sub="Asked for in this period, and what came of it">
                  <DataTable rows={r.asked} empty="Nobody asked for a plan in this period." columns={[
                    { label: 'Plan', get: (a) => a.plan, show: (a) => <PlanTag plan={a.plan} /> },
                    { label: 'Asked', get: (a) => a.asked, right: true },
                    { label: 'Started', get: (a) => a.started, show: (a) => `${a.started} (${percent(a.started, a.asked)})`, right: true },
                    { label: 'Declined', get: (a) => a.declined, right: true },
                  ]} />
                </Panel>
                <Panel title="Ending in 14 days" sub="Contact them to renew. Those who already asked again are left out.">
                  <DataTable rows={r.ending} empty="No plan ends in the next 14 days." columns={[
                    { label: 'Name', get: (e) => e.name, show: (e) => <><b className="text-ink">{e.name}</b><br /><span className="text-[12px] text-ink-muted">{e.phone ?? e.email}</span></> },
                    { label: 'Plan', get: (e) => e.plan, show: (e) => <PlanTag plan={e.plan} /> },
                    { label: 'Ends', get: (e) => day(e.endsAt), right: true },
                  ]} />
                </Panel>
              </Pair>

              <TablePanel title="Visit fees by doctor" name="visit-fees-by-doctor" columns={DOCTORS} rows={r.byDoctor} empty="No paid visits in this period." />
              <TablePanel title="Plan payments" name="plan-payments" columns={PAYMENTS} rows={r.list} empty="No payments in this period. They appear when you turn a plan on." />
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className="flex items-baseline justify-between gap-4"><dt className="text-ink-soft">{label}</dt><dd className={strong ? 'text-lg font-extrabold text-ink' : 'font-semibold text-ink'}>{value}</dd></div>;
}
