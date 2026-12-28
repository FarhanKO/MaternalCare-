import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Tag } from 'lucide-react';
import { Navbar } from '@/components/landing/Navbar';
import { Footer } from '@/components/landing/Footer';
import { PlanBackdrop } from '@/components/landing/PlanBackdrop';
import { Badge } from '@/components/ui/Badge';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { PlanName } from '@/components/ui/PlanName';
import { Reveal } from '@/components/ui/Reveal';
import { api, type AiPlan, type AiPlanOverview } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { useT, type TKey } from '@/i18n';

/**
 * /plans — what the app costs, for anybody, signed in or not.
 *
 * Prices and limits come from the server (config/plans.js), so this page can
 * never promise a number the app does not keep. A mother can ask for a plan
 * here; an admin turns it on once she has paid.
 */
export function Plans() {
  const { t, locale } = useT();
  const { user } = useAuth();
  const navigate = useNavigate();
  const mother = user?.role === 'mother';
  const [plans, setPlans] = useState<AiPlan[] | null>(null);
  const [ready, setReady] = useState(false);
  const [mine, setMine] = useState<AiPlanOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      if (mother) {
        const d = await api.getAiPlan();
        setMine(d); setPlans(d.plans); setReady(d.ready);
      } else {
        const d = await api.getPlans();
        setMine(null); setPlans(d.plans); setReady(d.ready);
      }
    } catch { setError(t('plans.error')); }
  }, [mother, t]);
  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<AiPlanOverview>) => {
    setBusy(true);
    setError(null);
    try { setMine(await fn()); } catch (err) { setError(err instanceof Error ? err.message : t('plans.error')); } finally { setBusy(false); }
  };

  const n = (x: number) => x.toLocaleString(locale);
  const name = (p: AiPlan) => t(`plans.name.${p.id}` as TKey);

  const lines = (p: AiPlan, before?: AiPlan): string[] => {
    if (!before) return [t('plans.free.checks'), t('plans.free.records'), t('plans.free.doctors')];
    return [
      t('plans.everythingIn', { plan: name(before) }),
      ...(p.companionPerDay ? [t('plans.companion', { n: n(p.companionPerDay) })] : []),
      t('plans.everyday', { n: n(p.everydayPerDay) }),
      t('plans.reviews', { n: n(p.reviewsPerMonth) }),
      ...(p.prescriptionsPerMonth ? [t('plans.prescriptions', { n: n(p.prescriptionsPerMonth) })] : []),
      ...(p.reportsPerMonth ? [t('plans.reports', { n: n(p.reportsPerMonth) })] : []),
      ...(p.callsPerMonth ? [t('plans.calls', { n: n(p.callsPerMonth) })] : []),
      ...(before.explainPerDay ? [] : [t('plans.explain')]),
      ...(p.visitDiscount ? [t('plans.discount', { p: n(p.visitDiscount.percent), n: n(p.visitDiscount.perMonth) })] : []),
    ];
  };

  const foot = (p: AiPlan) => {
    const plus = p.id === 'care-plus';
    const soft = 'text-ink-soft';
    const strong = plus ? 'text-rose-700' : 'text-brand-700';
    const buy = plus ? 'ruby' : 'primary';
    // a white edge, so the button stands clear of the light drifting behind it
    const edge = 'w-full ring-4 ring-white/90';
    if (mine && mine.plan === p.id) {
      return (
        <>
          <p className={cn('text-sm font-bold', strong)}>
            {t('plans.now')}
            {mine.endsAt && <span className={cn('block text-[13px] font-medium', soft)}>{t('plans.until', { date: new Date(mine.endsAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) })}</span>}
          </p>
          {p.priceBdt > 0 && p.open && ready && mine.requested !== p.id && (
            <LiquidButton variant="glass" className="mt-3 w-full" disabled={busy} onClick={() => void act(() => api.requestAiPlan(p.id))}>{t('plans.extend', { plan: name(p) })}</LiquidButton>
          )}
        </>
      );
    }
    if (mine && mine.requested === p.id) {
      return (
        <p className={cn('text-[13px] leading-relaxed', soft)}>
          {t('plans.asked')}{' '}
          <button type="button" disabled={busy} onClick={() => void act(api.withdrawAiPlan)} className={cn('font-bold underline underline-offset-2', strong)}>{t('plans.cancel')}</button>
        </p>
      );
    }
    if (p.comingSoon && !p.open) return <p className={cn('text-[13px] leading-relaxed', soft)}>{t('plans.soonNote')}</p>;
    if (!user) return <LiquidButton variant={p.priceBdt ? buy : 'glass'} className={p.priceBdt ? edge : 'w-full'} onClick={() => navigate('/register')}>{t('plans.start')}</LiquidButton>;
    if (!mother || !p.priceBdt) return null;
    if (!ready) return <p className={cn('text-[13px] font-semibold', soft)}>{t('plans.notOpen')}</p>;
    if (!mine?.adult) return <p className={cn('text-[13px] leading-relaxed', soft)}>{t('plans.adults')}</p>;
    return (
      <LiquidButton variant={buy} className={edge} disabled={busy} onClick={() => void act(() => api.requestAiPlan(p.id))}>{t('plans.ask', { plan: name(p) })}</LiquidButton>
    );
  };

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="px-4 pb-16 pt-28 sm:pt-32">
        <div className="mx-auto max-w-6xl">
          <Reveal className="mx-auto max-w-2xl text-center">
            <Badge icon={<Tag className="h-3.5 w-3.5" />}>{t('plans.badge')}</Badge>
            <h1 className="mt-5 text-balance text-4xl font-extrabold leading-tight tracking-tight text-ink sm:text-5xl sm:leading-tight">{t('plans.title')}</h1>
            <p className="mt-4 text-lg leading-relaxed text-ink-soft">{t('plans.sub')}</p>
          </Reveal>

          {error && (
            <p role="alert" className="mx-auto mt-8 max-w-xl rounded-2xl bg-rose-500/10 px-4 py-3 text-center text-sm font-semibold text-ink-soft ring-1 ring-rose-500/25">
              {error}{' '}
              {!plans && <button type="button" onClick={() => void load()} className="font-bold text-brand-700 underline underline-offset-2">{t('plans.retry')}</button>}
            </p>
          )}
          {!plans && !error && <p className="mt-10 text-center text-ink-muted">{t('common.loading')}</p>}

          {plans && (
            <ul className="mt-10 grid gap-5 lg:grid-cols-3">
              {plans.map((p, i) => {
                const current = mine?.plan === p.id;
                const plus = p.id === 'care-plus';
                return (
                  <li key={p.id} className={cn(
                    'relative isolate flex flex-col rounded-3xl p-6 shadow-soft sm:p-7',
                    p.id === 'free' && 'bg-white/75 backdrop-blur-md',
                    current ? cn('ring-2', plus ? 'ring-rose-500' : 'ring-brand-500') : cn('ring-1', plus ? 'ring-rose-500/30' : p.id === 'care' ? 'ring-brand-500/25' : 'ring-ink/10'),
                  )}>
                    <PlanBackdrop id={p.id} />
                    <div className="relative flex flex-1 flex-col">
                    <div className="flex min-h-[28px] items-center justify-between gap-3">
                      <h2 className="text-xl font-extrabold tracking-tight text-ink"><PlanName id={p.id} name={name(p)} /></h2>
                      {p.comingSoon && <span className="rounded-full bg-white/85 px-3 py-1 text-xs font-bold text-rose-700 ring-1 ring-rose-500/30">{t('plans.soon')}</span>}
                    </div>
                    <p className="mt-1 text-sm text-ink-soft">{t(`plans.for.${p.id}` as TKey)}</p>
                    <p className="mt-5 flex items-baseline gap-2">
                      <span className="text-4xl font-extrabold tracking-tight text-ink">৳{n(p.priceBdt)}</span>
                      <span className="text-sm font-medium text-ink-soft">{t('plans.perMonth')}</span>
                    </p>
                    <ul className="mt-5 flex-1 space-y-2.5">
                      {lines(p, plans[i - 1]).map((line) => (
                        <li key={line} className="flex gap-2.5 text-[14.5px] leading-relaxed text-ink-soft">
                          <Check aria-hidden className={cn('mt-1 h-4 w-4 flex-none', plus ? 'text-rose-600' : 'text-brand-600')} strokeWidth={2.6} />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-6">{foot(p)}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mx-auto mt-12 grid max-w-5xl gap-10 md:grid-cols-2">
            <section>
              <h2 className="text-lg font-bold text-ink">{t('plans.how')}</h2>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14.5px] leading-relaxed text-ink-soft marker:font-bold marker:text-brand-700">
                <li>{t('plans.how1')}</li>
                <li>{t('plans.how2')}</li>
                <li>{t('plans.how3')}</li>
              </ol>
            </section>
            <section>
              <h2 className="text-lg font-bold text-ink">{t('plans.good')}</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-relaxed text-ink-soft marker:text-brand-600">
                <li>{t('plans.good1')}</li>
                <li>{t('plans.good2')}</li>
                <li>
                  {/* asking from Free is also her yes to AI, so this page has to say it (aiPlanModel.request) */}
                  {t('plans.good3')}{' '}
                  <Link to="/terms#optional-services" className="font-bold text-brand-700 underline underline-offset-2">{t('plans.privacy')}</Link>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
