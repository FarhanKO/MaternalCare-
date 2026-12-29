import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlanBackdrop } from '@/components/landing/PlanBackdrop';
import { PlanName } from '@/components/ui/PlanName';
import { api, type AiFiles, type AiPlanOverview } from '@/lib/api';
import { cn } from '@/lib/cn';
import { savedName, useT } from '@/i18n';
import type { TFn, TKey } from '@/i18n/translate';

const taka = (n: number, t: TFn) => (n ? t('planCard.aMonth', { n: n.toLocaleString('en-BD') }) : t('planCard.free'));
const NO_FILE: Record<NonNullable<AiFiles['why']>, TKey> = {
  urgent: 'planCard.nothingSomethingUrgentIs',
  quiet: 'planCard.nothingRightNowYour',
  'few-days': 'planCard.nothingYetItNeeds',
};

/**
 * Her plan, her yes or no to AI, and the exact file that would be sent. On
 * Free there is no switch, because nothing is sent. On a paid plan it is on
 * from the start (the Plans page says so) and she can turn it off.
 */
export function PlanCard({ open }: { open: boolean }) {
  const { t, locale } = useT();
  const [data, setData] = useState<AiPlanOverview | null>(null);
  const navigate = useNavigate();
  const [files, setFiles] = useState<AiFiles | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setFiles(null);
    api.getAiPlan().then((d) => { if (!cancelled) setData(d); }).catch(() => { /* the card stays away */ });
    return () => { cancelled = true; };
  }, [open]);

  const act = async (fn: () => Promise<AiPlanOverview>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      setData(await fn());
      after?.();
    } catch (err) {
      setError(err instanceof Error ? savedName(t, err.message) : t('planCard.thatDidNotWork'));
    } finally {
      setBusy(false);
    }
  };

  // with no AI on the server there is nothing to buy and nothing to agree to
  if (!data || (!data.ready && !data.companionReady && !data.triage)) return null;
  const plan = data.plans.find((p) => p.id === data.plan) ?? data.plans[0];
  const asked = data.plans.find((p) => p.id === data.requested);
  const paid = plan.priceBdt > 0;
  const logSwitch = paid && (data.ready || data.triage);
  // after her plan has ended this one stays until it is off, so she can always take her yes back
  const companionSwitch = (data.companionReady && plan.companionPerDay > 0) || data.companionConsent;

  // like the companion's: it stays while there is a yes to take back
  const rxSwitch = (data.ready && plan.prescriptionsPerMonth > 0) || data.prescriptionConsent;
  const reportSwitch = (data.ready && plan.reportsPerMonth > 0) || data.reportConsent;

  return (
    <div className="relative isolate mt-5 rounded-2xl p-3.5 shadow-soft ring-1 ring-rose-500/30">
      {/* the red light of the Care Plus card on the Plans page, whichever plan she has */}
      <PlanBackdrop id="care-plus" />
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-[13px] font-bold text-ink">{t('planCard.yourPlan')}{' '}<PlanName id={plan.id} name={plan.name} /></div>
        <div className="text-[11.5px] font-semibold text-ink-soft">
          {paid && data.endsAt ? t('planCard.until', { x: new Date(data.endsAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) }) : ''}
        </div>
      </div>
      {paid && (
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
          {t('planCard.usedOfSuggestionsToday', { everydayToday: data.used.everydayToday, everydayPerDay: plan.everydayPerDay, reviewsThisMonth: data.used.reviewsThisMonth, reviewsPerMonth: plan.reviewsPerMonth, prescriptionsThisMonth: data.used.prescriptionsThisMonth, prescriptionsPerMonth: plan.prescriptionsPerMonth })}{plan.reportsPerMonth > 0 && t('planCard.ofReports', { reportsThisMonth: data.used.reportsThisMonth, reportsPerMonth: plan.reportsPerMonth })}{' '}{t('planCard.andOfCallAnalyses', { callsThisMonth: data.used.callsThisMonth, callsPerMonth: plan.callsPerMonth })}
          {data.visitDiscount && t('planCard.visitDiscountsLeftThis', { left: data.visitDiscount.left, perMonth: data.visitDiscount.perMonth })}
        </p>
      )}

      {data.ready && (asked ? (
        <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">
          {t('planCard.youAskedForThe', { name: asked.name, priceBdt: taka(asked.priceBdt, t) })}{' '}
          <button type="button" disabled={busy} onClick={() => void act(api.withdrawAiPlan)} className="font-bold text-brand-700 underline underline-offset-2">{t('planCard.cancelRequest')}</button>
        </p>
      ) : (
        <button type="button" onClick={() => navigate('/plans')}
          className="mt-2.5 w-full rounded-2xl border border-white bg-white/85 px-4 py-2.5 text-[13px] font-bold text-ink shadow-soft transition hover:bg-white">
          {t('planCard.comparePlans')}
        </button>
      ))}

      {(logSwitch || rxSwitch || reportSwitch || companionSwitch) && <div className="mt-3 border-t border-ink/10 pt-3">
        {data.adult ? (
          <>
            {logSwitch && <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" checked={data.consent} disabled={busy}
                onChange={(e) => { const yes = e.target.checked; void act(() => api.setAiConsent(yes), () => window.dispatchEvent(new Event('ai-plan-changed'))); }}
                className="mt-0.5 h-[18px] w-[18px] flex-none accent-brand-600" />
              <span>
                <span className="block text-[13px] font-bold text-ink">{t('planCard.letAiReadMy')}</span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-soft">
                  {data.ready && t('planCard.sendsYourLoggedDays')}
                  {data.triage && t('planCard.sendsYourAgeAnd')}
                  {t('planCard.yourNameContactDetails')}
                </span>
              </span>
            </label>}
            {rxSwitch && (
              <label className={cn('flex cursor-pointer items-start gap-3', logSwitch && 'mt-3')}>
                <input type="checkbox" checked={data.prescriptionConsent} disabled={busy}
                  onChange={(e) => { const yes = e.target.checked; void act(() => api.setRxConsent(yes)); }}
                  className="mt-0.5 h-[18px] w-[18px] flex-none accent-brand-600" />
                <span>
                  <span className="block text-[13px] font-bold text-ink">{t('planCard.letAiReadMy2')}</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-soft">
                    {t('planCard.sendsEachPrescriptionPhoto')}
                  </span>
                </span>
              </label>
            )}
            {reportSwitch && (
              <label className={cn('flex cursor-pointer items-start gap-3', (logSwitch || rxSwitch) && 'mt-3')}>
                <input type="checkbox" checked={data.reportConsent} disabled={busy}
                  onChange={(e) => { const yes = e.target.checked; void act(() => api.setReportConsent(yes)); }}
                  className="mt-0.5 h-[18px] w-[18px] flex-none accent-brand-600" />
                <span>
                  <span className="block text-[13px] font-bold text-ink">{t('planCard.letAiReadMy3')}</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-soft">
                    {t('planCard.sendsEachReportYou')}
                  </span>
                </span>
              </label>
            )}
            {companionSwitch && (
              <label className={cn('flex cursor-pointer items-start gap-3', (logSwitch || rxSwitch || reportSwitch) && 'mt-3')}>
                <input type="checkbox" checked={data.companionConsent} disabled={busy}
                  onChange={(e) => {
                    const yes = e.target.checked;
                    if (!yes && !window.confirm(t('planCard.turnTheCompanionOff'))) return;
                    void act(() => api.setCompanionConsent(yes));
                  }}
                  className="mt-0.5 h-[18px] w-[18px] flex-none accent-brand-600" />
                <span>
                  <span className="block text-[13px] font-bold text-ink">{t('planCard.letTheCompanionKnow')}</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-soft">
                    {t('planCard.sendsWhatYouWrite')}
                  </span>
                </span>
              </label>
            )}
            {paid && (data.ready || data.companionReady) && (files ? (
              <div className="mt-2.5 space-y-2">
                <div className="text-[11.5px] font-bold text-ink">{t('planCard.whatWouldBeSent')}</div>
                {files.why
                  ? <p className="text-[11.5px] leading-relaxed text-ink-soft">{t(NO_FILE[files.why])}</p>
                  : <pre className="max-h-64 overflow-auto rounded-xl bg-ink/[0.05] p-2.5 text-[10.5px] leading-snug text-ink">{JSON.stringify(files.everyday, null, 2)}</pre>}
                {files.reviews.map((f, i) => (
                  <div key={i}>
                    <div className="text-[11.5px] font-bold text-ink">{t('planCard.forAReviewBy')}</div>
                    <pre className="mt-1 max-h-64 overflow-auto rounded-xl bg-ink/[0.05] p-2.5 text-[10.5px] leading-snug text-ink">{JSON.stringify(f, null, 2)}</pre>
                  </div>
                ))}
                {files.companion !== null && (
                  <div>
                    <div className="text-[11.5px] font-bold text-ink">{t('planCard.withEachMessageTo')}</div>
                    <pre className="mt-1 max-h-64 overflow-auto rounded-xl bg-ink/[0.05] p-2.5 text-[10.5px] leading-snug text-ink">{JSON.stringify(files.companion, null, 2)}</pre>
                  </div>
                )}
                <button type="button" onClick={() => setFiles(null)} className="text-[12px] font-bold text-brand-700 underline underline-offset-2">{t('planCard.hide')}</button>
              </div>
            ) : (
              <button type="button" onClick={() => { setError(null); api.getAiFiles().then(setFiles).catch(() => setError(t('planCard.couldNotLoadIt'))); }}
                className="mt-2 text-[12px] font-bold text-brand-700 underline underline-offset-2">
                {t('planCard.seeExactlyWhatIs')}
              </button>
            ))}
          </>
        ) : (
          <p className="text-[11.5px] leading-relaxed text-ink-soft">
            {data.ageKnown
              ? t('planCard.aiIsOnlyFor')
              : t('planCard.addYourAgeTo')}
          </p>
        )}
      </div>}
      {error && <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-700">{error}</p>}
    </div>
  );
}
