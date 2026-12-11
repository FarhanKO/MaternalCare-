import { useEffect, useRef, useState } from 'react';
import { api, type AiInsights, type AiInsightStatus } from '@/lib/api';
import type { InsightPanels } from '@/lib/insights';

/**
 * The AI half of the panels: sends the rules' items to the server, which
 * adds MedGemma's suggestions (and Infermedica's triage, when configured),
 * validates them, drops repeats and answers with the merged panels.
 *
 * `refreshKey` is a summary of what she has logged. When it changes, the
 * request waits a few seconds for her to stop tapping (and for the daily-log
 * save, which is debounced too, to land), then asks again. The server decides
 * whether that actually reaches MedGemma: unchanged facts come from its cache.
 */
export function useAiInsights(panels: InsightPanels, refreshKey: string, enabled = true) {
  // the latest rules, read when the request goes out rather than re-triggering it
  const rules = useRef(panels);
  useEffect(() => { rules.current = panels; });
  const [insights, setInsights] = useState<AiInsights | null>(null);
  const [status, setStatus] = useState<AiInsightStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const retry = useRef<number | null>(null);
  const [nudge, setNudge] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    // first load at once; later changes after she has stopped logging
    const wait = insights === null && nudge === 0 ? 300 : 4000;
    const timer = window.setTimeout(async () => {
      setLoading(true);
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
        // her logs changed during the cooldown: ask once more when it ends
        if (r.insights?.stale && r.insights.retryAfterSec) {
          if (retry.current !== null) window.clearTimeout(retry.current);
          retry.current = window.setTimeout(() => setNudge((n) => n + 1), r.insights.retryAfterSec * 1000 + 500);
        }
      } catch {
        if (!cancelled) setStatus((s) => s ?? { medgemma: 'unavailable', infermedica: 'unavailable' });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, wait);
    return () => { cancelled = true; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, enabled, nudge]);

  useEffect(() => () => { if (retry.current !== null) window.clearTimeout(retry.current); }, []);

  return { insights, status, loading };
}
