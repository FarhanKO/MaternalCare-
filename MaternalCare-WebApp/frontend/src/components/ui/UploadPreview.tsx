import { FileText } from 'lucide-react';
import { cn } from '@/lib/cn';
import { DropButton } from '@/components/ui/DropButton';
import type { ReadyFile } from '@/lib/imagePrep';
import { useT } from '@/i18n';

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
  const { t } = useT();
  const shown = whole && file.whole ? file.whole : file;
  return (
    <div>
      <div className="flex items-center gap-2.5">
        {!file.isImage && (
          <span className="grid h-12 w-12 flex-none place-items-center rounded-xl bg-white/70"><FileText className="h-5 w-5 text-ink-faint" /></span>
        )}
        <div className="min-w-0 flex-1 truncate text-[12px] font-bold text-ink">{original.name}</div>
        {onDiscard && <DropButton label={t('files.discardThisFile')} onClick={onDiscard} />}
      </div>

      {file.isImage && (
        <img src={shown.dataUrl} alt={t('files.whatWillBeFiled')} className="mt-2.5 max-h-64 w-full rounded-2xl bg-ink/[0.05] object-contain" />
      )}
      {file.whole && (
        <div className="mt-2 flex gap-1.5" role="group" aria-label={t('files.howToFileThe')}>
          {[{ on: false, label: t('files.croppedToThePage') }, { on: true, label: t('files.wholePhoto') }].map((o) => (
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
