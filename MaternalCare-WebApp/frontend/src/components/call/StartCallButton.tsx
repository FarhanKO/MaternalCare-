import { Phone, Video } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { CallKind } from '@/lib/api';
import { useCall } from './CallProvider';
import { useT } from '@/i18n';

/**
 * The clinician's way into a call: one button for audio, one for video. Only
 * clinicians get them: a mother's portal never renders these, and the server
 * refuses a call from anyone else.
 */
export function StartCallButton({
  patient, appointmentId, variant = 'full', className,
}: {
  patient: { id: string; name: string };
  appointmentId?: string | null;
  variant?: 'full' | 'icon' | 'chip';
  className?: string;
}) {
  const { t } = useT();
  const { role, capability, inCall, startCall } = useCall();
  if (role !== 'doctor') return null;

  const off = capability !== null && !capability.enabled;
  const disabled = inCall || off;

  const button = (kind: CallKind) => {
    const Icon = kind === 'video' ? Video : Phone;
    const word = kind === 'video' ? t('startCall.video') : t('startCall.audio');
    const why = off ? t('startCall.callsAreNotSet')
      : inCall ? t('startCall.youAreAlreadyOn') : t('startCall.call', { word, name: patient.name });
    const go = (e: React.MouseEvent) => {
      e.stopPropagation();
      startCall(patient, kind, appointmentId);
    };
    const shared = { type: 'button' as const, onClick: go, disabled, title: why, 'aria-label': why };

    if (variant === 'icon') {
      return (
        <button key={kind} {...shared}
          className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:opacity-40">
          <Icon className="h-4 w-4" />
        </button>
      );
    }
    if (variant === 'chip') {
      return (
        <button key={kind} {...shared}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/12 px-2.5 py-1.5 text-[11.5px] font-bold text-emerald-800 ring-1 ring-emerald-500/20 transition hover:bg-emerald-600 hover:text-white disabled:opacity-40 disabled:hover:bg-emerald-500/12 disabled:hover:text-emerald-800">
          <Icon className="h-4 w-4" /> {word}
        </button>
      );
    }
    return (
      <button key={kind} {...shared}
        className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-45">
        <Icon className="h-[18px] w-[18px]" />{' '}{t('startCall.call2', { word })}
      </button>
    );
  };

  return (
    <div className={cn('flex items-center', variant === 'full' ? 'flex-wrap gap-2' : 'flex-none gap-1.5', className)}>
      {button('audio')}
      {button('video')}
      {variant === 'full' && off && (
        <p className="w-full text-center text-[11.5px] font-semibold text-ink-muted">{t('startCall.callsAreNotSet2')}</p>
      )}
    </div>
  );
}
