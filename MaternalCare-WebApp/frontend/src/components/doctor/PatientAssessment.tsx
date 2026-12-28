import { useEffect, useId, useState } from 'react';
import { Brain } from 'lucide-react';
import {
  DetailsButton, Fold, RiskLine, Topics, WhatToDo,
} from '@/components/ui/Assessment';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import type { RiskView } from '@/data/records';

/**
 * The same assessment she sees, for her doctor, with the trained forest's
 * reading under it as a second opinion. The forest can point out concern the
 * rules missed. It is never used to play a warning down.
 */

const FIELD: Record<string, string> = {
  age: 'age', systolic: 'blood pressure', diastolic: 'blood pressure', sugar: 'blood sugar', tempC: 'temperature', heartBpm: 'pulse',
};
const BAR = { low: 'bg-emerald-500', medium: 'bg-amber-500', high: 'bg-rose-500' } as const;
const named = (fields: string[]) => [...new Set(fields.map((f) => FIELD[f] ?? f))].join(', ');

function SecondOpinion({ risk }: { risk: RiskView }) {
  const { model, comparison } = risk;
  if (!model) return null;
  const higher = comparison.agreement === 'model-higher';
  return (
    <div className={cn('mt-3 rounded-2xl px-3.5 py-3 ring-1', higher ? 'bg-amber-500/10 ring-amber-500/30' : 'bg-white/55 ring-ink/[0.07]')}>
      <div className="flex items-center gap-2">
        <Brain className="h-4 w-4 flex-none text-ink-muted" aria-hidden="true" />
        <span className="text-[13px] font-bold text-ink">Second opinion: trained model</span>
      </div>
      {model.available ? (
        <>
          <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-ink/[0.07]" aria-hidden="true">
            {(['low', 'medium', 'high'] as const).map((k) => (
              <span key={k} className={BAR[k]} style={{ width: `${(model.probabilities?.[k] ?? 0) * 100}%` }} />
            ))}
          </div>
          <p className="mt-1.5 text-[12.5px] font-semibold text-ink">
            {(['low', 'medium', 'high'] as const).map((k) => `${k} ${Math.round((model.probabilities?.[k] ?? 0) * 100)}%`).join(' · ')}
          </p>
          {comparison.note && <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">{comparison.note}</p>}
          <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">
            Random forest, {model.quality?.trained_on_rows} clinic records. In testing it found {Math.round((model.quality?.high_risk_recall ?? 0) * 100)}% of high-risk women.
            {(model.imputed?.length ?? 0) > 0 && ' No pulse was logged, so a typical one was used.'}
            {(model.clamped?.length ?? 0) > 0 && ` Lower than any it was trained on, so its lowest known value was used: ${named(model.clamped!.map((c) => c.field))}.`}
          </p>
        </>
      ) : (
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
          {model.missing
            ? `Not asked. It needs a recent ${named(model.missing)}.`
            : `Not asked. The ${named([model.field ?? 'systolic'])} is outside anything it was trained on.`}
        </p>
      )}
    </div>
  );
}

/** Give it `key={patient.id}`, so one patient's answer never shows under another. */
export function PatientAssessment({ patientId }: { patientId: string }) {
  const [risk, setRisk] = useState<RiskView | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const details = useId();

  useEffect(() => {
    let cancelled = false;
    api.getPatientRisk(patientId)
      .then((r) => { if (!cancelled) setRisk(r); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [patientId]);

  if (!risk) {
    return (
      <p className="mt-4 rounded-2xl bg-white/55 px-4 py-5 text-center text-[12.5px] font-semibold text-ink-muted">
        {failed ? 'The assessment could not be loaded.' : 'Loading the assessment'}
      </p>
    );
  }

  return (
    <section className="mt-4">
      <h3 className="text-[13px] font-bold text-ink">Assessment</h3>
      <div className="mt-2 space-y-3">
        {risk.card.people.map((p) => (
          <div key={p.who} className="rounded-2xl border border-white/60 bg-white/55 p-3.5">
            {risk.card.people.length > 1 && <div className="mb-1 text-[12px] font-bold text-ink-muted">{p.name ?? 'Herself'}</div>}
            <RiskLine person={p} small />
            <div className="mt-3"><WhatToDo person={p} /></div>
          </div>
        ))}
      </div>
      <div className="mt-1">
        <DetailsButton open={open} controls={details} onClick={() => setOpen((v) => !v)} />
        <Fold open={open} id={details}>
          <Topics people={risk.card.people} topics={risk.card.topics} />
        </Fold>
      </div>
      <SecondOpinion risk={risk} />
    </section>
  );
}
