import { ClipboardCheck, Stethoscope } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import type { AiInsightStatus } from '@/lib/api';
import { useT } from '@/i18n';

const day = (iso: string, locale?: string) => new Date(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * The cases her doctor is looking at. While one waits she is told that, and
 * what to do if she cannot wait; afterwards she reads her doctor's message.
 * Nothing here is the AI speaking to her.
 */
export function DoctorReviews({ status }: { status: AiInsightStatus | null }) {
  const { t, locale } = useT();
  if (!status || (!status.reviews.length && !status.noDoctor)) return null;
  return (
    <GlassCard className="mb-6 space-y-4 p-5">
      {status.reviews.map((r) => (
        <div key={r.id} className="flex items-start gap-3">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-brand-500/12 text-brand-700">
            {r.status === 'shared' ? <ClipboardCheck className="h-[18px] w-[18px]" /> : <Stethoscope className="h-[18px] w-[18px]" />}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-ink">
              {r.status === 'shared'
                ? t('reviews.aMessageFrom', { x: r.doctor ?? t('reviews.yourDoctor'), x2: r.about === 'child' ? t('reviews.aboutYourChild') : '' })
                : t('reviews.yourDoctorHasBeen', { x: r.about === 'child' ? t('reviews.yourChilds') : t('reviews.your') })}
            </div>
            {r.message && <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink-soft">{r.message}</p>}
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-muted">
              {r.status === 'shared'
                ? t('reviews.sentPreparedWithAi', { at: day(r.at, locale) })
                : t('reviews.ifYouFeelWorse', { x: r.overdue ? t('reviews.theyHaveNotAnswered') : t('reviews.since', { at: day(r.at, locale) }) })}
            </p>
          </div>
        </div>
      ))}
      {status.noDoctor && (
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-amber-500/15 text-amber-700">
            <Stethoscope className="h-[18px] w-[18px]" />
          </span>
          <div>
            <div className="text-sm font-bold text-ink">{t('reviews.somethingYouLoggedIs')}</div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
              {t('reviews.youHaveNoDoctor')}
            </p>
          </div>
        </div>
      )}
    </GlassCard>
  );
}
