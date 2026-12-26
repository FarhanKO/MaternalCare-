/**
 * The child's symptom journal. A separate list from the mother's, because the
 * same word means something else in a baby: a fever is routine at three years
 * and an emergency at three weeks. The rules are in the clinical library.
 *
 * Age unknown is treated as young. Guessing the other way is the expensive
 * mistake.
 */
import { CHILD_COMMON } from '@clinical';
import { isUrgent, type Symptom } from '@/data/symptoms';

export const CHILD_COMMON_SYMPTOMS = CHILD_COMMON;

export const childUrgent = (s: Symptom, ageMonths?: number | null) => isUrgent(s, { ageMonths }, 'child');
