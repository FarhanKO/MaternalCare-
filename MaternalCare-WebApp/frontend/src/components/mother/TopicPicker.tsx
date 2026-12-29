import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Apple, Baby, CalendarHeart, Check, ChevronDown, Flower2, HeartHandshake, Luggage, Moon, SlidersHorizontal, Smile, Tag, Thermometer, X, type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { onBack } from '@/lib/backStack';
import { useT } from '@/i18n';
import { savedName, type TFn, type TKey } from '@/i18n/translate';

/** What a question may be filed under. `name` is what the database keeps, so changing one orphans the posts under it. */
interface Topic { name: string; color: string; icon?: LucideIcon; mark?: string }
const GROUPS: { title: TKey; topics: Topic[] }[] = [
  {
    title: 'topics.stage',
    topics: [
      { name: 'Planning', color: '#7c5cf0', icon: CalendarHeart },
      { name: 'Pregnancy', color: '#d9487d', icon: Flower2 },
      { name: 'First trimester', color: '#3f66f0', mark: '1' },
      { name: 'Second trimester', color: '#3f66f0', mark: '2' },
      { name: 'Third trimester', color: '#3f66f0', mark: '3' },
      { name: 'Birth prep', color: '#c2570c', icon: Luggage },
      { name: 'New mother', color: '#d9487d', icon: HeartHandshake },
      { name: 'Baby care', color: '#0f8a6d', icon: Baby },
    ],
  },
  {
    title: 'topics.about',
    topics: [
      { name: 'Sleep', color: '#5b52c9', icon: Moon },
      { name: 'Nutrition', color: '#0f8a6d', icon: Apple },
      { name: 'Symptoms', color: '#c2570c', icon: Thermometer },
      { name: 'Feelings', color: '#b7791f', icon: Smile },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.topics);

const PHONE = '(max-width: 639px)';
const WIDTH = 392;
const GAP = 8;

function Mark({ topic, className }: { topic: Topic | null; className?: string }) {
  const Icon = topic ? topic.icon : Tag;
  const color = topic?.color ?? '#64748b';
  return (
    <span aria-hidden className={cn('grid flex-none place-items-center rounded-lg text-[13px] font-extrabold', className)}
      style={{ background: `${color}1c`, color }}>
      {Icon ? <Icon className="h-[58%] w-[58%]" /> : topic?.mark}
    </span>
  );
}

type Place = { left: number; top?: number; bottom?: number; maxHeight: number } | 'sheet';

/** Where the panel goes, and everything that closes it. */
function usePanel() {
  const [place, setPlace] = useState<Place | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const open = place !== null;

  const measure = useCallback(() => {
    if (window.matchMedia(PHONE).matches) { setPlace('sheet'); return; }
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - GAP * 2;
    const above = r.top - GAP * 2;
    const left = Math.max(GAP, Math.min(r.left, window.innerWidth - WIDTH - GAP));
    setPlace(below >= 430 || below >= above
      ? { left, top: r.bottom + GAP, maxHeight: below }
      : { left, bottom: window.innerHeight - r.top + GAP, maxHeight: above });
  }, []);
  const close = useCallback(() => { setPlace(null); trigger.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    if (!open) return undefined;
    (panel.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? panel.current)?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const moved = (e: Event) => { if (!panel.current?.contains(e.target as Node)) measure(); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', measure);
    const offBack = onBack(close);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', measure);
      offBack();
    };
  }, [open, close, measure]);

  return { place, trigger, panel, open, close, toggle: () => (open ? close() : measure()) };
}

/**
 * A sheet from the bottom on a phone, a panel beside the button elsewhere. In
 * a portal, because the question box hides whatever hangs out of it.
 */
function Panel({ place, panel, title, close, children, footer }: {
  place: Place | null; panel: RefObject<HTMLDivElement>; title: string; close: () => void; children: ReactNode; footer?: ReactNode;
}) {
  const { t } = useT();
  const still = useReducedMotion();
  const sheet = place === 'sheet';
  const from = still ? { opacity: 0 } : sheet ? { y: '100%' } : { opacity: 0, scale: 0.97 };
  const safe = 'pb-[calc(0.75rem+env(safe-area-inset-bottom))]';
  return createPortal(
    <AnimatePresence>
      {place && (
        <motion.div key="shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
          className={cn('fixed inset-0 z-[110]', sheet && 'bg-ink/40')} onClick={close} />
      )}
      {place && (
        <motion.div
          key="panel" ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
          initial={from} animate={{ opacity: 1, y: 0, scale: 1 }} exit={from}
          transition={{ duration: sheet ? 0.26 : 0.16, ease: [0.22, 1, 0.36, 1] }}
          style={place === 'sheet' ? undefined : { ...place, width: WIDTH, transformOrigin: place.top === undefined ? 'bottom left' : 'top left' }}
          className={cn('fixed z-[111] flex flex-col overflow-hidden border border-ink/10 bg-white shadow-2xl shadow-ink/20 outline-none',
            sheet ? 'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-3xl' : 'rounded-2xl')}
        >
          <div className="flex flex-none items-center justify-between py-2 pl-4 pr-2">
            <h3 className="text-sm font-extrabold text-ink">{title}</h3>
            <button type="button" onClick={close} aria-label={t('topics.close')}
              className="grid h-10 w-10 place-items-center rounded-xl text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className={cn('overflow-y-auto overscroll-contain px-3', footer ? 'pb-3' : safe)}>{children}</div>
          {footer && <div className={cn('flex flex-none items-center gap-2 border-t border-ink/10 px-3 pt-3', safe)}>{footer}</div>}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function Option({ topic, on, role, count, onClick }: {
  topic: Topic | null; on: boolean; role: 'radio' | 'checkbox'; count?: number; onClick: () => void;
}) {
  const { t } = useT();
  return (
    <button
      type="button" role={role} aria-checked={on} onClick={onClick} disabled={count === 0 && !on}
      className={cn('flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-2 py-1.5 text-left text-[13px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:cursor-default disabled:opacity-45',
        on ? 'border-brand-500/50 bg-brand-500/10 text-brand-700' : 'border-ink/[0.07] bg-white text-ink enabled:hover:border-brand-500/30 enabled:hover:bg-brand-500/[0.05]')}
    >
      <Mark topic={topic} className="h-8 w-8" />
      <span className="min-w-0 flex-1 leading-tight">{topic ? savedName(t, topic.name) : t('topics.noCategory')}</span>
      {on ? <Check className="h-4 w-4 flex-none" aria-hidden />
        : count !== undefined && <span className="flex-none pr-1 text-xs font-bold tabular-nums text-ink-muted"><span className="sr-only">{t('topics.posts')} </span>{count}</span>}
    </button>
  );
}

const Groups = ({ option, t }: { option: (topic: Topic) => ReactNode; t: TFn }) => GROUPS.map((g, i) => (
  <div key={g.title} role="group" aria-label={t(g.title)}>
    <div className={cn('px-1 pb-1.5 text-xs font-bold text-ink-muted', i > 0 && 'pt-3')}>{t(g.title)}</div>
    <div className="grid grid-cols-2 gap-1.5">{g.topics.map(option)}</div>
  </div>
));

/** Filing a question under a category, or under none, which is how it starts. */
export function TopicPicker({ value, onChange }: { value: string | null; onChange: (topic: string | null) => void }) {
  const { t } = useT();
  const { place, trigger, panel, open, close, toggle } = usePanel();
  const chosen = ALL.find((x) => x.name === value) ?? null;
  const option = (topic: Topic | null) => (
    <Option key={topic?.name ?? 'none'} role="radio" topic={topic} on={topic?.name === chosen?.name}
      onClick={() => { onChange(topic?.name ?? null); close(); }} />
  );
  return (
    <>
      <button
        ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`${t('topics.category')}: ${chosen ? savedName(t, chosen.name) : t('topics.noCategory')}`}
        onClick={toggle}
        className={cn('inline-flex h-10 items-center gap-2 rounded-xl border bg-white/70 pl-1.5 pr-2.5 text-xs font-bold text-ink-soft outline-none transition hover:bg-white hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-500/30',
          open ? 'border-brand-400' : 'border-ink/10')}
      >
        <Mark topic={chosen} className="h-7 w-7" />
        {chosen ? savedName(t, chosen.name) : t('topics.noCategory')}
        <ChevronDown className={cn('h-3.5 w-3.5 text-ink-faint transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>
      <Panel place={place} panel={panel} title={t('topics.chooseACategory')} close={close}>
        <div role="radiogroup" aria-label={t('topics.category')}>
          {option(null)}
          <div className="pt-3"><Groups t={t} option={option} /></div>
        </div>
      </Panel>
    </>
  );
}

/** Which categories the board shows: one, several, or all when nothing is ticked. The board follows as she ticks. */
export function TopicFilter({ value, onChange, counts, found }: {
  value: string[]; onChange: (topics: string[]) => void; counts: Map<string, number>; found: number;
}) {
  const { t } = useT();
  const { place, trigger, panel, open, close, toggle } = usePanel();
  const on = value.length > 0;
  return (
    <>
      <button
        ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={toggle}
        className={cn('inline-flex h-9 min-w-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-brand-500/40',
          on ? 'border-brand-500/40 bg-brand-500/15 text-brand-700' : 'border-white/60 bg-white/60 text-ink-soft hover:bg-white')}
      >
        <SlidersHorizontal className="h-3.5 w-3.5 flex-none" aria-hidden />
        <span className="truncate">{!on ? t('topics.filter') : value.length === 1 ? savedName(t, value[0]) : t('topics.categories', { n: value.length })}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 flex-none transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>
      <Panel
        place={place} panel={panel} title={t('topics.filterByCategory')} close={close}
        footer={(
          <>
            <button type="button" onClick={() => onChange([])} disabled={!on}
              className="h-11 rounded-xl px-4 text-[13px] font-bold text-ink-soft transition-colors enabled:hover:bg-ink/5 disabled:opacity-45">{t('topics.clear')}</button>
            <button type="button" onClick={close}
              className="h-11 flex-1 rounded-xl bg-brand-600 text-[13px] font-bold text-white transition-colors hover:bg-brand-700">
              {t('topics.show', { found, x: found === 1 ? 'post' : 'posts' })}
            </button>
          </>
        )}
      >
        <Groups t={t} option={(topic) => {
          const ticked = value.includes(topic.name);
          return (
            <Option key={topic.name} role="checkbox" topic={topic} on={ticked} count={counts.get(topic.name) ?? 0}
              onClick={() => onChange(ticked ? value.filter((v) => v !== topic.name) : [...value, topic.name])} />
          );
        }} />
      </Panel>
    </>
  );
}
