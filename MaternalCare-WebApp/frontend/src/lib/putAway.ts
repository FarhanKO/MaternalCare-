/**
 * The "good to update" notes she has pressed in the bell.
 *
 * A pressed one stays away until the reading comes round again: a daily one
 * until tomorrow, a weekly one for a week. Kept on this device, for this
 * account; what is due is worked out afresh every time (clinical/cadence.mjs).
 */
import { useCallback, useMemo, useState } from 'react';
import { dayAfter, type Due } from '@clinical';
import { todayISO } from '@/lib/checkin';

type Away = Record<string, string>;
const keyOf = (user: string) => `due.away.${user}`;

function read(user: string): Away {
  try { return JSON.parse(window.localStorage.getItem(keyOf(user)) ?? '{}') as Away; } catch { return {}; }
}

export const stillShown = (due: Due[], away: Away, today = todayISO()) => due.filter((d) => !(away[d.key] > today));

export const putAway = (away: Away, items: Pick<Due, 'key' | 'every'>[], today = todayISO()): Away =>
  ({ ...away, ...Object.fromEntries(items.map((d) => [d.key, dayAfter(today, d.every)])) });

export function useStillDue(user: string, due: Due[]) {
  const [saved, setSaved] = useState<{ user: string; away: Away }>(() => ({ user, away: read(user) }));
  const away = useMemo(() => (saved.user === user ? saved.away : read(user)), [saved, user]);
  const put = useCallback((items: Pick<Due, 'key' | 'every'>[]) => {
    const next = putAway(read(user), items);
    try { window.localStorage.setItem(keyOf(user), JSON.stringify(next)); } catch { /* private window: gone until she reloads */ }
    setSaved({ user, away: next });
  }, [user]);
  return { shown: useMemo(() => stillShown(due, away), [due, away]), put };
}
