import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { api, type AiFiles, type AiPlan, type AiPlanOverview } from '@/lib/api';

const taka = (n: number) => (n ? `৳${n} a month` : 'Free');
const times = (n: number, per: string) => `${n} ${n === 1 ? 'time' : 'times'} a ${per}`;

const includes = (p: AiPlan) => (p.priceBdt === 0
  ? ['Health checks, urgent warnings and SOS', 'Your records, messages and appointments']
  : [
    'Everything in Free',
    `AI suggestions from your daily log, up to ${times(p.everydayPerDay, 'day')}`,
    `Detailed AI reviews for your doctor to check, up to ${p.reviewsPerMonth} a month`,
    `Your vaccine and exercise plans explained, up to ${times(p.explainPerDay, 'day')} each`,
  ]);

const NO_FILE: Record<NonNullable<AiFiles['why']>, string> = {
  urgent: 'Nothing. Something urgent is logged, so the AI is not asked for everyday suggestions.',
  quiet: 'Nothing. Right now your record stays with the app’s own rules.',
  'few-days': 'Nothing yet. It needs at least two days with water, sleep or mood logged this week.',
};

/**
 * Her plan, her yes or no to AI, and the exact file that would be sent. The
 * switch is off until she turns it on, whatever plan she pays for.
 */
export function PlanCard({ open }: { open: boolean }) {
  const [data, setData] = useState<AiPlanOverview | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [files, setFiles] = useState<AiFiles | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setFiles(null);
    setChoosing(false);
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
  if (!data || (!data.ready && !data.triage)) return null;
  const plan = data.plans.find((p) => p.id === data.plan) ?? data.plans[0];
  const asked = data.plans.find((p) => p.id === data.requested);
  const paid = plan.priceBdt > 0;

  return (
    <div className="mt-5 rounded-2xl border border-white/60 bg-white/55 p-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-[13px] font-bold text-ink">Your plan: {plan.name}</div>
        <div className="text-[11.5px] font-semibold text-ink-muted">
          {paid && data.endsAt ? `until ${new Date(data.endsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
        </div>
      </div>
      {paid && (
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-muted">
          Used: {data.used.everydayToday} of {plan.everydayPerDay} suggestions today, {data.used.reviewsThisMonth} of {plan.reviewsPerMonth} reviews this month.
        </p>
      )}

      {data.ready && !choosing && (asked ? (
        <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">
          You asked for {asked.name} ({taka(asked.priceBdt)}). The MaternalCare+ team will contact you about payment and turn it on.{' '}
          <button type="button" disabled={busy} onClick={() => void act(api.withdrawAiPlan)} className="font-bold text-brand-700 underline underline-offset-2">Cancel request</button>
        </p>
      ) : (
        <button type="button" onClick={() => setChoosing(true)}
          className="mt-2.5 w-full rounded-2xl border border-white/60 bg-white/60 px-4 py-2.5 text-[13px] font-bold text-ink-soft shadow-soft transition hover:bg-white hover:text-ink">
          Compare plans
        </button>
      ))}

      {choosing && (
        <div className="mt-3 space-y-2">
          {data.plans.map((p) => (
            <div key={p.id} className={cn('rounded-xl bg-white/70 p-3 ring-1', p.id === plan.id ? 'ring-brand-500/50' : 'ring-ink/10')}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-bold text-ink">{p.name}</span>
                <span className="text-[12px] font-semibold text-ink-soft">{taka(p.priceBdt)}</span>
              </div>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11.5px] leading-relaxed text-ink-soft">
                {includes(p).map((line) => <li key={line}>{line}</li>)}
              </ul>
              {p.id === plan.id && <div className="mt-2 text-[11.5px] font-bold text-brand-700">Your plan now</div>}
              {p.priceBdt > 0 && data.adult && (
                <button type="button" disabled={busy} onClick={() => void act(() => api.requestAiPlan(p.id), () => setChoosing(false))}
                  className="mt-2 w-full rounded-xl bg-brand-600 px-3 py-2 text-[12.5px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">
                  {p.id === plan.id ? `Ask to extend ${p.name}` : `Ask for ${p.name}`}
                </button>
              )}
            </div>
          ))}
          <p className="text-[11px] leading-relaxed text-ink-muted">
            Asking does not charge you. Urgent warnings and SOS are the same on every plan.
          </p>
        </div>
      )}

      <div className="mt-3 border-t border-ink/10 pt-3">
        {data.adult ? (
          <>
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" checked={data.consent} disabled={busy}
                onChange={(e) => { const yes = e.target.checked; void act(() => api.setAiConsent(yes), () => window.dispatchEvent(new Event('ai-plan-changed'))); }}
                className="mt-0.5 h-[18px] w-[18px] flex-none accent-brand-600" />
              <span>
                <span className="block text-[13px] font-bold text-ink">Let AI read my log</span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-muted">
                  {data.ready && 'Sends your logged days to Claude, made by Anthropic in the United States, for suggestions and for reviews that go to your doctor. '}
                  {data.triage && 'Sends your age and symptom names to Infermedica, a symptom-check service. '}
                  Your name, contact details and date of birth are not sent. AI can be wrong. You can turn this off at any time.
                  {!paid && !data.triage && ' On the Free plan nothing is sent, even with this on.'}
                </span>
              </span>
            </label>
            {data.ready && (files ? (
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
      </div>
      {error && <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-600">{error}</p>}
    </div>
  );
}
