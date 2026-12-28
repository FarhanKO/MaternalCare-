import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, LogOut } from 'lucide-react';
import { AdminsSection } from '@/components/admin/AdminsSection';
import { BehaviourSection } from '@/components/admin/BehaviourSection';
import { ConductReview } from '@/components/admin/ConductReview';
import { FeedbackInbox } from '@/components/admin/FeedbackInbox';
import { Licences } from '@/components/admin/Licences';
import { ModerationQueue } from '@/components/admin/ModerationQueue';
import { OverviewSection } from '@/components/admin/OverviewSection';
import { PlanDesk } from '@/components/admin/PlanDesk';
import { RevenueSection } from '@/components/admin/RevenueSection';
import { SystemSection } from '@/components/admin/SystemSection';
import { ANYONE, UsersSection, type UserFilters } from '@/components/admin/UsersSection';
import { VisitsSection } from '@/components/admin/VisitsSection';
import type { Filters } from '@/components/admin/kit';
import { ABOUT, GROUPS, isSection, type Section, type WorkSection } from '@/components/admin/sections';
import { api, type AdminWaiting } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';

const NOTHING: AdminWaiting = { licences: 0, plans: 0, reported: 0, conduct: 0, feedback: 0 };
/** How often the numbers beside the sections are asked for again. */
const EVERY = 60_000;

/**
 * The admin's page: how the app is doing, and what waits for a decision. The
 * section and the period are in the address, so a link in an email opens the
 * right one and a reload stays put.
 */
export function Admin() {
  const { user, signOut } = useAuth();
  const [params, setParams] = useSearchParams();
  const asked = params.get('section');
  const section: Section = isSection(asked) ? asked : 'overview';
  const range = params.get('range');
  const filters: Filters = { range: range === '7d' || range === '90d' || range === '12m' ? range : '30d', demo: params.get('demo') === '1' };
  const [people, setPeople] = useState<UserFilters>(ANYONE);
  const [waiting, setWaiting] = useState<AdminWaiting>(NOTHING);
  const [menu, setMenu] = useState(false);

  const go = useCallback((next: Section) => {
    setParams((p) => { p.set('section', next); return p; });
    setMenu(false);
    window.scrollTo({ top: 0 });
  }, [setParams]);
  const setFilters = useCallback((f: Filters) => {
    setParams((p) => { p.set('range', f.range); if (f.demo) p.set('demo', '1'); else p.delete('demo'); return p; }, { replace: true });
  }, [setParams]);

  const set = useMemo(() => {
    const one = (key: WorkSection) => (n: number) => setWaiting((c) => (c[key] === n ? c : { ...c, [key]: n }));
    return { licences: one('licences'), plans: one('plans'), reported: one('reported'), conduct: one('conduct'), feedback: one('feedback') };
  }, []);

  // a request that comes in while the page is open shows up by itself
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') api.adminWaiting().then(setWaiting).catch(() => {}); };
    look();
    const timer = setInterval(look, EVERY);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, []);

  const countOf = (s: Section) => (s in waiting ? waiting[s as WorkSection] : 0);
  const total = Object.values(waiting).reduce((a, b) => a + b, 0);
  const Here = ABOUT[section].icon;

  const nav = (
    <nav aria-label="Admin sections" className="space-y-5">
      {GROUPS.map((g, i) => (
        <div key={i}>
          {g.label && <h2 className="mb-1.5 px-3 text-[12px] font-semibold text-ink-muted">{g.label}</h2>}
          <ul className="space-y-0.5">
            {g.items.map((key) => {
              const { label, icon: Icon } = ABOUT[key];
              const on = key === section;
              return (
                <li key={key}>
                  <button aria-current={on ? 'page' : undefined} onClick={() => go(key)}
                    className={cn('flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] font-semibold transition-colors', on ? 'bg-brand-600 text-white' : 'text-ink-soft hover:bg-ink/[0.05] hover:text-ink')}>
                    <Icon className={cn('h-[17px] w-[17px] flex-none', !on && 'text-ink-muted')} />
                    <span className="flex-1">{label}</span>
                    {countOf(key) > 0 && <span className={cn('min-w-[22px] rounded-full px-1.5 text-center text-[12px] leading-[20px]', on ? 'bg-white/25' : 'bg-brand-600 text-white')}>{countOf(key)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
  const leave = (
    <button onClick={() => void signOut()} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] font-semibold text-ink-muted transition-colors hover:bg-ink/[0.05] hover:text-ink">
      <LogOut className="h-[17px] w-[17px]" /> <span className="min-w-0 truncate">Sign out{user?.name ? ` (${user.name})` : ''}</span>
    </button>
  );

  return (
    <div className="mx-auto flex max-w-[1440px] gap-8 px-4 sm:px-6 lg:px-8">
      <aside className="sticky top-0 hidden h-screen w-56 flex-none flex-col overflow-y-auto py-8 lg:flex">
        <p className="mb-6 px-3 text-lg font-extrabold tracking-tight text-ink">MaternalCare+ <span className="font-semibold text-ink-muted">admin</span></p>
        {nav}
        <div className="mt-auto pt-6">{leave}</div>
      </aside>

      <main className="min-w-0 flex-1 pb-24 pt-4 lg:pt-8">
        {/* on a phone and a tablet the list opens from the name of the section */}
        <div className="mb-5 lg:hidden">
          <button aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="flex h-12 w-full items-center gap-3 rounded-2xl bg-white/80 px-4 text-left font-bold text-ink ring-1 ring-ink/[0.08]">
            <Here className="h-5 w-5 text-brand-600" /><span className="flex-1">{ABOUT[section].label}</span>
            {total > 0 && <span className="rounded-full bg-brand-600 px-2 text-[12px] leading-[20px] text-white">{total} waiting</span>}
            <ChevronDown className={cn('h-5 w-5 text-ink-muted transition-transform duration-200', menu && 'rotate-180')} />
          </button>
          {menu && <div className="mt-2 rounded-2xl bg-white p-3 shadow-glass ring-1 ring-ink/[0.08]">{nav}<div className="mt-4 border-t border-ink/[0.06] pt-3">{leave}</div></div>}
        </div>

        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">{ABOUT[section].label}</h1>
        <p className="mb-6 mt-1 max-w-[70ch] text-sm text-ink-soft">{ABOUT[section].sub}</p>

        {section === 'overview' && <OverviewSection filters={filters} onFilters={setFilters} waiting={waiting} go={go} />}
        {section === 'revenue' && <RevenueSection filters={filters} onFilters={setFilters} />}
        {section === 'users' && <UsersSection filters={people} onFilters={setPeople} demo={filters.demo} onDemo={(demo) => setFilters({ ...filters, demo })} />}
        {section === 'behaviour' && <BehaviourSection filters={filters} onFilters={setFilters} onQuiet={() => { setPeople({ ...ANYONE, role: 'mother', state: 'quiet', sort: 'seen' }); go('users'); }} />}
        {section === 'visits' && <VisitsSection filters={filters} onFilters={setFilters} />}
        {section === 'system' && <SystemSection filters={filters} onFilters={setFilters} />}
        <div className="max-w-4xl">
          {section === 'admins' && <AdminsSection />}
          {section === 'plans' && <PlanDesk onWaiting={set.plans} />}
          {section === 'licences' && <Licences pending={waiting.licences} onPending={set.licences} />}
          {section === 'reported' && <ModerationQueue onOpen={set.reported} />}
          {section === 'conduct' && <ConductReview open={waiting.conduct} onOpen={set.conduct} />}
          {section === 'feedback' && <FeedbackInbox unread={waiting.feedback} onUnread={set.feedback} />}
        </div>
      </main>
    </div>
  );
}
