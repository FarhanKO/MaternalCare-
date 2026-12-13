import { Lock, Video } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Reveal } from '@/components/ui/Reveal';
import { useT } from '@/i18n';
import { CallHistory } from './CallHistory';

/**
 * Her side of video consultations. She never starts one: her clinician
 * calls, and this card keeps the calls and her own notes on them.
 */
export function MotherCallsCard() {
  const { t } = useT();
  return (
    <Reveal>
      <GlassCard float className="p-5">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <Video className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-ink">{t('call.card.title')}</div>
            <div className="flex items-center gap-1 text-[11px] text-ink-muted">
              <Lock className="h-3 w-3 flex-none" /> {t('call.card.sub')}
            </div>
          </div>
        </div>
        <div className="mt-3">
          <CallHistory empty={t('call.card.empty')} limit={6} />
        </div>
      </GlassCard>
    </Reveal>
  );
}
