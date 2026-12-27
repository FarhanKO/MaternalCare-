import { BeamsBackground } from '@/components/ui/BeamsBackground';
import type { PlanId } from '@/lib/api';

/**
 * The light that drifts behind a paid plan's card: the beams of the Log
 * symptoms screen, blue for Care, red and closer together for Care Plus.
 * Decoration only: it stands still for people who ask for less motion.
 */
export function PlanBackdrop({ id }: { id: PlanId }) {
  if (id === 'care') {
    return <span aria-hidden className="plan-fx plan-fx-care"><BeamsBackground intensity="strong" count={18} /></span>;
  }
  if (id === 'care-plus') {
    return <span aria-hidden className="plan-fx plan-fx-plus"><BeamsBackground intensity="strong" count={28} hue={346} hueRange={16} /></span>;
  }
  return null;
}
