import { FileText, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/components/ui/FileUpload';
import type { ReadyFile } from '@/lib/imagePrep';

const TONE = {
  brand: 'bg-brand-500/15 text-brand-700 ring-brand-500/25',
  peach: 'bg-peach-500/15 text-peach-700 ring-peach-500/25',
};

/**
 * What is about to be filed, large enough to check that it can be read. When a
 * photo was cut to the page, the whole of it is one press away.
 */
export function UploadPreview({ original, file, whole, onWhole, onDiscard, accent = 'brand' }: {
  original: File;
  file: ReadyFile;
  /** showing, and about to file, the photo uncropped */
  whole: boolean;
  onWhole: (whole: boolean) => void;
  /** without it, there is no button to discard */
  onDiscard?: () => void;
  accent?: 'brand' | 'peach';
}) {
  const shown = whole && file.whole ? file.whole : file;
  const smaller = shown.size < original.size * 0.9;
  return (
    <div>
      <div className="flex items-start gap-2.5">
        {!file.isImage && (
          <span className="grid h-12 w-12 flex-none place-items-center rounded-xl bg-white/70"><FileText className="h-5 w-5 text-ink-faint" /></span>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] font-bold text-ink">{original.name}</div>
          <div className="text-[11px] font-semibold text-ink-muted">
            {smaller ? `${formatBytes(original.size)} reduced to ${formatBytes(shown.size)}` : formatBytes(shown.size)}
          </div>
        </div>
        {onDiscard && (
          <button type="button" onClick={onDiscard} aria-label="Discard this file"
            className="grid h-7 w-7 flex-none place-items-center rounded-lg text-ink-faint transition hover:bg-rose-500/10 hover:text-rose-600">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {file.isImage && (
        <img src={shown.dataUrl} alt="What will be filed" className="mt-2.5 max-h-64 w-full rounded-2xl bg-ink/[0.05] object-contain" />
      )}
      {file.whole && (
        <div className="mt-2 flex gap-1.5" role="group" aria-label="How to file the photo">
          {[{ on: false, label: 'Cropped to the page' }, { on: true, label: 'Whole photo' }].map((o) => (
            <button key={o.label} type="button" aria-pressed={whole === o.on} onClick={() => onWhole(o.on)}
              className={cn('flex-1 rounded-xl px-2 py-1.5 text-[11.5px] font-bold ring-1 transition',
                whole === o.on ? TONE[accent] : 'bg-white/70 text-ink-muted ring-transparent hover:text-ink')}>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
