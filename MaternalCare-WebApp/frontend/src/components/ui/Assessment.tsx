import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useId, useState, type ReactNode } from 'react';
import {
  AlertTriangle, Baby, CalendarDays, ChevronDown, ClipboardList, Droplet, HeartPulse, Pill,
  Ruler, Syringe, Thermometer, UserRound, type LucideIcon,
} from 'lucide-react';
import { atLeast } from '@clinical';
import { cn } from '@/lib/cn';
import type { AssessmentPerson, AssessmentTone, AssessmentTopic } from '@/data/records';
import { useT } from '@/i18n';

/**
 * The parts of the assessment card, shared by the mother's page and the
 * doctor's: the line that shows how much risk, what to do, and the topics it
 * was judged from. Everything below the headline starts folded, and opens one
 * level at a time, so the card stays short until someone wants the detail.
 */

const PILL: Record<AssessmentTone, string> = {
  high: 'bg-rose-500/10 text-rose-700',
  medium: 'bg-amber-500/15 text-amber-800',
  low: 'bg-emerald-500/10 text-emerald-700',
  none: 'bg-ink/[0.06] text-ink-soft',
};

const LEVEL = {
  low: { text: 'text-emerald-700', bar: 'bg-emerald-500' },
  medium: { text: 'text-amber-700', bar: 'bg-amber-500' },
  high: { text: 'text-rose-700', bar: 'bg-rose-500' },
  // nobody can say without a recent blood pressure, so it is not painted green
  unknown: { text: 'text-ink-soft', bar: 'bg-ink/30' },
} as const;

const ICON: Record<string, LucideIcon> = {
  signs: AlertTriangle,
  childSigns: AlertTriangle,
  bp: HeartPulse,
  sugar: Droplet,
  other: Thermometer,
  age: UserRound,
  week: CalendarDays,
  history: ClipboardList,
  folic: Pill,
  growth: Ruler,
  vaccines: Syringe,
};

/** Opens and closes by height. What is closed is not on the page at all. */
export function Fold({ open, id, children }: { open: boolean; id: string; children: ReactNode }) {
  const still = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          id={id}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: still ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** How far along the line, with the two places where the word changes marked. */
export function RiskLine({ person, small }: { person: AssessmentPerson; small?: boolean }) {
  const { t } = useT();
  const still = useReducedMotion();
  const tone = LEVEL[person.level];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className={cn('font-extrabold tracking-tight', tone.text, small ? 'text-[15px]' : 'text-2xl sm:text-3xl')}>
          {person.label}
        </span>
        {person.score !== null && (
          <span className="flex-none text-[12px] font-bold text-ink-muted">{t('risk.score', { n: person.score })}</span>
        )}
      </div>
      <div className={cn('relative overflow-hidden rounded-full bg-ink/[0.07]', small ? 'mt-2 h-1.5' : 'mt-3 h-3')} aria-hidden="true">
        <motion.div
          className={cn('h-full rounded-full', tone.bar)}
          initial={still ? false : { width: 0 }}
          animate={{ width: `${person.fill}%` }}
          transition={{ duration: still ? 0 : 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
        {!small && [25, 55].map((x) => (
          <span key={x} className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${x}%` }} />
        ))}
      </div>
      {!small && (
        <div className="mt-1.5 flex text-[11px] font-semibold text-ink-muted" aria-hidden="true">
          <span className="w-1/4">{t('risk.zone.low')}</span>
          <span className="w-[30%]">{t('risk.zone.medium')}</span>
          <span className="flex-1 text-right">{t('risk.zone.high')}</span>
        </div>
      )}
    </div>
  );
}

/** What to do about it, and up to two reasons. */
export function WhatToDo({ person, children }: { person: AssessmentPerson; children?: ReactNode }) {
  const { action, urgency, level, reasons } = person;
  const box = atLeast(urgency, 'today') ? 'bg-rose-500/10 ring-rose-500/25 text-rose-700'
    : urgency !== 'none' || level === 'medium' || level === 'high' ? 'bg-amber-500/10 ring-amber-500/30 text-amber-800'
      : level === 'low' ? 'bg-emerald-500/10 ring-emerald-500/25 text-emerald-700'
        : 'bg-ink/[0.04] ring-ink/10 text-ink';
  return (
    <div className={cn('rounded-2xl px-4 py-3.5 ring-1', box)}>
      <div className="text-[16px] font-extrabold leading-snug">{action.label}</div>
      {reasons.length > 0 && (
        <p className="mt-0.5 text-[13px] font-bold leading-relaxed text-ink">{reasons.join(' · ')}</p>
      )}
      {action.text && <p className="mt-0.5 text-[13px] font-medium leading-relaxed text-ink-soft">{action.text}</p>}
      {children}
    </div>
  );
}

function Topic({ topic }: { topic: AssessmentTopic }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const Icon = topic.who === 'child' && topic.id === 'childSigns' ? Baby : ICON[topic.id] ?? ClipboardList;
  const many = topic.items.length > 1;
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-1 py-2 text-left transition-colors hover:bg-ink/[0.03]"
      >
        <Icon className="h-[18px] w-[18px] flex-none text-ink-muted" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-[13.5px] font-bold text-ink">{topic.title}</span>
        <span className={cn('max-w-[55%] rounded-full px-2.5 py-1 text-right text-[11.5px] font-bold leading-tight', PILL[topic.tone])}>
          {topic.status}
        </span>
        <ChevronDown className={cn('h-4 w-4 flex-none text-ink-faint transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      <Fold open={open} id={id}>
        <ul className="space-y-3 pb-4 pl-[34px] pr-1 pt-1">
          {topic.items.map((item, i) => (
            <li key={`${item.name ?? ''}${i}`}>
              {/* a topic with one line has already said its name and status */}
              {(many || (item.name && item.name !== topic.title)) && (
                <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                  <span className="font-bold text-ink">{item.name}</span>
                  {many && item.status && <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', PILL[item.tone])}>{item.status}</span>}
                </div>
              )}
              {item.text && <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">{item.text}</p>}
              {item.when && <p className="mt-0.5 text-[12px] font-semibold text-ink-muted">{item.when}</p>}
            </li>
          ))}
        </ul>
      </Fold>
    </li>
  );
}

/** Every topic, under whose it is when the card is about two people. */
export function Topics({ people, topics }: { people: AssessmentPerson[]; topics: AssessmentTopic[] }) {
  const { t } = useT();
  return (
    <div className="space-y-4">
      {people.map((p) => {
        const theirs = topics.filter((x) => x.who === p.who);
        if (!theirs.length) return null;
        return (
          <div key={p.who}>
            {people.length > 1 && (
              <h3 className="mb-1 px-1 text-[12px] font-bold text-ink-muted">{p.name ?? t('risk.you')}</h3>
            )}
            <ul className="divide-y divide-ink/[0.07]">
              {theirs.map((x) => <Topic key={x.id} topic={x} />)}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** The button that opens the list of topics. */
export function DetailsButton({ open, controls, onClick }: { open: boolean; controls: string; onClick: () => void }) {
  const { t } = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-1 text-left text-[13px] font-bold text-ink-soft transition-colors hover:text-ink"
    >
      {t(open ? 'risk.details.hide' : 'risk.details.show')}
      <ChevronDown className={cn('h-4 w-4 flex-none transition-transform', open && 'rotate-180')} aria-hidden="true" />
    </button>
  );
}
