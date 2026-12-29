import { motion } from 'framer-motion';
import { useState, useTransition } from 'react';
import { cn } from '@/lib/cn';

export interface DockItem<T extends string> {
  key: T;
  label: string;
  icon: any;
  hint: string;
}

interface Props<T extends string> {
  items: DockItem<T>[];
  active: T;
  onChange: (key: T) => void;
  badges?: Partial<Record<T, number>>;
  /** gradient used for the active pill */
  accent?: 'brand' | 'peach';
}

const ACCENT = {
  brand: 'from-brand-500 to-brand-700',
  peach: 'from-peach-400 to-peach-600',
};

const BADGE = {
  brand: 'bg-brand-500/12 text-brand-700',
  peach: 'bg-peach-500/15 text-peach-700',
};

/**
 * Floating, bottom-centred section switcher shared by the mother and
 * clinician portals. Mirrors the navbar's glass pill styling with a
 * sliding indicator that follows the active section.
 *
 * The indicator is placed by arithmetic (tab index × tab width), not by a
 * shared-layout animation. Those measure the pill against the page, so when a
 * switch also changed the page's height or scroll position the pill set off
 * from wherever it would have been on the old page.
 */
export function SectionDock<T extends string>({
  items, active, onChange, badges, accent = 'brand',
}: Props<T>) {
  /*
   * A section can take a phone a few hundred milliseconds to draw. The tap is
   * answered first — the pill leaves at once, as a transform the main thread
   * is not needed for — and the section renders behind it as a transition.
   */
  const [switching, startSwitch] = useTransition();
  const [tapped, setTapped] = useState(active);
  const current = switching ? tapped : active;
  const index = items.findIndex((t) => t.key === current);

  const choose = (key: T) => {
    setTapped(key);
    startSwitch(() => onChange(key));
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 sm:bottom-7">
      <motion.div
        initial={{ y: 28, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 28, delay: 0.15 }}
        // wide enough for five tabs; the buttons below shrink rather than
        // spill out of the pill if a dock ever grows past that
        // six tabs (the clinician portal) were cut to "Overvi…", "Pa…" at 2xl,
        // and five to "Remin…", "শারীরিক ত…"
        className={cn('pointer-events-auto relative flex w-full items-center gap-1 rounded-2xl glass-strong p-1.5 shadow-float',
          items.length > 5 ? 'max-w-4xl' : 'max-w-3xl')}
      >
        {index >= 0 && (
          <span
            aria-hidden
            // 0.75rem is the dock's own padding, 0.25rem the gap between tabs
            style={{
              width: `calc((100% - 0.75rem - ${(items.length - 1) * 0.25}rem) / ${items.length})`,
              transform: `translateX(calc(${index * 100}% + ${index * 0.25}rem))`,
            }}
            className={cn(
              'absolute inset-y-1.5 left-1.5 rounded-xl bg-gradient-to-br shadow-glow will-change-transform',
              'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
              ACCENT[accent],
            )}
          />
        )}
        {items.map((t) => {
          const isActive = current === t.key;
          const count = badges?.[t.key];
          return (
            <button
              key={t.key}
              onClick={() => choose(t.key)}
              aria-current={isActive ? 'page' : undefined}
              title={t.hint}
              aria-label={t.label}
              className={cn(
                // min-w-0 lets flex-1 actually shrink — without it the buttons
                // keep their content width and overflow the rounded container
                // on a phone the label sits under the icon instead of vanishing
                'relative flex min-w-0 flex-1 touch-manipulation select-none flex-col items-center justify-center gap-0.5 rounded-xl px-0 py-2 text-sm font-semibold transition-colors duration-200 sm:flex-row sm:gap-2 sm:px-2.5 sm:py-2.5',
                isActive ? 'text-white' : 'text-ink-soft hover:text-ink',
              )}
            >
              <t.icon className="h-4 w-4 flex-none" />
              <span className="block max-w-full truncate text-[10px] leading-tight tracking-tight sm:text-sm sm:tracking-normal">{t.label}</span>
              {count != null && count > 0 && (
                <span className={cn(
                  'ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none',
                  isActive ? 'bg-white/25 text-white' : BADGE[accent],
                )}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </motion.div>
    </div>
  );
}
