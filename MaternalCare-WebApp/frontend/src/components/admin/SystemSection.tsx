import { useCallback, useState } from 'react';
import { CheckCircle2, CircleDashed } from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { api, type AdminSystemData } from '@/lib/api';
import { AI_KIND } from './words';
import { ago, day, DataTable, Empty, FilterRow, Loaded, num, Pair, Panel, plural, usd, useAdminData, type Filters } from './kit';

const SERVICES: { key: keyof AdminSystemData['services']; label: string; on: string; off: string }[] = [
  { key: 'email', label: 'Email', on: 'Password resets and notes to admins go out', off: 'Nothing is sent. Set RESEND_API_KEY and MAIL_FROM on the server.' },
  { key: 'ai', label: 'AI suggestions and reviews', on: 'Claude answers for Care and Care Plus', off: 'Set ANTHROPIC_API_KEY on the server.' },
  { key: 'companion', label: 'AI companion', on: 'Open to Care Plus', off: 'Set COMPANION_OPENAI_API_KEY on the server.' },
  { key: 'triage', label: 'Symptom check (Infermedica)', on: 'Connected', off: 'Optional. The app’s own rules are used.' },
  { key: 'payments', label: 'Online payment', on: 'Connected', off: 'Not built yet. You confirm plan payments by hand, and visit checkout is a demonstration.' },
];

function said(d: AdminSystemData['decisions'][number]) {
  const who = d.about ?? 'a deleted account';
  switch (d.what) {
    case 'verified': return `verified ${who}`;
    case 'rejected': return `rejected ${who}’s licence`;
    case 'payment': return `confirmed a payment from ${who}`;
    case 'declined': return `declined ${who}’s plan request`;
    case 'ended': return `ended ${who}’s plan`;
    case 'report': return d.about === 'upheld' ? 'hid a reported post' : 'kept a reported post';
    case 'conduct': return 'reviewed a private rating';
    case 'degree-confirmed': return `confirmed a degree of ${who}`;
    case 'degree-refused': return `refused a degree of ${who}`;
    case 'change-accepted': return `accepted a change by ${who}`;
    case 'change-refused': return `refused a change by ${who}`;
    case 'admin-invited': return `invited ${who} to be an admin`;
    case 'admin-joined': return d.about ? `joined as an admin, invited by ${d.about}` : 'joined as an admin';
    case 'admin-removed': return `removed ${who} as an admin`;
    default: return `suspended ${who}`;
  }
}

export function SystemSection({ filters, onFilters }: { filters: Filters; onFilters: (f: Filters) => void }) {
  const state = useAdminData(useCallback(() => api.adminStats('system', filters.range, false), [filters.range]));
  const [email, setEmail] = useState<{ busy?: boolean; text?: string; ok?: boolean }>({});
  const test = async () => {
    setEmail({ busy: true });
    try { await api.sendTestEmail(); setEmail({ ok: true, text: 'Sent. Look in your inbox.' }); } catch (err) { setEmail({ text: err instanceof Error ? err.message : 'That did not work' }); }
  };
  return (
    <div className="space-y-4">
      <FilterRow value={filters} onChange={onFilters} withDemo={false} />
      <Loaded state={state}>
        {(s) => {
          const share = s.ai.budgetUsd ? s.ai.spentUsd / s.ai.budgetUsd : 0;
          return (
            <>
              <Pair>
                <Panel title="What is switched on">
                  <ul className="space-y-3.5">
                    {SERVICES.map((x) => {
                      const on = s.services[x.key];
                      const Icon = on ? CheckCircle2 : CircleDashed;
                      return (
                        <li key={x.key} className="flex gap-3">
                          <Icon className={`mt-0.5 h-[18px] w-[18px] flex-none ${on ? 'text-emerald-600' : 'text-ink-faint'}`} />
                          <div className="min-w-0 flex-1 text-[13px]">
                            <span className="font-bold text-ink">{x.label}</span> <span className="text-ink-muted">{on ? 'on' : 'off'}</span>
                            <p className="mt-0.5 text-ink-soft">{on ? x.on : x.off}</p>
                            {x.key === 'email' && on && (
                              <div className="mt-2 flex flex-wrap items-center gap-3">
                                <LiquidButton size="sm" variant="glass" disabled={email.busy} onClick={() => void test()}>{email.busy ? 'Sending…' : 'Send me a test email'}</LiquidButton>
                              </div>
                            )}
                            {x.key === 'email' && email.text && <p role="status" className={`mt-1.5 font-semibold ${email.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{email.text}</p>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </Panel>
                <Panel title="AI budget this month" sub="When it is used up, the AI stops until next month and the app’s own rules go on.">
                  <p className="text-[28px] font-extrabold leading-none tracking-tight text-ink">{usd(s.ai.spentUsd)} <span className="text-base font-semibold text-ink-muted">of {usd(s.ai.budgetUsd)}</span></p>
                  <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-brand-500/15" role="meter" aria-label="AI budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
                    <div className={`h-full rounded-full ${share >= 1 ? 'bg-rose-600' : share >= 0.8 ? 'bg-amber-500' : 'bg-brand-600'}`} style={{ width: `${Math.min(100, share * 100)}%` }} />
                  </div>
                  <p className="mt-2 text-[12.5px] text-ink-muted">{Math.round(share * 100)}% used</p>
                  <div className="mt-6 grid grid-cols-2 gap-4 text-[13px]">
                    <div><span className="font-semibold text-ink-muted">Database size</span><p className="mt-0.5 text-lg font-extrabold text-ink">{num(s.databaseBytes / 1048576)} MB</p></div>
                    <div><span className="font-semibold text-ink-muted">Accounts being deleted</span><p className="mt-0.5 text-lg font-extrabold text-ink">{num(s.leaving.count)}</p>{s.leaving.next && <p className="text-[12.5px] text-ink-muted">Next on {day(s.leaving.next)}</p>}</div>
                  </div>
                </Panel>
              </Pair>

              <Panel title="AI in this period">
                <DataTable rows={s.ai.kinds} empty="The AI was not used in this period." columns={[
                  { label: 'What for', get: (k) => AI_KIND[k.kind] ?? k.kind },
                  { label: 'Answered', get: (k) => k.ok, show: (k) => num(k.ok), right: true },
                  { label: 'Failed', get: (k) => k.failed, right: true },
                  { label: 'Usual wait', get: (k) => k.ms, show: (k) => (k.ms ? `${(k.ms / 1000).toFixed(1)} s` : '–'), right: true },
                  { label: 'Cost', get: (k) => k.usd, show: (k) => usd(k.usd), right: true },
                ]} />
                {s.ai.errors.length > 0 && (
                  <>
                    <h3 className="mb-1 mt-5 text-[13px] font-bold text-ink">Failures</h3>
                    <ul className="text-[13px] text-ink-soft">
                      {s.ai.errors.map((e, i) => <li key={i} className="py-1">{AI_KIND[e.kind] ?? e.kind}: {e.error ?? 'no reason recorded'} <span className="text-ink-muted">({plural(e.n, 'time')}, last {ago(e.last)})</span></li>)}
                    </ul>
                  </>
                )}
              </Panel>

              <Panel title="What admins decided">
                {s.decisions.length === 0 ? <Empty>No decisions yet.</Empty> : (
                  <ol className="-my-1 max-h-80 overflow-y-auto">
                    {s.decisions.map((d, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-4 border-b border-ink/[0.05] py-2 text-[13px] last:border-0">
                        <span className="min-w-0 text-ink-soft"><b className="text-ink">{d.admin ?? 'An admin'}</b> {said(d)}</span>
                        <time dateTime={d.at} className="flex-none text-[12px] text-ink-muted">{ago(d.at)}</time>
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>
            </>
          );
        }}
      </Loaded>
    </div>
  );
}
