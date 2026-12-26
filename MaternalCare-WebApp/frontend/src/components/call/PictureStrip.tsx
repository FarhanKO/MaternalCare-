import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImageOff, Loader2, Trash2, X } from 'lucide-react';
import type { CallPicture } from '@/lib/api';
import { cn } from '@/lib/cn';
import { onBack } from '@/lib/backStack';
import { FileImage } from '@/components/ui/FileImage';
import { useT } from '@/i18n';

/** The pictures one side added: small, in a row, each opening large. */
export function PictureStrip({ pictures, dark, onRemove }: {
  pictures: CallPicture[]; dark?: boolean;
  /** only for one's own */
  onRemove?: (id: string) => Promise<void>;
}) {
  const { t } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const shown = pictures.find((p) => p.id === open) ?? null;
  if (!pictures.length) return null;
  return (
    <>
      <ul className="flex flex-none gap-2 overflow-x-auto pb-1">
        {pictures.map((p) => (
          <li key={p.id} className="flex-none">
            <button type="button" onClick={() => setOpen(p.id)} aria-label={t('call.pic.open', { kind: t(`call.pic.kind.${p.kind}`) })}
              className={cn('relative block h-[72px] w-[72px] overflow-hidden rounded-2xl ring-1', dark ? 'bg-black/25 ring-white/35' : 'bg-white ring-ink/15')}>
              {p.available ? <FileImage path={p.url} alt="" className="h-full w-full object-cover object-top" />
                : <ImageOff className="mx-auto h-5 w-5 opacity-60" />}
              <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1 py-0.5 text-center text-[10px] font-bold text-white">{t(`call.pic.kind.${p.kind}`)}</span>
            </button>
          </li>
        ))}
      </ul>
      {shown && <Large picture={shown} onClose={() => setOpen(null)} onRemove={onRemove} />}
    </>
  );
}

function Large({ picture, onClose, onRemove }: { picture: CallPicture; onClose: () => void; onRemove?: (id: string) => Promise<void> }) {
  const { t, locale } = useT();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); latest.current(); } };
    window.addEventListener('keydown', onKey, true);
    const off = onBack(() => { latest.current(); return true; });
    return () => { window.removeEventListener('keydown', onKey, true); off(); };
  }, []);
  const remove = async () => {
    if (!asking) { setAsking(true); return; }
    setBusy(true); setError(null);
    try { await onRemove?.(picture.id); latest.current(); } catch (err) {
      setError(err instanceof Error ? err.message : String(err)); setBusy(false); setAsking(false);
    }
  };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={picture.title} data-picture-dialog className="fixed inset-0 z-[148] flex flex-col bg-[#0b1512] text-white" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <div className="flex flex-none items-center gap-3 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-bold">{t(`call.pic.kind.${picture.kind}`)}</h2>
          <p className="truncate text-[12.5px] text-white/75">
            {new Date(`${picture.takenOn}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}
            {picture.kind !== 'note' && ` · ${t('call.pic.onRecord')}`}
          </p>
        </div>
        {onRemove && (
          <button type="button" onClick={() => { void remove(); }} disabled={busy}
            className={cn('flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold', asking ? 'bg-rose-600 hover:bg-rose-700' : 'bg-white/15 hover:bg-white/25')}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} {t(asking ? 'call.pic.removeSure' : 'call.pic.remove')}
          </button>
        )}
        <button type="button" onClick={onClose} aria-label={t('call.pic.close')} className="grid h-10 w-10 place-items-center rounded-full bg-white/15 hover:bg-white/25"><X className="h-5 w-5" /></button>
      </div>
      {error && <p role="alert" className="mx-4 mb-2 rounded-xl bg-amber-200 px-3 py-2 text-[13px] font-semibold text-amber-950">{error}</p>}
      <div className="min-h-0 flex-1 overflow-auto p-3 [touch-action:pinch-zoom_pan-x_pan-y]">
        {picture.available ? <FileImage path={picture.url} alt={picture.title} className="mx-auto max-h-full max-w-full rounded-xl bg-white object-contain" />
          : <p className="pt-20 text-center text-[14px] text-white/80">{t('call.pic.missing')}</p>}
      </div>
    </div>,
    document.body,
  );
}
