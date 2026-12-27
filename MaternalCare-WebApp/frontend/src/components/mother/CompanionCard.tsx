import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircleHeart } from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { GlassCard } from '@/components/ui/GlassCard';
import { api } from '@/lib/api';
import { useT } from '@/i18n';

/** The way in to the companion, for those whose plan has it. Nobody else is shown anything. */
export function CompanionCard({ stage }: { stage: string }) {
  const { t } = useT();
  const navigate = useNavigate();
  const [has, setHas] = useState(false);

  useEffect(() => {
    let gone = false;
    api.getAiPlan()
      .then((d) => { if (!gone) setHas(d.companionReady && d.adult && Boolean(d.plans.find((p) => p.id === d.plan)?.companionPerDay)); })
      .catch(() => { /* the card stays away */ });
    return () => { gone = true; };
  }, []);

  if (!has || stage === 'loss') return null;
  return (
    <GlassCard className="mb-6 flex flex-wrap items-center gap-4 p-5 sm:flex-nowrap">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl bg-brand-500/12 text-brand-700">
        <MessageCircleHeart className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1 basis-[60%] sm:basis-0">
        <div className="text-sm font-bold text-ink">{t('mate.card')}</div>
        <p className="text-[13px] text-ink-soft">{t('mate.cardSub')}</p>
      </div>
      <LiquidButton size="sm" className="w-full flex-none sm:w-auto" onClick={() => navigate('/companion')}>{t('mate.open')}</LiquidButton>
    </GlassCard>
  );
}
