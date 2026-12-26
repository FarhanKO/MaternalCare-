import { AnimatePresence, motion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { Phone, PhoneOff, Video } from 'lucide-react';
import type { VideoCall } from '@/lib/api';
import { useT } from '@/i18n';

/**
 * A call that is still going while its screen is not open — after a reload,
 * or answered on another device. One bar across the top: go back in, or end.
 */
export function ActiveCallBar({
  call, onRejoin, onEnd,
}: { call: VideoCall | null; onRejoin: (c: VideoCall) => void; onEnd: (c: VideoCall) => void }) {
  const { t } = useT();
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {call && (
        <motion.div
          key={call.id}
          initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 28 }}
          role="status"
          className="fixed inset-x-0 top-3 z-[120] mx-auto flex w-[min(560px,calc(100vw-1.5rem))] items-center gap-3 rounded-2xl bg-emerald-600 px-4 py-2.5 text-white shadow-[0_14px_40px_-10px_rgba(5,150,105,0.7)]"
        >
          <span className="relative grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/15">
            {call.kind === 'audio' ? <Phone className="h-[18px] w-[18px]" /> : <Video className="h-[18px] w-[18px]" />}
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-white" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-bold">
              {call.status === 'ringing' ? t('call.bar.ringing', { name: call.with.name }) : t('call.bar.live', { name: call.with.name })}
            </div>
            <div className="text-[11px] text-white/80">{t('call.bar.hint')}</div>
          </div>
          <button type="button" onClick={() => onEnd(call)} aria-label={t('call.ctl.end')} title={t('call.ctl.end')}
            className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/15 hover:bg-rose-500">
            <PhoneOff className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => onRejoin(call)}
            className="flex-none rounded-xl bg-white px-3.5 py-2 text-[13px] font-bold text-emerald-700 hover:bg-emerald-50">
            {t('call.bar.rejoin')}
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
