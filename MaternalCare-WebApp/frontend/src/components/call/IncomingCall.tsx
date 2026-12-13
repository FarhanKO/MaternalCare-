import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Phone, PhoneOff, Stethoscope, Video } from 'lucide-react';
import type { VideoCall } from '@/lib/api';
import { useT } from '@/i18n';

const initials = (name: string) => name.replace(/^Dr\.?\s+/i, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

/**
 * A soft two-note ring from the Web Audio API — no sound file to ship. A
 * browser that has not had a tap on the page yet may refuse to play it; the
 * screen and the vibration still say a call is coming.
 */
function useRingtone(on: boolean) {
  useEffect(() => {
    if (!on) return undefined;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return undefined;
    const ctx = new Ctx();
    let stopped = false;
    const ring = () => {
      if (stopped || ctx.state === 'closed') return;
      const t0 = ctx.currentTime;
      [[660, 0], [880, 0.18], [660, 0.9], [880, 1.08]].forEach(([f, at]) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0, t0 + at);
        gain.gain.linearRampToValueAtTime(0.12, t0 + at + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.32);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0 + at);
        osc.stop(t0 + at + 0.35);
      });
    };
    void ctx.resume().catch(() => {});
    ring();
    const id = window.setInterval(ring, 3000);
    navigator.vibrate?.([500, 250, 500, 250, 500]);
    const buzz = window.setInterval(() => navigator.vibrate?.([500, 250, 500]), 3000);
    return () => {
      stopped = true;
      window.clearInterval(id);
      window.clearInterval(buzz);
      navigator.vibrate?.(0);
      void ctx.close().catch(() => {});
    };
  }, [on]);
}

/** "Dr. Rahman is calling" — answer or decline. Shown over whatever she is doing. */
export function IncomingCall({
  call, onAnswer, onDecline,
}: { call: VideoCall | null; onAnswer: (c: VideoCall) => void; onDecline: (c: VideoCall) => void }) {
  const { t } = useT();
  const [now, setNow] = useState(Date.now());
  useRingtone(Boolean(call));
  useEffect(() => {
    if (!call) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [call]);

  if (typeof document === 'undefined') return null;
  const total = call?.ringsUntil && call.createdAt ? Date.parse(call.ringsUntil) - Date.parse(call.createdAt) : 1;
  const left = call?.ringsUntil ? Math.max(0, Date.parse(call.ringsUntil) - now) : 0;

  return createPortal(
    <AnimatePresence>
      {call && (
        <motion.div
          key={call.id}
          className="fixed inset-0 z-[135] flex items-end justify-center p-4 sm:items-center"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }}
          role="alertdialog" aria-modal="true" aria-label={t('call.incoming.aria', { name: call.with.name })}
        >
          <div className="absolute inset-0 bg-[#0b1020]/70 backdrop-blur-md" />
          <motion.div
            initial={{ y: 40, scale: 0.96, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            className="relative w-full max-w-sm overflow-hidden rounded-[32px] bg-gradient-to-b from-[#1c2a5c] via-[#16204a] to-[#0f1736] px-6 pb-7 pt-8 text-center text-white shadow-[0_40px_120px_-20px_rgba(15,23,54,0.9)] ring-1 ring-white/10"
          >
            <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-sky-400/25 blur-3xl" />

            <div className="relative mx-auto inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-sky-100">
              <Video className="h-3.5 w-3.5" /> {t('call.incoming.kind')}
            </div>

            <div className="relative mx-auto mt-7 h-28 w-28">
              {[0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className="absolute inset-0 rounded-full bg-emerald-400/25"
                  initial={{ scale: 1, opacity: 0.7 }}
                  animate={{ scale: 1.9, opacity: 0 }}
                  transition={{ duration: 2, repeat: Infinity, delay: i * 0.65, ease: 'easeOut' }}
                />
              ))}
              <span className="relative grid h-28 w-28 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-rose-400 text-3xl font-extrabold ring-4 ring-white/15">
                {initials(call.with.name)}
              </span>
            </div>

            <div className="relative mt-6 text-2xl font-extrabold tracking-tight">{call.with.name}</div>
            {call.with.specialty && (
              <div className="relative mt-1 flex items-center justify-center gap-1.5 text-[13px] text-white/65">
                <Stethoscope className="h-3.5 w-3.5" /> {call.with.specialty}
              </div>
            )}
            <div className="relative mt-3 text-[14px] text-white/80">{t('call.incoming.line')}</div>

            {/* how long it will keep ringing */}
            <div className="relative mx-auto mt-5 h-1 w-40 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-emerald-400 transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, (left / total) * 100))}%` }} />
            </div>

            <div className="relative mt-8 flex items-start justify-center gap-14">
              <div className="flex flex-col items-center gap-2">
                <motion.button
                  type="button" whileTap={{ scale: 0.9 }}
                  onClick={() => onDecline(call)}
                  aria-label={t('call.incoming.decline')}
                  className="grid h-16 w-16 place-items-center rounded-full bg-rose-500 shadow-[0_12px_30px_-6px_rgba(244,63,94,0.7)] hover:bg-rose-600"
                >
                  <PhoneOff className="h-7 w-7" />
                </motion.button>
                <span className="text-[12px] font-semibold text-white/70">{t('call.incoming.decline')}</span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <motion.button
                  type="button" whileTap={{ scale: 0.9 }}
                  animate={{ y: [0, -4, 0] }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                  onClick={() => onAnswer(call)}
                  aria-label={t('call.incoming.accept')}
                  className="grid h-16 w-16 place-items-center rounded-full bg-emerald-500 shadow-[0_12px_30px_-6px_rgba(16,185,129,0.75)] hover:bg-emerald-600"
                >
                  <Phone className="h-7 w-7" />
                </motion.button>
                <span className="text-[12px] font-semibold text-white/70">{t('call.incoming.accept')}</span>
              </div>
            </div>
            <p className="relative mt-6 text-[11px] text-white/45">{t('call.incoming.note')}</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
