import { useEffect, useState, type ReactNode } from 'react';
import { CalendarDays, Check, ChevronDown, FileText, Wand2, X } from 'lucide-react';
import { FileUpload, formatBytes, type PickedFile } from '@/components/ui/FileUpload';
import { UploadPreview } from '@/components/ui/UploadPreview';
import { cn } from '@/lib/cn';
import { todayISO, type DetectedDate } from '@/lib/fileDate';

/**
 * Adding papers to a record: choose one or many, check them, file them all.
 *
 * Nothing is sent before it has been seen here, so a wrong date or a bad crop
 * is put right first. One file is shown large; several are a list whose
 * pictures open one at a time.
 */

export interface FileToSave { title: string; dataUrl: string; originalName: string; takenOn: string }

interface Item extends PickedFile {
  key: string;
  title: string;
  takenOn: string;
  detected?: DetectedDate;
  /** the uncropped photo was chosen */
  whole: boolean;
  error?: string;
}

interface Props {
  accent?: 'brand' | 'peach';
  label: string;
  hint: string;
  /** what one of these is, for the labels and the button: "prescription", "file" */
  noun: string;
  placeholder: string;
  submit: { idle: string; busy: string };
  /** a first guess at the title */
  titleFor: (name: string) => string;
  /** a first guess at the date; today without it */
  dateFor?: (file: File) => Promise<DetectedDate>;
  /** `key` is the same one `below` was given */
  save: (file: FileToSave, key: string) => Promise<unknown>;
  /** at least one was saved */
  onSaved: () => void | Promise<void>;
  /** files are waiting here to be checked */
  onReview?: (reviewing: boolean) => void;
  /** a choice that applies to all of them */
  children?: ReactNode;
  /** something of its own under each file; `setDate` fills in the date unless she has changed it */
  below?: (file: { key: string; dataUrl: string; takenOn: string }, setDate: (date: string, label: string) => void) => ReactNode;
  /** why they cannot be added yet; the button waits while it is there */
  hold?: ReactNode;
}

const TONE = {
  brand: { box: 'border-brand-500/25 bg-brand-500/[0.06]', button: 'bg-brand-500 hover:bg-brand-600', link: 'text-brand-700', field: 'focus-within:border-brand-400' },
  peach: { box: 'border-peach-500/25 bg-peach-500/[0.06]', button: 'bg-peach-500 hover:bg-peach-600', link: 'text-peach-700', field: 'focus-within:border-peach-400' },
};

const keyOf = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
const shownOf = (i: Item) => (i.whole && i.ready.whole ? i.ready.whole : i.ready);

export function AddFiles({
  accent = 'brand', label, hint, noun, placeholder, submit, titleFor, dateFor, save, onSaved, onReview, children, below, hold,
}: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState<{ now: number; of: number } | null>(null);
  const tone = TONE[accent];
  const several = items.length > 1;
  const reviewing = items.length > 0;

  useEffect(() => { onReview?.(reviewing); }, [reviewing, onReview]);

  const stage = async (picked: PickedFile[]) => {
    const made = await Promise.all(picked.map(async ({ file, ready }): Promise<Item> => {
      // from the file as chosen: preparing it drops the date a camera wrote in
      const detected = await dateFor?.(file);
      return { file, ready, key: keyOf(file), title: titleFor(file.name), takenOn: detected?.date ?? todayISO(), detected, whole: false };
    }));
    // the same photo chosen twice is one paper
    setItems((now) => {
      const all = [...now];
      for (const m of made) if (!all.some((i) => i.key === m.key)) all.push(m);
      return all;
    });
  };

  const change = (key: string, to: Partial<Item>) => setItems((now) => now.map((i) => (i.key === key ? { ...i, ...to } : i)));
  const drop = (key: string) => setItems((now) => now.filter((i) => i.key !== key));

  const confirm = async () => {
    const batch = items;
    let saved = 0;
    for (const [n, item] of batch.entries()) {
      setSaving({ now: n + 1, of: batch.length });
      try {
        await save({ title: item.title.trim(), dataUrl: shownOf(item).dataUrl, originalName: item.ready.name, takenOn: item.takenOn }, item.key);
        saved += 1;
        drop(item.key);
      } catch (e) {
        // the others still go; this one stays here to be tried again
        change(item.key, { error: (e as Error).message });
      }
    }
    setSaving(null);
    if (saved) await onSaved();
  };

  const setDate = (key: string) => (date: string, label: string) => setItems((now) => now.map((i) => (
    i.key === key && i.takenOn === (i.detected?.date ?? todayISO()) ? { ...i, takenOn: date, detected: { date, label, source: 'pdf' } } : i)));

  const total = items.reduce((sum, i) => sum + shownOf(i).size, 0);
  const before = items.reduce((sum, i) => sum + i.file.size, 0);
  const sameDate = items.every((i) => i.takenOn === items[0]?.takenOn);

  return (
    <div className={cn(reviewing && ['rounded-3xl border p-3', tone.box])}>
      {several && (
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 px-1">
          <span className="text-[12.5px] font-bold text-ink">{items.length} {noun}s to check</span>
          <span className="text-[11px] font-semibold text-ink-muted">
            {total < before * 0.9 ? `${formatBytes(before)} reduced to ${formatBytes(total)}` : formatBytes(total)}
          </span>
        </div>
      )}
      {reviewing && children}

      {reviewing && <ul className={cn(several && 'space-y-2')} aria-label={several ? `${noun}s to check` : undefined}>
        {items.map((item, n) => {
          const large = !several || open === item.key;
          const name = several ? `${noun} ${n + 1}` : `this ${noun}`;
          return (
            <li key={item.key} className={cn(several && 'rounded-2xl bg-white/60 p-2 ring-1 ring-white/70')}>
              {!several && (
                <UploadPreview original={item.file} file={item.ready} whole={item.whole} accent={accent}
                  onWhole={(whole) => change(item.key, { whole })} onDiscard={() => drop(item.key)} />
              )}
              <div className={cn(several && 'flex items-start gap-2')}>
                {several && (
                  <button type="button" onClick={() => setOpen(large ? null : item.key)} aria-expanded={large}
                    aria-label={`Look at ${name}`}
                    className="relative grid h-[76px] w-14 flex-none place-items-center overflow-hidden rounded-xl bg-ink/[0.06]">
                    {item.ready.isImage
                      ? <img src={shownOf(item).dataUrl} alt="" className="h-full w-full object-cover object-top" />
                      : <FileText className="h-5 w-5 text-ink-faint" />}
                    <span className="absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-ink-soft">
                      <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', large && 'rotate-180')} />
                    </span>
                  </button>
                )}
                <div className="min-w-0 flex-1">
                  <input
                    value={item.title}
                    onChange={(e) => change(item.key, { title: e.target.value })}
                    placeholder={placeholder}
                    maxLength={160}
                    aria-label={`What ${name} is`}
                    className={cn('h-9 w-full rounded-xl border border-white/60 bg-white/80 px-3 text-[12px] font-medium text-ink outline-none transition placeholder:text-ink-faint focus:border-brand-400', !several && 'mt-2.5')}
                  />
                  {/* the date is a guess from the file, never read off the paper, so it can always be changed */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <label className={cn('flex items-center gap-1.5 rounded-xl border border-white/60 bg-white/80 px-2.5', tone.field)}>
                      <CalendarDays className="h-3.5 w-3.5 flex-none text-ink-faint" />
                      <input
                        type="date" value={item.takenOn} max={todayISO()}
                        onChange={(e) => change(item.key, { takenOn: e.target.value || todayISO() })}
                        aria-label={`Date on ${name}`}
                        className="h-8 bg-transparent text-[12px] font-semibold text-ink outline-none"
                      />
                    </label>
                    {item.detected && (
                      <span className={cn('inline-flex items-center gap-1 text-[10px] font-bold', item.takenOn === item.detected.date ? tone.link : 'text-ink-faint')}>
                        {item.takenOn === item.detected.date ? <><Wand2 className="h-3 w-3" /> Dated {item.detected.label}</> : 'Date set by you'}
                      </span>
                    )}
                  </div>
                  {several && n === 0 && !sameDate && (
                    <button type="button" onClick={() => setItems((now) => now.map((i) => ({ ...i, takenOn: item.takenOn })))}
                      className={cn('mt-1 text-[11px] font-bold underline-offset-2 hover:underline', tone.link)}>
                      Use this date for all
                    </button>
                  )}
                </div>
                {several && (
                  <button type="button" onClick={() => drop(item.key)} aria-label={`Leave out ${name}`}
                    className="grid h-8 w-8 flex-none place-items-center rounded-lg text-ink-faint transition hover:bg-rose-500/10 hover:text-rose-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {several && large && (
                <div className="mt-2">
                  <UploadPreview original={item.file} file={item.ready} whole={item.whole} accent={accent}
                    onWhole={(whole) => change(item.key, { whole })} />
                </div>
              )}
              {below?.({ key: item.key, dataUrl: shownOf(item).dataUrl, takenOn: item.takenOn }, setDate(item.key))}
              {item.error && (
                <div role="alert" className="mt-2 rounded-xl bg-rose-500/10 px-3 py-2 text-[11px] font-bold text-rose-700 ring-1 ring-rose-500/25">
                  Not added: {item.error}
                </div>
              )}
            </li>
          );
        })}
      </ul>}

      {/* one box throughout, so that what it says about a file it could not open
          is still there once the others are listed */}
      <div className={cn(reviewing && 'mt-2')} hidden={Boolean(saving)}>
        <FileUpload compact={reviewing} onFiles={stage} accent={accent} label={label} hint={hint} />
      </div>

      {reviewing && hold && !saving && <div role="status" className="mt-2.5 px-1 text-right text-[12px] font-semibold text-ink-soft">{hold}</div>}
      {reviewing && <div className="mt-2.5 flex items-center justify-end gap-2">
        <button type="button" onClick={() => setItems([])} disabled={Boolean(saving)}
          className="rounded-xl px-3 py-2 text-[12px] font-bold text-ink-muted transition hover:text-ink disabled:opacity-60">
          Cancel
        </button>
        <button type="button" onClick={() => void confirm()} disabled={Boolean(saving || hold)}
          className={cn('inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-bold text-white transition disabled:opacity-60', tone.button)}>
          <Check className="h-3.5 w-3.5" />
          {saving
            ? `${submit.busy}${saving.of > 1 ? ` ${saving.now} of ${saving.of}` : ''}…`
            : `${submit.idle}${several ? ` (${items.length})` : ''}`}
        </button>
      </div>}
    </div>
  );
}
