import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, Images, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { IMAGE_ACCEPT, prepareDocument } from '@/lib/imagePrep';

interface Props {
  /** what the picture is of, read out to a screen reader: "MBBS certificate" */
  of: string;
  /** the picture is there already */
  has: boolean;
  /** what to POST; may take a while and may refuse, with the reason as its message */
  onPick: (dataUrl: string) => void | Promise<void>;
  onRemove?: () => void | Promise<void>;
  /** a photo of a face is not cut to a page */
  crop?: boolean;
  className?: string;
}

/**
 * One optional picture, as a small button beside the thing it shows. The words
 * say both halves: it is not required, and it does help.
 *
 * On a phone the button opens into camera and gallery. A file input alone does
 * not offer the camera there: in the Android app it only opens the files.
 */
export function PictureSlot({ of, has, onPick, onRemove, crop = true, className }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await work(); } catch (err) { if (live.current) setError(err instanceof Error ? err.message : 'That did not work'); } finally { if (live.current) setBusy(false); }
  };

  const picked = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setChoosing(false);
    void run(async () => { const ready = await prepareDocument(file, { crop }); if (live.current) await onPick(ready.dataUrl); });
  };
  const half = 'inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-white/90 px-2 text-[12.5px] font-bold text-ink-soft ring-1 ring-ink/10 transition hover:text-ink';

  return (
    <div className={cn('min-w-0', className)}>
      {choosing && !busy ? (
        <div role="group" aria-label={`A photo: ${of}`} className="flex items-center gap-1">
          <button type="button" autoFocus onClick={() => camera.current?.click()} className={half}><Camera className="h-4 w-4 flex-none" /> Camera</button>
          <button type="button" onClick={() => input.current?.click()} className={half}><Images className="h-4 w-4 flex-none" /> Gallery</button>
          <button type="button" onClick={() => setChoosing(false)} aria-label="Cancel" className="grid h-10 w-8 flex-none place-items-center rounded-xl text-ink-faint hover:text-ink"><X className="h-4 w-4" /></button>
        </div>
      ) : (
      <div className="flex items-center gap-1">
        <button type="button" disabled={busy} onClick={() => (matchMedia('(pointer: coarse)').matches ? setChoosing(true) : input.current?.click())} aria-label={`${has ? 'Replace' : 'Add'} a photo: ${of}`}
          className={cn('inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[12.5px] font-bold ring-1 transition disabled:opacity-60',
            has ? 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/30' : 'bg-white/80 text-ink-soft ring-ink/10 hover:bg-white hover:text-ink')}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : has ? <Check className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
          {busy ? 'Working…' : has ? 'Photo added' : 'Add photo'}
        </button>
        {has && onRemove && !busy && (
          <button type="button" onClick={() => void run(async () => onRemove())} aria-label={`Remove the photo: ${of}`}
            className="grid h-10 w-9 flex-none place-items-center rounded-xl text-ink-faint transition hover:bg-rose-500/10 hover:text-rose-600">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      )}
      <p className={cn('mt-1 text-[11.5px] font-medium', error ? 'text-rose-600' : 'text-ink-muted')} role={error ? 'alert' : undefined}>
        {error ?? 'Optional · best if you upload it'}
      </p>
      <input ref={input} type="file" accept={`${IMAGE_ACCEPT},application/pdf`} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={picked} />
      <input ref={camera} type="file" accept="image/*" capture={crop ? 'environment' : 'user'} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={picked} />
    </div>
  );
}
