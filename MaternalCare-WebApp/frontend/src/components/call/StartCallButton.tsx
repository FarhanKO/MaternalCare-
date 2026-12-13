import { Loader2, Video } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { useCall } from './CallProvider';

/**
 * The clinician's way into a call. Only clinicians get one: a mother's
 * portal never renders it, and the server refuses a call from anyone else.
 */
export function StartCallButton({
  patient, appointmentId, variant = 'full', className,
}: {
  patient: { id: string; name: string };
  appointmentId?: string | null;
  variant?: 'full' | 'icon' | 'chip';
  className?: string;
}) {
  const { role, capability, inCall, startCall } = useCall();
  const [busy, setBusy] = useState(false);
  if (role !== 'doctor') return null;

  const off = capability !== null && !capability.enabled;
  const disabled = busy || inCall || off;
  const why = off ? 'Video calls are not set up on the server yet' : inCall ? 'You are already on a call' : `Video call ${patient.name}`;

  const go = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setBusy(true);
    try { await startCall(patient, appointmentId); } finally { setBusy(false); }
  };

  const icon = busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />;

  if (variant === 'icon') {
    return (
      <button type="button" onClick={go} disabled={disabled} aria-label={why} title={why}
        className={cn('grid h-9 w-9 place-items-center rounded-xl bg-emerald-500 text-white shadow-[0_8px_20px_-6px_rgba(16,185,129,0.7)] transition hover:bg-emerald-600 disabled:opacity-40 disabled:shadow-none', className)}>
        {icon}
      </button>
    );
  }
  if (variant === 'chip') {
    return (
      <button type="button" onClick={go} disabled={disabled} title={why}
        className={cn('inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/12 px-2.5 py-1.5 text-[11.5px] font-bold text-emerald-700 ring-1 ring-emerald-500/20 transition hover:bg-emerald-500 hover:text-white disabled:opacity-40 disabled:hover:bg-emerald-500/12 disabled:hover:text-emerald-700', className)}>
        {icon} Call
      </button>
    );
  }
  return (
    <button type="button" onClick={go} disabled={disabled} title={why}
      className={cn('inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-[0_10px_30px_-8px_rgba(5,150,105,0.55)] transition hover:brightness-105 disabled:opacity-45 disabled:shadow-none', className)}>
      {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Video className="h-[18px] w-[18px]" />}
      {off ? 'Video calls not set up' : 'Start video call'}
    </button>
  );
}
