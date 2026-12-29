import { useEffect, useState } from 'react';
import { Baby, Loader2, Stethoscope, Syringe } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import { fmtDay, STATUS, type PlanItem, type VaccinePlan } from '@/data/vaccines';
import { inEnglish } from '@/i18n/translate';

/**
 * The patient's vaccine plan, as the rules worked it out — with the
 * clinician's power to overrule any item.
 *
 * Rules cannot know a scan result, a blood test or what happened at the last
 * dose. Whatever is decided here is applied after the rules on the server, so
 * it wins, and the mother sees it marked as her clinician's decision.
 */

type Decision = 'recommend' | 'not-needed' | 'postpone' | 'given';

const DECISIONS: { value: Decision; label: string }[] = [
  { value: 'recommend', label: 'Recommend' },
  { value: 'not-needed', label: 'Not needed' },
  { value: 'postpone', label: 'Postpone' },
  { value: 'given', label: 'Given elsewhere' },
];

function ItemRow({
  item, patientId, onPlan,
}: { item: PlanItem; patientId: string; onPlan: (p: VaccinePlan) => void }) {
  const [open, setOpen] = useState(false);
  const [decision, setDecision] = useState<Decision>(item.clinician?.decision ?? 'recommend');
  const [note, setNote] = useState(item.clinician?.note ?? '');
  const [until, setUntil] = useState(item.clinician?.until ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = STATUS[item.status];

  const send = async (d: Decision | 'clear') => {
    setBusy(true);
    setError(null);
    try {
      onPlan(await api.decidePatientVaccine(patientId, {
        vaccineId: item.id,
        childId: item.childId,
        decision: d,
        note: note.trim() || null,
        until: d === 'postpone' ? until || null : null,
      }));
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the decision');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/60 bg-white/60 p-3">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-start gap-2.5 text-left">
        <span className="mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-xl bg-peach-500/12 text-peach-700">
          {item.given === 'child' ? <Baby className="h-4 w-4" /> : <Syringe className="h-4 w-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-bold text-ink">{item.name}</span>
            <span className={cn('rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide', s.bg, s.tone)}>{inEnglish(s.label)}</span>
            {item.clinician && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-peach-500/12 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-peach-700">
                <Stethoscope className="h-2.5 w-2.5" /> {item.clinician.by ?? 'clinician'}
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-[11.5px] font-medium leading-relaxed text-ink-muted">{item.reason}</span>
          {item.nextDose && (
            <span className="mt-0.5 block text-[11px] font-semibold text-ink-faint">
              Next: {item.nextDose.label} from {fmtDay(item.nextDose.from)}
            </span>
          )}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-2 border-t border-ink/5 pt-3">
          <div className="flex flex-wrap gap-1.5">
            {DECISIONS.map((d) => (
              <button
                key={d.value}
                onClick={() => setDecision(d.value)}
                aria-pressed={decision === d.value}
                className={cn(
                  'rounded-xl px-2.5 py-1 text-[11.5px] font-bold ring-1 transition',
                  decision === d.value ? 'bg-peach-500/15 text-peach-700 ring-peach-500/30' : 'bg-white text-ink-muted ring-ink/10',
                )}
              >
                {d.label}
              </button>
            ))}
          </div>
          {decision === 'postpone' && (
            <label className="block text-[11px] font-bold text-ink-muted">
              Until
              <input
                type="date"
                value={until}
                onChange={(e) => setUntil(e.target.value)}
                className="mt-1 block w-full rounded-xl border border-ink/10 bg-white px-3 py-1.5 text-[12px] text-ink"
              />
            </label>
          )}
          <input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 280))}
            placeholder="Note for her (optional) — e.g. after the anomaly scan"
            className="block w-full rounded-xl border border-ink/10 bg-white px-3 py-1.5 text-[12px] text-ink"
          />
          {error && <p className="text-[11.5px] font-semibold text-rose-600">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={() => send(decision)}
              disabled={busy || (decision === 'postpone' && !until)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-br from-peach-400 to-peach-600 px-3 py-2 text-[12px] font-bold text-white disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save decision
            </button>
            {item.clinician && (
              <button
                onClick={() => send('clear')}
                disabled={busy}
                className="rounded-xl bg-white px-3 py-2 text-[12px] font-bold text-ink-muted ring-1 ring-ink/10 disabled:opacity-50"
              >
                Back to rules
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function VaccinePlanPanel({ patientId }: { patientId: string }) {
  const [plan, setPlan] = useState<VaccinePlan | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setPlan(null);
    setError(null);
    api.getPatientVaccinePlan(patientId)
      .then((p) => { if (live) setPlan(p); })
      .catch((e) => { if (live) setError(e instanceof Error ? e.message : 'Could not load the plan'); });
    return () => { live = false; };
  }, [patientId]);

  if (error) return <p className="py-8 text-center text-[12px] font-semibold text-rose-600">{error}</p>;
  if (!plan) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-[12px] font-semibold text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading the plan
      </div>
    );
  }

  const unanswered = plan.questions.filter((q) => q.answer === null);

  return (
    <div className="space-y-2">
      <p className="text-[11.5px] font-medium leading-relaxed text-ink-muted">
        Worked out by rules from {plan.schedule}, her record and her answers
        {plan.context.pregnancyWeek !== null ? ` · week ${plan.context.pregnancyWeek}` : ''}.
        Tap an item to overrule it — your decision is shown to her and wins over the rules.
      </p>
      {unanswered.length > 0 && (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[11.5px] font-semibold text-ink-soft ring-1 ring-amber-500/20">
          Not yet answered by her: {unanswered.map((q) => q.text.replace(/\?$/, '')).join('; ')}.
        </p>
      )}

      <div className="px-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-ink-faint">Mother</div>
      {plan.mother.map((it) => <ItemRow key={it.key} item={it} patientId={patientId} onPlan={setPlan} />)}

      {plan.children.map((c) => (
        <div key={c.id} className="space-y-2">
          <div className="px-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-ink-faint">{c.name} · {c.age}</div>
          {c.items.map((it) => <ItemRow key={it.key} item={it} patientId={patientId} onPlan={setPlan} />)}
        </div>
      ))}
    </div>
  );
}
