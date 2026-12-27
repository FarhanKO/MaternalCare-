import { ClipboardCheck, Stethoscope } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import type { AiInsightStatus } from '@/lib/api';

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * The cases her doctor is looking at. While one waits she is told that, and
 * what to do if she cannot wait; afterwards she reads her doctor's message.
 * Nothing here is the AI speaking to her.
 */
export function DoctorReviews({ status }: { status: AiInsightStatus | null }) {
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
                ? `A message from ${r.doctor ?? 'your doctor'}${r.about === 'child' ? ' about your child' : ''}`
                : `Your doctor has been asked to look at ${r.about === 'child' ? 'your child’s' : 'your'} recent log`}
            </div>
            {r.message && <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink-soft">{r.message}</p>}
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-muted">
              {r.status === 'shared'
                ? `Sent ${day(r.at)}. Prepared with AI, reviewed by your doctor.`
                : `${r.overdue ? 'They have not answered yet. Message them or book a visit. ' : `Since ${day(r.at)}. `}If you feel worse, do not wait for an answer: call your doctor or go to a hospital.`}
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
            <div className="text-sm font-bold text-ink">Something you logged is worth showing a doctor</div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
              You have no doctor in the app yet. Book one, and they can look at your record.
            </p>
          </div>
        </div>
      )}
    </GlassCard>
  );
}
