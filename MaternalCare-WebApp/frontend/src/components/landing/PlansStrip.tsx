import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { Reveal } from '@/components/ui/Reveal';
import { useT } from '@/i18n';

/** One line on the home page that leads to the prices. */
export function PlansStrip() {
  const { t } = useT();
  const navigate = useNavigate();
  return (
    <section className="px-4 py-8">
      <Reveal className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-5 rounded-3xl glass-strong p-6 shadow-soft sm:flex-row sm:items-center sm:p-8">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('plans.strip')}</h2>
          <p className="mt-1 text-ink-soft">{t('plans.stripSub')}</p>
        </div>
        <LiquidButton
          className="flex-none" iconRight={<ArrowRight className="h-[18px] w-[18px]" />}
          onClick={() => { navigate('/plans'); window.scrollTo({ top: 0 }); }}
        >
          {t('plans.see')}
        </LiquidButton>
      </Reveal>
    </section>
  );
}
