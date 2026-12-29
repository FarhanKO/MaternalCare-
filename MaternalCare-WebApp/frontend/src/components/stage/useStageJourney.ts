import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useProfile } from '@/context/ProfileContext';
import { api, type StageState } from '@/lib/api';
import type { StageRequest } from './StageJourney';

/** Coming back to a page left open: looked at again after this long, or on a new day. */
const AGAIN_MS = 4 * 60 * 60 * 1000;
/** The dashboard is seen first, then the question. */
const SETTLE_MS = 900;

export interface StageJourneyHandle {
  start: (request: StageRequest) => void;
  /** a question is waiting, open or just answered: nothing else should open itself */
  busy: boolean;
  /** the page says whether a question may come up now: nothing red on it, nothing open over it */
  setClear: (clear: boolean) => void;
}

/**
 * Whether she is asked today, and the pop-up's own state. It lives above the
 * dashboard, because the dashboard is drawn anew while the pop-up is open.
 */
export function useStageJourney() {
  const { loaded, reload } = useProfile();
  const [, setParams] = useSearchParams();
  const [state, setState] = useState<StageState | null>(null);
  const [request, setRequest] = useState<StageRequest | null>(null);
  const [clear, setClear] = useState(false);
  /** goes up when the page has to be read again */
  const [round, setRound] = useState(0);
  /** she has just been asked, or has just moved on: nothing else opens itself on this visit */
  const [spoken, setSpoken] = useState(false);
  const looked = useRef(0);

  const look = useCallback(() => {
    looked.current = Date.now();
    return api.getStageState().then(setState).catch(() => { /* offline: another day */ });
  }, []);

  useEffect(() => { if (loaded && !looked.current) void look(); }, [loaded, look]);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== 'visible' || !looked.current) return;
      if (Date.now() - looked.current > AGAIN_MS || new Date(looked.current).toDateString() !== new Date().toDateString()) void look();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [look]);

  const ask = state?.ask ?? null;
  useEffect(() => {
    if (!ask || !clear || request) return undefined;
    const open = window.setTimeout(() => setRequest({ mode: 'ask', ask }), SETTLE_MS);
    return () => window.clearTimeout(open);
  }, [ask, clear, request]);

  const close = useCallback(() => {
    setRequest(null);
    setSpoken(true);
    // answered, one way or another: the server says when the next one is
    setState((s) => (s ? { ...s, ask: null } : s));
  }, []);
  const changed = useCallback(() => {
    reload();
    // she lands on the dashboard, at its top, wherever she pressed the button
    setParams({}, { replace: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    setRound((n) => n + 1);
    void look();
  }, [reload, look, setParams]);

  const handle: StageJourneyHandle = { start: setRequest, busy: Boolean(ask) || request !== null || spoken, setClear };
  return { handle, round, popup: { request, state, onClose: close, onChanged: changed } };
}
