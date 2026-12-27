import { useEffect, useRef, useState } from 'react';
import { api, type AiInsights, type AiInsightStatus } from '@/lib/api';
import type { InsightPanels } from '@/lib/insights';

/**
 * The AI half of the panels: sends the rules' items to the server, which adds
 * the AI's suggestions when her plan, her consent and her record allow it, and
 * answers with the merged panels.
 *
 * `refreshKey` is a summary of what she has logged. When it changes, the
 * request waits a few seconds for her to stop tapping (and for the daily-log
 * save, which is debounced too, to land), then asks again. The server decides
 * whether that reaches the AI at all: most of the time it does not.
 */
export function useAiInsights(panels: InsightPanels, refreshKey: string, enabled = true) {
  // the latest rules, read when the request goes out rather than re-triggering it
  const rules = useRef(panels);
  useEffect(() => { rules.current = panels; });
  const [insights, setInsights] = useState<AiInsights | null>(null);
  const [status, setStatus] = useState<AiInsightStatus | null>(null);
  const asked = useRef(false);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    const ask = async () => {
      asked.current = true;
      try {
        const p = rules.current;
        const strip = (items: { title: string; detail: string; tone: string }[]) =>
          items.map(({ title, detail, tone }) => ({ title, detail, tone }));
        const r = await api.getAiInsights({
          you: strip(p.you.items),
          other: strip(p.other?.items ?? []),
          goodToKnow: strip(p.goodToKnow.items),
        });
        if (cancelled) return;
        setInsights(r.insights);
        setStatus(r.status);
      } catch { /* the rules are on screen; there is only nothing to add */ }
    };
    // first load at once; later changes after she has stopped logging
    const timer = window.setTimeout(() => void ask(), asked.current ? 4000 : 300);
    // she turned AI on or off in her profile
    const changed = () => void ask();
    window.addEventListener('ai-plan-changed', changed);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('ai-plan-changed', changed);
    };
  }, [refreshKey, enabled]);

  return { insights, status };
}
