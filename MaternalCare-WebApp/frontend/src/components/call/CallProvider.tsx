import {
  createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import { api, type CallCapability, type CallJoin, type VideoCall } from '@/lib/api';
import { useT } from '@/i18n';
import { IncomingCall } from './IncomingCall';
import { ActiveCallBar } from './ActiveCallBar';
import { CallWrapUp } from './CallWrapUp';

/*
 * The video screen pulls in livekit-client, which is the size of the rest of
 * the dashboard. It is loaded when a call starts, not with the page.
 */
const CallScreen = lazy(() => import('./CallScreen'));

/** How often a mother's dashboard asks whether her clinician is calling. */
const RING_POLL_MS = 4000;

export interface CallSession { call: VideoCall; join: CallJoin }

interface CallContextValue {
  role: 'doctor' | 'mother';
  capability: CallCapability | null;
  /** a call screen is open */
  inCall: boolean;
  /** clinician only: ring a patient and open the call screen */
  startCall: (patient: { id: string; name: string }, appointmentId?: string | null) => Promise<void>;
  /** open the wrap-up (notes and summary) for a past call */
  openNotes: (call: VideoCall) => void;
  /** bumped whenever a call ends or notes are saved, so lists refresh */
  version: number;
}

const CallContext = createContext<CallContextValue | null>(null);

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall needs a <CallProvider> above it');
  return ctx;
}

/** For components that may render outside a portal (shared lists). */
export function useOptionalCall() {
  return useContext(CallContext);
}

/**
 * Everything about calls on one portal: the open call, the incoming ring
 * (hers), the "call in progress" bar after a reload, the wrap-up after
 * hanging up, and a small toast for what went wrong.
 */
export function CallProvider({ role, children }: { role: 'doctor' | 'mother'; children: ReactNode }) {
  const { t } = useT();
  const [capability, setCapability] = useState<CallCapability | null>(null);
  const [session, setSession] = useState<CallSession | null>(null);
  const [incoming, setIncoming] = useState<VideoCall | null>(null);
  const [live, setLive] = useState<VideoCall | null>(null);
  const [wrapUp, setWrapUp] = useState<VideoCall | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [params, setParams] = useSearchParams();
  // a declined/ended call must not be offered again by the next poll that raced it
  const dismissed = useRef(new Set<string>());

  const say = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 5000);
  }, []);

  useEffect(() => {
    api.getCallCapability().then(setCapability).catch(() => setCapability(null));
  }, []);

  /* a call still live after a reload, or on another device: offer to rejoin */
  const checkLive = useCallback(() => {
    if (session) return;
    api.getLiveCall()
      .then((c) => setLive(c && !dismissed.current.has(c.id) ? c : null))
      .catch(() => { /* offline: the bar just does not show */ });
  }, [session]);
  useEffect(() => {
    checkLive();
    const onFocus = () => checkLive();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [checkLive]);

  /* hers: is her clinician ringing? Only while the page is visible. */
  useEffect(() => {
    if (role !== 'mother' || session) return undefined;
    let timer = 0;
    let stopped = false;
    const poll = async () => {
      if (stopped) return;
      if (document.visibilityState === 'visible') {
        try {
          const c = await api.getIncomingCall();
          if (!stopped) setIncoming(c && !dismissed.current.has(c.id) ? c : null);
        } catch { /* keep the last answer; try again */ }
      }
      timer = window.setTimeout(poll, RING_POLL_MS);
    };
    void poll();
    const onVisible = () => { if (document.visibilityState === 'visible') { window.clearTimeout(timer); void poll(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stopped = true; window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [role, session]);

  /* the push notification opens /mother?call=ID: show that call if it still rings */
  useEffect(() => {
    const id = params.get('call');
    if (!id) return;
    const next = new URLSearchParams(params);
    next.delete('call');
    setParams(next, { replace: true });
    api.getCall(id)
      .then((c) => {
        if (c.status === 'ringing' && role === 'mother') setIncoming(c);
        else if (c.status === 'active') setLive(c);
        else if (c.status === 'missed') say(t('call.toast.missed', { name: c.with.name }));
      })
      .catch(() => { /* not hers, or gone */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCall = useCallback<CallContextValue['startCall']>(async (patient, appointmentId) => {
    if (busy || session) return;
    setBusy(true);
    try {
      const s = await api.startCall(patient.id, appointmentId);
      setLive(null);
      setSession(s);
    } catch (err) {
      say(err instanceof Error ? err.message : t('call.toast.failed'));
    } finally {
      setBusy(false);
    }
  }, [busy, session, say, t]);

  const answer = useCallback(async (c: VideoCall) => {
    dismissed.current.add(c.id);
    setIncoming(null);
    try {
      setSession(await api.answerCall(c.id));
    } catch (err) {
      say(err instanceof Error ? err.message : t('call.toast.failed'));
    }
  }, [say, t]);

  const decline = useCallback(async (c: VideoCall) => {
    dismissed.current.add(c.id);
    setIncoming(null);
    try { await api.endCall(c.id); } catch { /* it rang out anyway */ }
    setVersion((v) => v + 1);
  }, []);

  const rejoin = useCallback(async (c: VideoCall) => {
    try {
      setSession(await api.rejoinCall(c.id));
      setLive(null);
    } catch (err) {
      setLive(null);
      say(err instanceof Error ? err.message : t('call.toast.failed'));
    }
  }, [say, t]);

  const endLive = useCallback(async (c: VideoCall) => {
    dismissed.current.add(c.id);
    setLive(null);
    try { await api.endCall(c.id); } catch { /* already over */ }
    setVersion((v) => v + 1);
  }, []);

  /** the call screen closed: show the wrap-up if they actually talked */
  const onClosed = useCallback((final: VideoCall) => {
    dismissed.current.add(final.id);
    setSession(null);
    setVersion((v) => v + 1);
    if (final.answeredAt) setWrapUp(final);
    else if (final.role === 'doctor') {
      const msg = final.status === 'declined' ? t('call.toast.declined', { name: final.with.name })
        : final.status === 'missed' ? t('call.toast.noAnswer', { name: final.with.name })
          : null;
      if (msg) say(msg);
    }
  }, [say, t]);

  const value = useMemo<CallContextValue>(() => ({
    role,
    capability,
    inCall: Boolean(session),
    startCall,
    openNotes: (c) => setWrapUp(c),
    version,
  }), [role, capability, session, startCall, version]);

  return (
    <CallContext.Provider value={value}>
      {children}

      <ActiveCallBar call={session ? null : live} onRejoin={rejoin} onEnd={endLive} />

      <IncomingCall call={session ? null : incoming} onAnswer={answer} onDecline={decline} />

      {session && (
        <Suspense fallback={<div className="fixed inset-0 z-[130] bg-[#0b1020]" />}>
          <CallScreen session={session} onClosed={onClosed} />
        </Suspense>
      )}

      <CallWrapUp
        call={wrapUp}
        aiSummary={Boolean(capability?.aiSummary)}
        onClose={() => { setWrapUp(null); setVersion((v) => v + 1); }}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
            className="fixed inset-x-0 bottom-28 z-[140] mx-auto w-fit max-w-[92vw] rounded-2xl bg-ink/90 px-4 py-2.5 text-center text-[13px] font-semibold text-white shadow-float backdrop-blur"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </CallContext.Provider>
  );
}
