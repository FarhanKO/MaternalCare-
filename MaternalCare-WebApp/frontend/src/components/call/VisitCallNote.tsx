import { Phone } from 'lucide-react';
import type { Appointment } from '@/data/care';
import { useT } from '@/i18n';
import { useCall } from './CallProvider';

/**
 * What a booked consultation says about calls. Only her doctor can start
 * one, so this has nothing to press: it says the call will come to her, or
 * why it cannot.
 */
export function VisitCallNote({ appt }: { appt: Appointment }) {
  const { t } = useT();
  const { capability } = useCall();
  if (capability === null) return null;

  const possible = capability.enabled && appt.doctorCanCall;
  return (
    <div className={`mt-1.5 flex items-start gap-1.5 text-[11px] font-semibold ${possible ? 'text-emerald-700' : 'text-ink-muted'}`}>
      <Phone className="mt-px h-3.5 w-3.5 flex-none" />
      {possible ? t('call.visit.ready')
        : capability.enabled ? t('call.visit.noAccount') : t('call.visit.off')}
    </div>
  );
}
