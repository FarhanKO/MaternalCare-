import { cn } from '@/lib/cn';

/**
 * Something new from the other person that has not been looked at: a red mark
 * that beats, with how many when they can be counted.
 */
export function NewMark({ count = 0, className }: { count?: number; className?: string }) {
  return (
    <span aria-hidden className={cn('pointer-events-none grid place-items-center', count ? 'h-5 min-w-5' : 'h-3.5 w-3.5', className)}>
      <span className="absolute inset-0 animate-ping rounded-full bg-rose-500 opacity-75 [animation-duration:1.4s] motion-reduce:animate-none" />
      <span className="relative grid h-full w-full place-items-center rounded-full bg-rose-600 px-1 text-[11px] font-extrabold leading-none tabular-nums text-white ring-2 ring-white">
        {count ? (count > 99 ? '99+' : count) : ''}
      </span>
    </span>
  );
}
