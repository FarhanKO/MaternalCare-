import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { DEFAULT_EMERGENCY, type Guardian } from '@/data/sos';

/**
 * The two numbers on every "be seen today" card, both from her SOS screen:
 * the emergency number she set, and the one guardian to call first.
 */
export interface Callers { emergency: string; guardian: Guardian | null }

/** Who is asked first. Anybody else comes after these, in the order she added them. */
const FIRST = ['husband', 'father', 'brother'];

const rank = (g: Guardian) => {
  const i = FIRST.indexOf((g.relation ?? '').trim().toLowerCase());
  return i < 0 ? FIRST.length : i;
};

/** One guardian who can be called, or null when she has saved nobody with a number. */
export function guardianToCall(list: Guardian[]): Guardian | null {
  return list.filter((g) => /\d/.test(g.phone ?? '')).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/** Several cards ask at once; they share one request. */
let asking: Promise<Callers> | null = null;
function ask(): Promise<Callers> {
  asking ??= api.getSosState()
    .then((s) => ({ emergency: s.emergencyNumber || DEFAULT_EMERGENCY, guardian: guardianToCall(s.contacts) }))
    .finally(() => { asking = null; });
  return asking;
}

const CHANGED = 'mc:callers';
/** Call after her emergency number or her guardians change. */
export const callersChanged = () => window.dispatchEvent(new Event(CHANGED));

/** Starts with the default emergency number, so there is always something to press. */
export function useCallers(): Callers {
  const [callers, setCallers] = useState<Callers>({ emergency: DEFAULT_EMERGENCY, guardian: null });
  useEffect(() => {
    let gone = false;
    const load = () => { ask().then((c) => { if (!gone) setCallers(c); }).catch(() => { /* keep what is shown */ }); };
    load();
    window.addEventListener(CHANGED, load);
    return () => { gone = true; window.removeEventListener(CHANGED, load); };
  }, []);
  return callers;
}

const BN = '০১২৩৪৫৬৭৮৯';
/** "call 999" in a sentence becomes the number she set. */
export const withHerNumber = (text: string, number: string) => (number === DEFAULT_EMERGENCY ? text
  : text.replace(/999/g, number).replace(/৯৯৯/g, number.replace(/\d/g, (d) => BN[Number(d)])));
