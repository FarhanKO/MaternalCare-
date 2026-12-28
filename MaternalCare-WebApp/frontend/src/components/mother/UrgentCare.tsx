import { useState } from 'react';
import { EyeOff, Phone, ShieldAlert } from 'lucide-react';
import {
  afterHeading, atLeast, HELPLINES, type Action, type Finding, type Level,
} from '@clinical';
import { cn } from '@/lib/cn';
import { RELATIONS } from '@/data/sos';
import { useT, type TKey } from '@/i18n';
import { useCallers, withHerNumber } from '@/lib/callers';
import { callDirectly } from '@/lib/directCall';

/**
 * The one thing to read first when something needs a clinician today.
 *
 * Shown at the top of the dashboard and inside the symptom log the moment a
 * danger sign is added. The heading says what to do, each sign adds only what
 * the heading has not said, and two buttons call her own SOS number and the
 * guardian who comes first. It is not a pop-up: a card that can be dismissed is a card that gets dismissed.
 *
 * What she said about violence or harming herself stays folded away, because
 * someone else may be holding this phone.
 */

/** Who to call about something private, beyond the two numbers from her SOS screen. */
const PRIVATE_LINE: Record<string, string> = {
  's:violence': 'violence', 's:self_harm': 'emotional', 's:harm_baby': 'emotional', 's:harm': 'child',
};

/** Somebody at home may be the one hurting her or the child: no button calls a guardian then. */
const NOT_HOME = ['s:violence', 's:harm'];

function Call({ number, label, note, strong, direct }: { number: string; label: string; note?: string; strong?: boolean; direct?: boolean }) {
  return (
    <a
      href={`tel:${number.replace(/[^\d+]/g, '')}`}
      onClick={direct ? callDirectly : undefined}
      className={cn('inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3 py-2 text-[13px] font-bold leading-tight transition active:scale-[0.98]',
        note ? '' : strong ? 'flex-none whitespace-nowrap' : 'min-w-0',
        strong ? 'bg-rose-600 text-white shadow-soft' : 'bg-white/85 text-rose-700 ring-1 ring-rose-500/25')}
    >
      <Phone className="h-4 w-4 flex-none" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {label}
        {note && <span className={cn('block text-[10.5px] font-semibold', strong ? 'text-white/85' : 'text-rose-700/75')}>{note}</span>}
      </span>
    </a>
  );
}

/** A national line that is always the same number. */
export function CallButton({ id, strong }: { id: string; strong?: boolean }) {
  const { t, lang } = useT();
  const line = HELPLINES.find((h) => h.id === id)!;
  return <Call number={line.number} label={t('urgent.call', { number: line.number })} note={line[lang === 'bn' ? 'bn' : 'en']} strong={strong} />;
}

/** The emergency number she set in SOS, and one guardian by name, side by side. */
export function HerCallButtons({ strong = true, guardian = true }: { strong?: boolean; guardian?: boolean }) {
  const { t } = useT();
  const { emergency, guardian: g } = useCallers();
  const relation = g?.relation && (RELATIONS.includes(g.relation) ? t(`rel.${g.relation}` as TKey) : g.relation);
  return (
    <div className="flex max-w-full gap-2">
      <Call direct number={emergency} label={t('urgent.callWho', { who: emergency })} strong={strong} />
      {guardian && g?.phone && <Call direct number={g.phone} label={t('urgent.callWho', { who: relation ? `${g.name} (${relation})` : g.name })} />}
    </div>
  );
}

export function UrgentCare({
  level, action, findings, about, open = false, className,
}: {
  level: Level;
  action: Action;
  findings: Finding[];
  /** the child's name, when this is about the child */
  about?: string;
  /** true where she has just typed it herself, so there is nothing to fold away */
  open?: boolean;
  className?: string;
}) {
  const { t } = useT();
  const { emergency } = useCallers();
  const [shown, setShown] = useState(open);
  if (!atLeast(level, 'today')) return null;

  const urgent = findings.filter((f) => atLeast(f.level, 'today'));
  const plain = urgent.filter((f) => !f.private);
  const secret = urgent.filter((f) => f.private);
  const lines = [...new Set((shown ? secret : []).map((f) => PRIVATE_LINE[f.id]).filter(Boolean))];

  const why = (list: Finding[]) => list.slice(0, 5).map((f) => (
    <li key={f.id} className="rounded-2xl bg-white/75 px-3.5 py-2.5">
      <div className="text-[13px] font-bold text-ink">{f.title}</div>
      {f.text && <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-soft">{afterHeading(f.text)}</p>}
    </li>
  ));

  return (
    <section
      role="alert"
      className={cn('rounded-3xl bg-rose-500/12 p-4 ring-1 ring-rose-500/30 sm:p-5', className)}
    >
      <div className={cn('flex gap-3', plain.some((f) => f.text) && !about ? 'items-center' : 'items-start')}>
        <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl bg-rose-600 text-white">
          <ShieldAlert className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          {about && <div className="text-[12px] font-bold text-rose-700">{about}</div>}
          <h2 className="text-lg font-extrabold leading-snug tracking-tight text-rose-700">{action.label}</h2>
          {/* the signs below say what to do; without one, this sentence does */}
          {!plain.some((f) => f.text) && <p className="mt-0.5 text-[13px] font-medium leading-relaxed text-ink-soft">{withHerNumber(action.text, emergency)}</p>}
        </div>
      </div>

      {plain.length > 0 && <ul className="mt-3 space-y-2">{why(plain)}</ul>}

      {secret.length > 0 && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-expanded={shown}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-2 text-[12.5px] font-bold text-rose-700"
          >
            <EyeOff className="h-4 w-4" />
            {shown ? t('urgent.private.hide') : t('urgent.private.show')}
          </button>
          {shown && <ul className="space-y-2">{why(secret)}</ul>}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <HerCallButtons guardian={!findings.some((f) => NOT_HOME.includes(f.id))} />
        {lines.map((id) => <CallButton key={id} id={id} />)}
      </div>
    </section>
  );
}
