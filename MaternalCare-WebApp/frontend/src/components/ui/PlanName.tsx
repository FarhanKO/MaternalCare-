import type { PlanId } from '@/lib/api';

/** A plan's name. In "Care Plus" the word Plus is red. */
export function PlanName({ id, name }: { id: PlanId; name: string }) {
  const cut = name.lastIndexOf(' ');
  if (id !== 'care-plus' || cut < 0) return <>{name}</>;
  return <>{name.slice(0, cut)} <span className="text-red-600">{name.slice(cut + 1)}</span></>;
}
