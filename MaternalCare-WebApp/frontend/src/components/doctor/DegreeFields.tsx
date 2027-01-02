import { GraduationCap, Plus } from 'lucide-react';
import { Problem } from '@/components/ui/Problem';
import { PictureSlot } from './PictureSlot';

export interface DegreeDraft { key: number; title: string; file?: string }
/** The server takes twelve in all. */
const MAX = 12;

const field = 'h-12 w-full min-w-0 rounded-2xl border border-ink/10 bg-white/70 px-4 text-[15px] font-medium text-ink outline-none transition-all placeholder:text-ink-faint focus:border-peach-500 focus:bg-white focus:ring-4 focus:ring-peach-500/15';

/**
 * The degrees on the sign-up form: the first one is the basic medical degree
 * and is required. Every picture is optional, and one business card can stand
 * in for all of them.
 */
export function DegreeFields({ degrees, onDegrees, card, onCard, error, problem }: {
  degrees: DegreeDraft[];
  onDegrees: (d: DegreeDraft[]) => void;
  card: string | undefined;
  onCard: (dataUrl: string | undefined) => void;
  error?: string;
  /** the first degree is missing; said under its own box */
  problem?: string;
}) {
  const set = (key: number, over: Partial<DegreeDraft>) => onDegrees(degrees.map((d) => (d.key === key ? { ...d, ...over } : d)));
  return (
    <fieldset className="min-w-0 rounded-2xl border border-ink/10 bg-white/45 p-4 sm:col-span-2">
      <legend className="flex items-center gap-1.5 px-1.5 text-[13px] font-bold text-peach-700"><GraduationCap className="h-4 w-4" /> Your degrees</legend>
      <div className="space-y-4">
        {degrees.map((d, i) => (
          <div key={d.key} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_10rem] sm:gap-3">
            <div className="min-w-0">
              <input className={field} value={d.title} maxLength={120} required={i === 0} onChange={(e) => set(d.key, { title: e.target.value })}
                aria-label={i === 0 ? 'Basic medical degree' : `Degree ${i + 1}`} placeholder={i === 0 ? 'MBBS' : 'FCPS (Obs & Gynae)'} />
              {i === 0 && problem && <Problem text={problem} />}
              {i === 0
                ? !problem && <p className="mt-1 px-1 text-[11.5px] font-medium text-ink-muted">Basic medical degree</p>
                : (
                  <button type="button" onClick={() => onDegrees(degrees.filter((x) => x.key !== d.key))} aria-label={`Remove ${d.title || `degree ${i + 1}`}`}
                    className="mt-0.5 rounded-lg px-1 py-1 text-[12px] font-bold text-ink-muted transition hover:text-rose-600">Remove</button>
                )}
            </div>
            <PictureSlot of={`${d.title || 'degree'} certificate`} has={Boolean(d.file)} onPick={(file) => set(d.key, { file })} onRemove={() => set(d.key, { file: undefined })} className="sm:pt-1" />
          </div>
        ))}
        {degrees.length < MAX && (
          <button type="button" onClick={() => onDegrees([...degrees, { key: Math.max(...degrees.map((d) => d.key)) + 1, title: '' }])}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] font-bold text-peach-700 transition hover:bg-peach-500/10">
            <Plus className="h-4 w-4" /> Add another degree
          </button>
        )}
        <div className="grid grid-cols-1 gap-2 border-t border-ink/10 pt-4 sm:grid-cols-[1fr_10rem] sm:gap-3">
          <div className="min-w-0 px-1">
            <div className="text-[14px] font-bold text-ink">Your business card</div>
            <p className="mt-0.5 text-[12px] font-medium leading-snug text-ink-muted">One photo of a card that lists all your degrees. Easier than a certificate for each.</p>
          </div>
          <PictureSlot of="business card" has={Boolean(card)} onPick={onCard} onRemove={() => onCard(undefined)} />
        </div>
      </div>
      {error && <p role="alert" className="mt-3 px-1 text-[12px] font-semibold text-rose-600">{error}</p>}
    </fieldset>
  );
}
