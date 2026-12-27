import type { PlanId } from '@/lib/api';
import { cn } from '@/lib/cn';

/** A plan's name. In "Care Plus" the word Plus is red; `onDark` picks the red that reads on a dark card. */
export function PlanName({ id, name, onDark = false }: { id: PlanId; name: string; onDark?: boolean }) {
  const cut = name.lastIndexOf(' ');
  if (id !== 'care-plus' || cut < 0) return <>{name}</>;
  return <>{name.slice(0, cut)} <span className={cn(onDark ? 'text-[#ff5a6b]' : 'text-red-600')}>{name.slice(cut + 1)}</span></>;
}
