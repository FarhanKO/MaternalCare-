import { cn } from '@/lib/cn';

/** What is missing or wrong, as a small note under the question it is about. */
export function Problem({ text, className }: { text?: string; className?: string }) {
  return text ? <p role="alert" className={cn('mt-1.5 px-1 text-[12px] font-semibold text-rose-600', className)}>{text}</p> : null;
}
