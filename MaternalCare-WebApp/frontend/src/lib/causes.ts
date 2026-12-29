import { useEffect, useState } from 'react';

/** The Bangla file is only fetched by a page about to show it. */
const load = () => import('../../../clinical/causes.bn.mjs').then((m) => m.CAUSES_BN);

/**
 * Turns a line of causes or relief into her language. Until the Bangla has
 * come, or when it cannot, the English line is shown rather than nothing.
 */
export function useCauses(lang: string, wanted = true): (line: string) => string {
  const [bn, setBn] = useState<Record<string, string> | null>(null);
  const need = lang === 'bn' && wanted && !bn;
  useEffect(() => {
    if (!need) return undefined;
    let on = true;
    load().then((all) => { if (on) setBn(all); }).catch(() => {});
    return () => { on = false; };
  }, [need]);
  return (line) => (lang === 'bn' && bn?.[line]) || line;
}
