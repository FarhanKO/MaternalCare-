import { BeamsBackground } from '@/components/ui/BeamsBackground';
import { DotMatrix } from '@/components/ui/DotMatrix';
import type { PlanId } from '@/lib/api';

/**
 * What moves behind a paid plan's card. Care has the drifting beams of the Log
 * symptoms screen; Care Plus is a dark panel of dots that red sweeps light up.
 * Decoration only: both stand still for people who ask for less motion.
 */
export function PlanBackdrop({ id }: { id: PlanId }) {
  if (id === 'care') {
    return <span aria-hidden className="plan-fx plan-fx-care"><BeamsBackground intensity="vivid" count={26} /></span>;
  }
  if (id === 'care-plus') {
    return <span aria-hidden className="plan-fx plan-fx-plus"><DotMatrix /></span>;
  }
  return null;
}
