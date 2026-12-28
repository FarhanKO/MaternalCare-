import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { api, type AdminUserDetail, type AdminUserRow } from '@/lib/api';
import { cn } from '@/lib/cn';
import { LANGUAGE, METHOD, STAGE, VISIT_STATUS } from './words';
import { ago, day, Empty, Loaded, num, Panel, PLAN_NAME, PlanTag, plural, Problem, Tag, taka, useAdminData } from './kit';

export interface UserFilters { role: string; stage: string; plan: string; state: string; sort: string }
export const ANYONE: UserFilters = { role: '', stage: '', plan: '', state: '', sort: 'newest' };

const ROLE: Record<string, string> = { mother: 'Mother', clinician: 'Doctor', admin: 'Admin' };
const PICKS: { key: keyof UserFilters; label: string; options: [string, string][] }[] = [
  { key: 'role', label: 'Who', options: [['', 'Everybody'], ['mother', 'Mothers'], ['clinician', 'Doctors'], ['admin', 'Admins']] },
  { key: 'stage', label: 'Stage', options: [['', 'Any stage'], ...Object.entries(STAGE)] },
  { key: 'plan', label: 'Plan', options: [['', 'Any plan'], ['free', 'Free'], ['care', 'Care'], ['care-plus', 'Care Plus']] },
  { key: 'state', label: 'State', options: [['', 'Any state'], ['active', 'Seen in 14 days'], ['quiet', 'Quiet for 14 days'], ['suspended', 'Suspended'], ['leaving', 'Being deleted']] },
  { key: 'sort', label: 'Order', options: [['newest', 'Newest first'], ['seen', 'Last seen first'], ['name', 'By name']] },
];
const StateTag = ({ state }: { state: AdminUserRow['state'] }) => (state === 'ok' ? null : <Tag tone={state === 'suspended' ? 'bad' : 'warn'}>{state === 'suspended' ? 'Suspended' : 'Being deleted'}</Tag>);

/** The question opens at the foot of a long card, so it is brought up. */
const intoView = (el: HTMLDivElement | null) => el?.scrollIntoView({ block: 'end' });

export function UsersSection({ filters, onFilters, demo, onDemo }: { filters: UserFilters; onFilters: (f: UserFilters) => void; demo: boolean; onDemo: (on: boolean) => void }) {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => { setQ(typed.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [typed]);
  const state = useAdminData(useCallback(() => api.adminUsers({ ...filters, q, page, demo }), [filters, q, page, demo]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search by name, email or phone</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, email or phone" maxLength={100}
            className="h-10 w-full rounded-xl bg-white/80 pl-10 pr-3 text-base text-ink ring-1 ring-ink/10 placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-500 sm:text-sm" />
        </label>
        {PICKS.map((p) => (
          <select key={p.key} aria-label={p.label} value={filters[p.key]} onChange={(e) => { onFilters({ ...filters, [p.key]: e.target.value }); setPage(1); }}
            className={cn('h-10 rounded-xl bg-white/80 px-3 text-base font-semibold ring-1 focus:outline-none focus:ring-2 focus:ring-brand-500 sm:text-[13px]', filters[p.key] && p.key !== 'sort' ? 'text-brand-700 ring-brand-500/40' : 'text-ink-soft ring-ink/10')}>
            {p.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        ))}
        <label className="ml-1 flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-ink-soft">
          <input type="checkbox" checked={demo} onChange={(e) => { onDemo(e.target.checked); setPage(1); }} className="h-4 w-4 accent-brand-600" /> Demo accounts too
        </label>
      </div>

      <Loaded state={state}>
        {(d) => (
          <Panel title={plural(d.total, 'account')}>
            {d.users.length === 0 ? <Empty>No account fits.</Empty> : (
              <ul className="-mx-2">
                {d.users.map((u) => (
                  <li key={u.id} className="border-b border-ink/[0.05] last:border-0">
                    <button onClick={() => setOpen(u.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-xl px-2 py-2.5 text-left text-[13px] transition-colors hover:bg-brand-500/[0.06] lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1fr)]">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2"><b className="truncate text-sm text-ink">{u.name}</b><StateTag state={u.state} /></span>
                        <span className="block truncate text-ink-muted">{u.email ?? u.phone ?? 'No contact details'}</span>
                      </span>
                      <span className="hidden text-ink-soft lg:block">{ROLE[u.role]}{u.role === 'mother' ? `, ${(STAGE[u.stage] ?? u.stage).toLowerCase()}` : ''}</span>
                      <span>{u.role === 'mother' ? <PlanTag plan={u.plan} /> : <span className="text-ink-muted lg:hidden">{ROLE[u.role]}</span>}</span>
                      <span className="hidden text-ink-muted lg:block">Joined {u.joinedAt ? day(u.joinedAt) : 'unknown'}</span>
                      <span className="hidden text-ink-muted lg:block">Seen {ago(u.lastSeenAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {d.pages > 1 && (
              <div className="mt-4 flex items-center justify-between text-[13px] font-semibold text-ink-soft">
                <button disabled={d.page <= 1} onClick={() => setPage(d.page - 1)} className="inline-flex items-center gap-1 rounded-xl px-3 py-2 hover:bg-ink/[0.05] disabled:opacity-40"><ChevronLeft className="h-4 w-4" /> Back</button>
                <span>Page {d.page} of {d.pages}</span>
                <button disabled={d.page >= d.pages} onClick={() => setPage(d.page + 1)} className="inline-flex items-center gap-1 rounded-xl px-3 py-2 hover:bg-ink/[0.05] disabled:opacity-40">Next <ChevronRight className="h-4 w-4" /></button>
              </div>
            )}
          </Panel>
        )}
      </Loaded>
      <UserDrawer id={open} onClose={() => setOpen(null)} onChanged={state.reload} />
    </div>
  );
}

/** One account, from the side, over the list it was picked from. */
function UserDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const still = useReducedMotion();
  useEffect(() => {
    if (!id) return undefined;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', key);
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', key); };
  }, [id, onClose]);
  return createPortal(
    <AnimatePresence>
      {id && (
        <motion.div key="shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="fixed inset-0 z-50 bg-ink/30" onClick={onClose}>
          <motion.aside role="dialog" aria-modal="true" aria-label="Account" initial={{ x: still ? 0 : '100%' }} animate={{ x: 0 }} exit={{ x: still ? 0 : '100%' }} transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
            onClick={(e) => e.stopPropagation()} className="absolute inset-y-0 right-0 w-full max-w-lg overflow-y-auto overscroll-contain bg-surface-base p-5 shadow-glass-lg sm:p-7">
            <button autoFocus aria-label="Close" onClick={onClose} className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full text-ink-muted hover:bg-ink/[0.06] hover:text-ink"><X className="h-5 w-5" /></button>
            <User key={id} id={id} onChanged={onChanged} />
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function User({ id, onChanged }: { id: string; onChanged: () => void }) {
  const state = useAdminData(useCallback(() => api.adminUser(id), [id]));
  const [asking, setAsking] = useState<'suspend' | 'signout' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (fn: () => Promise<AdminUserDetail>) => {
    setBusy(true);
    setError(null);
    try { state.setData(await fn()); setAsking(null); setReason(''); onChanged(); } catch (err) { setError(err instanceof Error ? err.message : 'That did not work'); } finally { setBusy(false); }
  };
  const u = state.data;
  if (!u) return <div className="pr-12">{state.error ? <Problem>{state.error}</Problem> : <p className="text-sm text-ink-muted">Loading…</p>}</div>;
  const mother = u.role === 'mother';
  return (
    <div className="space-y-4">
      <div className="pr-12">
        <h2 className="text-xl font-extrabold tracking-tight text-ink">{u.name}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Tag>{ROLE[u.role]}</Tag>
          {mother && <Tag>{STAGE[u.stage] ?? u.stage}</Tag>}
          {u.plan && <PlanTag plan={u.plan} />}
          {u.doctor && <Tag tone={u.doctor.verification === 'verified' ? 'good' : u.doctor.verification === 'rejected' ? 'bad' : 'warn'}>{u.doctor.specialty}, {u.doctor.verification === 'pending' ? 'not checked yet' : u.doctor.verification}</Tag>}
          <StateTag state={u.state} />
        </div>
      </div>
      {u.state === 'suspended' && <Problem>Suspended on {day(u.suspendedAt)}: {u.suspendedReason}</Problem>}
      {u.state === 'leaving' && <Problem>They deleted their account. Everything is erased on {day(u.purgeAfter)}.</Problem>}

      <Panel>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 text-[13px]">
          <Row label="Email">{u.email ? <a className="break-all font-semibold text-brand-700 hover:underline" href={`mailto:${u.email}`}>{u.email}</a> : '–'}</Row>
          <Row label="Phone">{u.phone ? <a className="font-semibold text-brand-700 hover:underline" href={`tel:${u.phone}`}>{u.phone}</a> : '–'}</Row>
          <Row label="Language">{LANGUAGE[u.language ?? 'en'] ?? u.language}</Row>
          <Row label="Joined">{u.joinedAt ? day(u.joinedAt) : 'Not recorded'}</Row>
          <Row label="Last seen">{ago(u.lastSeenAt)}</Row>
          <Row label="Signed in on">{plural(u.devices, 'device')}</Row>
          <Row label="Terms">{u.termsVersion ? `Version ${u.termsVersion}, agreed ${day(u.termsAcceptedAt)}` : 'Not recorded'}</Row>
        </dl>
      </Panel>

      <Panel title="How much they use it" sub="Numbers only. What they log and write stays private.">
        <dl className="grid grid-cols-3 gap-x-4 gap-y-4 text-[12.5px]">
          {([['Days active, last 30', u.counts.days], ...(mother ? [['Log entries', u.counts.entries], ['Documents', u.counts.documents]] : []), ['Messages sent', u.counts.messages], ['Posts and replies', u.counts.posts], ['Feedback sent', u.counts.feedback], ['Reports against them', u.counts.reports]] as [string, number][])
            .map(([label, n]) => <div key={label}><dd className="text-lg font-extrabold text-ink">{num(n)}</dd><dt className="text-ink-muted">{label}</dt></div>)}
        </dl>
      </Panel>

      {mother && (
        <Panel title="Plan and payments">
          {!u.plans.length && !u.payments.length ? <p className="text-[13px] text-ink-muted">Always on Free.</p> : (
            <ul className="space-y-2 text-[13px] text-ink-soft">
              {u.plans.map((p) => <li key={p.id}><b className="text-ink">{PLAN_NAME[p.plan]}</b> {p.status === 'requested' ? `asked for ${day(p.requestedAt)}` : p.status === 'declined' ? `request declined, ${day(p.requestedAt)}` : `${day(p.startsAt)} to ${day(p.endsAt)}${p.status === 'ended' ? ', ended' : ''}`}</li>)}
              {u.payments.map((p) => <li key={`p${p.id}`} className="border-t border-ink/[0.06] pt-2"><b className="text-ink">{taka(p.amountBdt)}</b> on {day(p.paidAt)} for {plural(p.months, 'month')} of {PLAN_NAME[p.plan]}{p.note ? `. ${p.note}` : ''}</li>)}
            </ul>
          )}
        </Panel>
      )}

      {u.visits.length > 0 && (
        <Panel title="Latest visits">
          <ul className="space-y-2.5 text-[13px] text-ink-soft">
            {u.visits.map((v) => (
              <li key={v.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0"><b className="text-ink">{day(v.date)}</b> with {v.with}<span className="block text-[12px] text-ink-muted">{VISIT_STATUS[v.status] ?? v.status}{v.ref ? `, ${METHOD[v.method ?? ''] ?? v.method} ${v.ref}` : ''}</span></span>
                {v.feeBdt !== null && <span className="flex-none font-semibold tabular-nums text-ink">{taka(v.feeBdt)}</span>}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {error && <Problem>{error}</Problem>}
      {u.role !== 'admin' && u.state !== 'leaving' && (
        asking ? (
          <div ref={intoView}>
          <Panel title={asking === 'suspend' ? `Suspend ${u.name}?` : `Sign ${u.name} out everywhere?`}>
            <p className="text-[13px] text-ink-soft">
              {asking === 'signout' ? 'They sign in again with their password. Use this for a lost phone.'
                : mother ? 'They are signed out and cannot sign in, so they also lose the SOS button and their health record until you restore the account. Nothing is deleted.'
                  : 'They are signed out, cannot sign in, and mothers cannot book them until you restore the account. Visits already booked stay, so tell those mothers. Nothing is deleted.'}
            </p>
            {asking === 'suspend' && (
              <textarea aria-label="Why" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} placeholder="Why? Only admins see this."
                className="mt-3 w-full rounded-xl bg-white px-3 py-2 text-base text-ink ring-1 ring-ink/10 focus:outline-none focus:ring-2 focus:ring-brand-500 sm:text-sm" />
            )}
            <div className="mt-3 flex gap-2">
              <LiquidButton size="sm" variant={asking === 'suspend' ? 'ruby' : 'primary'} disabled={busy || (asking === 'suspend' && reason.trim().length < 5)} onClick={() => void act(() => (asking === 'suspend' ? api.suspendUser(u.id, reason) : api.signOutUser(u.id)))}>
                {busy ? 'Saving…' : asking === 'suspend' ? 'Suspend' : 'Sign out everywhere'}
              </LiquidButton>
              <LiquidButton size="sm" variant="ghost" onClick={() => setAsking(null)}>Cancel</LiquidButton>
            </div>
          </Panel>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 pb-4">
            {u.devices > 0 && <LiquidButton size="sm" variant="glass" onClick={() => setAsking('signout')}>Sign out everywhere</LiquidButton>}
            {u.state === 'suspended'
              ? <LiquidButton size="sm" disabled={busy} onClick={() => void act(() => api.restoreUser(u.id))}>{busy ? 'Saving…' : 'Restore account'}</LiquidButton>
              : <LiquidButton size="sm" variant="glass" onClick={() => setAsking('suspend')}>Suspend account</LiquidButton>}
          </div>
        )
      )}
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => <><dt className="font-semibold text-ink-muted">{label}</dt><dd className="min-w-0 text-ink">{children}</dd></>;
