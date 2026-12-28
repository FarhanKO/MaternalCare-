import { useEffect, useId, useState } from 'react';
import { Info } from 'lucide-react';
import { atLeast } from '@clinical';
import {
  DetailsButton, Fold, RiskLine, Topics, WhatToDo,
} from '@/components/ui/Assessment';
import { CallButton } from '@/components/mother/UrgentCare';
import { GlassCard } from '@/components/ui/GlassCard';
import { Reveal } from '@/components/ui/Reveal';
import { api } from '@/lib/api';
import type { RiskView } from '@/data/records';
import { useT } from '@/i18n';

/**
 * Her assessment, the same card at every stage.
 *
 * It opens with one line showing how much risk and one sentence saying what
 * to do. What that was judged from is folded away behind a button, and each
 * topic folds again. Whoever needs someone soonest, she or her child, comes
 * first; the other gets a short line underneath.
 *
 * The trained forest is not here. Her doctor sees it as a second opinion.
 *
 * `stamp` changes after every save, so the answer is never the one from before it.
 */
export function RiskPanel({ stamp = 0 }: { stamp?: number | string }) {
  const { t, lang } = useT();
  const [risk, setRisk] = useState<RiskView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [open, setOpen] = useState(false);
  const details = useId();

  useEffect(() => {
    let cancelled = false;
    api.getRisk(lang)
      .then((r) => { if (!cancelled) { setRisk(r); setState('ready'); } })
      .catch(() => { if (!cancelled) setState('offline'); });
    return () => { cancelled = true; };
  }, [stamp, lang]);

  if (state !== 'ready' || !risk?.card) {
    return (
      <div className="mt-9">
        <GlassCard className="p-6">
          <p className="py-6 text-center text-[13px] font-semibold text-ink-muted">
            {state === 'loading' ? t('common.loading') : t('plan.needsRecord')}
          </p>
        </GlassCard>
      </div>
    );
  }

  const { people, topics } = risk.card;
  const [first, ...others] = people;

  return (
    <div className="mt-9">
      <Reveal className="mb-4">
        <h2 className="text-lg font-extrabold tracking-tight text-ink">{t('risk.title')}</h2>
        <p className="text-sm text-ink-muted">{t('risk.subtitle')}</p>
      </Reveal>

      <Reveal>
        <GlassCard className="max-w-2xl p-5 sm:p-6">
          {people.length > 1 && (
            <div className="mb-1 text-[13px] font-bold text-ink-muted">{first.name ?? t('risk.you')}</div>
          )}
          <RiskLine person={first} />
          <div className="mt-4">
            <WhatToDo person={first}>
              {atLeast(first.urgency, 'today') && (
                <div className="mt-3">
                  <CallButton id={first.urgency === 'emergency' ? 'emergency' : 'health'} strong />
                </div>
              )}
            </WhatToDo>
          </div>

          {others.map((p) => (
            <div key={p.who} className="mt-4 rounded-2xl bg-white/55 px-4 py-3">
              <div className="text-[12px] font-bold text-ink-muted">{p.name ?? t('risk.you')}</div>
              <RiskLine person={p} small />
              <p className="mt-1.5 text-[13px] font-semibold leading-relaxed text-ink-soft">
                {[p.action.label, ...p.reasons].join(' · ')}
              </p>
            </div>
          ))}

          <div className="mt-3 border-t border-ink/[0.07] pt-2">
            <DetailsButton open={open} controls={details} onClick={() => setOpen((v) => !v)} />
            <Fold open={open} id={details}>
              <div className="pb-1 pt-1">
                <Topics people={people} topics={topics} />
                <p className="mt-3 flex items-start gap-1.5 px-1 text-[12px] font-medium leading-relaxed text-ink-muted">
                  <Info className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
                  {t('risk.disclaimer')}
                </p>
              </div>
            </Fold>
          </div>
        </GlassCard>
      </Reveal>
    </div>
  );
}
