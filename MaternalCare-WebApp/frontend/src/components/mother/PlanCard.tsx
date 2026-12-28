import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlanName } from '@/components/ui/PlanName';
import { api, type AiFiles, type AiPlanOverview } from '@/lib/api';
import { cn } from '@/lib/cn';

const taka = (n: number) => (n ? `৳${n} a month` : 'Free');
const NO_FILE: Record<NonNullable<AiFiles['why']>, string> = {
  urgent: 'Nothing. Something urgent is logged, so the AI is not asked for everyday suggestions.',
  quiet: 'Nothing. Right now your record stays with the app’s own rules.',
  'few-days': 'Nothing yet. It needs at least two days with water, sleep or mood logged this week.',
};

/**
 * Her plan, her yes or no to AI, and the exact file that would be sent. On
 * Free there is no switch, because nothing is sent. On a paid plan it is on
 * from the start (the Plans page says so) and she can turn it off.
 */
export function PlanCard({ open }: { open: boolean }) {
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
      setError(err instanceof Error ? err.message : 'That did not work');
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
    <div className="mt-5 rounded-2xl border border-white/60 bg-white/55 p-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-[13px] font-bold text-ink">Your plan: <PlanName id={plan.id} name={plan.name} /></div>
        <div className="text-[11.5px] font-semibold text-ink-muted">
          {paid && data.endsAt ? `until ${new Date(data.endsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
        </div>
      </div>
      {paid && (
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-muted">
          Used: {data.used.everydayToday} of {plan.everydayPerDay} suggestions today, {data.used.reviewsThisMonth} of {plan.reviewsPerMonth} reviews, {data.used.prescriptionsThisMonth} of {plan.prescriptionsPerMonth} prescriptions{plan.reportsPerMonth > 0 && `, ${data.used.reportsThisMonth} of ${plan.reportsPerMonth} reports`} and {data.used.callsThisMonth} of {plan.callsPerMonth} call analyses this month.
          {data.visitDiscount && ` Visit discounts left this month: ${data.visitDiscount.left} of ${data.visitDiscount.perMonth}.`}
        </p>
      )}

      {data.ready && (asked ? (
        <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">
          You asked for {asked.name} ({taka(asked.priceBdt)}). The MaternalCare+ team will contact you about payment and turn it on.{' '}
          <button type="button" disabled={busy} onClick={() => void act(api.withdrawAiPlan)} className="font-bold text-brand-700 underline underline-offset-2">Cancel request</button>
        </p>
      ) : (
        <button type="button" onClick={() => navigate('/plans')}
          className="mt-2.5 w-full rounded-2xl border border-white/60 bg-white/60 px-4 py-2.5 text-[13px] font-bold text-ink-soft shadow-soft transition hover:bg-white hover:text-ink">
          Compare plans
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
                <span className="block text-[13px] font-bold text-ink">Let AI read my log</span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-muted">
                  {data.ready && 'Sends your logged days to AI, for suggestions and for reviews. '}
                  {data.triage && 'Sends your age and symptom names to Infermedica, a symptom-check service. '}
                  Your name, contact details and date of birth are not sent. AI can be wrong.
                </span>
              </span>
            </label>}
            {rxSwitch && (
              <label className={cn('flex cursor-pointer items-start gap-3', logSwitch && 'mt-3')}>
                <input type="checkbox" checked={data.prescriptionConsent} disabled={busy}
                  onChange={(e) => { const yes = e.target.checked; void act(() => api.setRxConsent(yes)); }}
                  className="mt-0.5 h-[18px] w-[18px] flex-none accent-brand-600" />
                <span>
                  <span className="block text-[13px] font-bold text-ink">Let AI read my prescriptions</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-muted">
                    Sends each prescription photo you add, with everything printed on it, names included, to Claude, made by Anthropic in the United States. What you confirm is kept in mind for your suggestions and reviews. When this is off no photo is sent, and AI is not told about your prescriptions. Your reminders stay.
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
                  <span className="block text-[13px] font-bold text-ink">Let AI read my test reports</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-muted">
                    Sends each report you add, with everything printed on it, names included, to Claude, made by Anthropic in the United States. What you confirm goes to your readings and is kept in mind for your suggestions and reviews. When this is off no report is sent, and AI is not told about your results. Your readings stay.
                  </span>
                </span>
              </label>
            )}
            {companionSwitch && (
              <label className={cn('flex cursor-pointer items-start gap-3', (logSwitch || rxSwitch || reportSwitch) && 'mt-3')}>
                <input type="checkbox" checked={data.companionConsent} disabled={busy}
                  onChange={(e) => {
                    const yes = e.target.checked;
                    if (!yes && !window.confirm('Turn the companion off? Your chat will be deleted.')) return;
                    void act(() => api.setCompanionConsent(yes));
                  }}
                  className="mt-0.5 h-[18px] w-[18px] flex-none accent-brand-600" />
                <span>
                  <span className="block text-[13px] font-bold text-ink">Let the companion know my days</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-muted">
                    Sends what you write to the companion, with your last 14 days of mood, sleep, water and symptoms and your child&apos;s, to GPT, made by OpenAI in the United States. Your name, contact details, date of birth, measurements and private entries are not sent. Turning it off deletes the chat.
                  </span>
                </span>
              </label>
            )}
            {paid && (data.ready || data.companionReady) && (files ? (
              <div className="mt-2.5 space-y-2">
                <div className="text-[11.5px] font-bold text-ink">What would be sent now for everyday suggestions</div>
                {files.why
                  ? <p className="text-[11.5px] leading-relaxed text-ink-muted">{NO_FILE[files.why]}</p>
                  : <pre className="max-h-64 overflow-auto rounded-xl bg-ink/[0.05] p-2.5 text-[10.5px] leading-snug text-ink">{JSON.stringify(files.everyday, null, 2)}</pre>}
                {files.reviews.map((f, i) => (
                  <div key={i}>
                    <div className="text-[11.5px] font-bold text-ink">For a review by your doctor</div>
                    <pre className="mt-1 max-h-64 overflow-auto rounded-xl bg-ink/[0.05] p-2.5 text-[10.5px] leading-snug text-ink">{JSON.stringify(f, null, 2)}</pre>
                  </div>
                ))}
                {files.companion !== null && (
                  <div>
                    <div className="text-[11.5px] font-bold text-ink">With each message to the companion</div>
                    <pre className="mt-1 max-h-64 overflow-auto rounded-xl bg-ink/[0.05] p-2.5 text-[10.5px] leading-snug text-ink">{JSON.stringify(files.companion, null, 2)}</pre>
                  </div>
                )}
                <button type="button" onClick={() => setFiles(null)} className="text-[12px] font-bold text-brand-700 underline underline-offset-2">Hide</button>
              </div>
            ) : (
              <button type="button" onClick={() => { setError(null); api.getAiFiles().then(setFiles).catch(() => setError('Could not load it. Try again.')); }}
                className="mt-2 text-[12px] font-bold text-brand-700 underline underline-offset-2">
                See exactly what is sent
              </button>
            ))}
          </>
        ) : (
          <p className="text-[11.5px] leading-relaxed text-ink-muted">
            {data.ageKnown
              ? 'AI is only for people aged 18 or over. The app’s own health checks work the same for you.'
              : 'Add your age to your profile to use AI. It is only for people aged 18 or over.'}
          </p>
        )}
      </div>}
      {error && <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-600">{error}</p>}
    </div>
  );
}
