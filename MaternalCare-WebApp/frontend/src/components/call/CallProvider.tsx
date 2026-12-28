import {
  createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import { api, type CallCapability, type CallJoin, type CallKind, type VideoCall } from '@/lib/api';
import { useT } from '@/i18n';
import { IncomingCall } from './IncomingCall';
import { ActiveCallBar } from './ActiveCallBar';
import { CallWrapUp } from './CallWrapUp';

/*
 * The video screen pulls in livekit-client, which is the size of the rest of
 * the dashboard. It is loaded when a call starts, not with the page.
 */
const CallStage = lazy(() => import('./CallStage'));

/** How often a mother's dashboard asks whether her clinician is calling. */
const RING_POLL_MS = 4000;

export interface CallSession { call: VideoCall; join: CallJoin }

/** A call someone has just pressed the button for. */
export interface CallRequest {
  /** a new one for each press, so a second call starts from a clean screen */
  key: number;
  kind: CallKind;
  /** the other person */
  name: string;
  /** start, answer or rejoin it on the server */
  open: () => Promise<CallSession>;
  /** tell the server before asking for the microphone, or after */
  openFirst: boolean;
}

interface CallContextValue {
  role: 'doctor' | 'mother';
  capability: CallCapability | null;
  /** a call screen is open */
  inCall: boolean;
  /** clinician only: ring a patient and open the call screen */
  startCall: (patient: { id: string; name: string }, kind: CallKind, appointmentId?: string | null) => void;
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
 * Everything about calls, above the pages, so a call goes on while the person
 * moves between them: the open call, the incoming ring
 * (hers), the "call in progress" bar after a reload, the wrap-up after
 * hanging up, and a small toast for what went wrong.
 */
export function CallProvider({ role: signedIn, children }: { role: 'doctor' | 'mother' | null; children: ReactNode }) {
  const role = signedIn ?? 'mother';
  const on = signedIn !== null;
  const { t } = useT();
  const [capability, setCapability] = useState<CallCapability | null>(null);
  const [session, setSession] = useState<CallRequest | null>(null);
  const [incoming, setIncoming] = useState<VideoCall | null>(null);
  const [live, setLive] = useState<VideoCall | null>(null);
  const [wrapUp, setWrapUp] = useState<{ call: VideoCall; justEnded: boolean } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [params, setParams] = useSearchParams();
  // a declined/ended call must not be offered again by the next poll that raced it
  const dismissed = useRef(new Set<string>());

  const say = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 5000);
  }, []);

  useEffect(() => {
    setCapability(null);
    if (!on) {
      // signed out: nothing of the last account's calls stays on the screen
      setSession(null); setIncoming(null); setLive(null); setWrapUp(null);
      return;
    }
    api.getCallCapability().then(setCapability).catch(() => setCapability(null));
  }, [on, role]);

  /* a call still live after a reload, or on another device: offer to rejoin */
  const checkLive = useCallback(() => {
    if (session || !on) return;
    api.getLiveCall()
      .then((c) => setLive(c && !dismissed.current.has(c.id) ? c : null))
      .catch(() => { /* offline: the bar just does not show */ });
  }, [session, on]);
  useEffect(() => {
    checkLive();
    const onFocus = () => checkLive();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [checkLive]);

  /* hers: is her clinician ringing? Only while the page is visible. */
  useEffect(() => {
    if (!on || role !== 'mother' || session) return undefined;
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
  }, [on, role, session]);

  /* the push notification opens /mother?call=ID: show that call if it still rings */
  useEffect(() => {
    const id = params.get('call');
    if (!id || !on) return;
    const next = new URLSearchParams(params);
    next.delete('call');
    // "Answer" was pressed on the phone's own call panel
    const answered = params.get('answer') === '1';
    next.delete('answer');
    setParams(next, { replace: true });
    api.getCall(id)
      .then((c) => {
        if (c.status === 'ringing' && role === 'mother') { if (answered) answer(c); else setIncoming(c); }
        else if (c.status === 'active') setLive(c);
        else if (c.status === 'missed') say(t('call.toast.missed', { name: c.with.name }));
      })
      .catch(() => { /* not hers, or gone */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, params.get('call')]);

  const begin = useCallback((r: Omit<CallRequest, 'key'>) => {
    setSession((cur) => cur ?? { ...r, key: Date.now() });
  }, []);

  const startCall = useCallback<CallContextValue['startCall']>((patient, kind, appointmentId) => {
    setLive(null);
    begin({
      kind, name: patient.name, openFirst: false,
      open: () => api.startCall(patient.id, kind, appointmentId),
    });
  }, [begin]);

  const answer = useCallback((c: VideoCall) => {
    dismissed.current.add(c.id);
    setIncoming(null);
    begin({ kind: c.kind, name: c.with.name, openFirst: true, open: () => api.answerCall(c.id) });
  }, [begin]);

  const decline = useCallback(async (c: VideoCall) => {
    dismissed.current.add(c.id);
    setIncoming(null);
    try { await api.endCall(c.id); } catch { /* it rang out anyway */ }
    setVersion((v) => v + 1);
  }, []);

  const rejoin = useCallback((c: VideoCall) => {
    setLive(null);
    begin({ kind: c.kind, name: c.with.name, openFirst: true, open: () => api.rejoinCall(c.id) });
  }, [begin]);

  const onFailed = useCallback((err: unknown) => {
    setSession(null);
    say(err instanceof Error ? err.message : t('call.toast.failed'));
  }, [say, t]);

  const onCancelled = useCallback(() => {
    setSession(null);
    setVersion((v) => v + 1);
  }, []);

  const endLive = useCallback(async (c: VideoCall) => {
    dismissed.current.add(c.id);
    setLive(null);
    try { await api.endCall(c.id); } catch { /* already over */ }
    setVersion((v) => v + 1);
  }, []);

  /** the call screen closed: show the summary if they actually talked */
  const onClosed = useCallback((final: VideoCall) => {
    dismissed.current.add(final.id);
    setSession(null);
    setVersion((v) => v + 1);
    if (final.answeredAt) setWrapUp({ call: final, justEnded: true });
    else if (final.role === 'doctor') {
      const msg = final.status === 'declined' ? t('call.toast.declined', { name: final.with.name })
        : final.status === 'missed' ? t('call.toast.noAnswer', { name: final.with.name })
          : null;
      if (msg) say(msg);
    }
  }, [say, t]);

  const closeWrapUp = useCallback(() => { setWrapUp(null); setVersion((v) => v + 1); }, []);

  const value = useMemo<CallContextValue>(() => ({
    role,
    capability,
    inCall: Boolean(session),
    startCall,
    openNotes: (c) => setWrapUp({ call: c, justEnded: false }),
    version,
  }), [role, capability, session, startCall, version]);

  return (
    <CallContext.Provider value={value}>
      {children}

      <ActiveCallBar call={session ? null : live} onRejoin={rejoin} onEnd={endLive} />

      <IncomingCall call={session ? null : incoming} onAnswer={answer} onDecline={decline} />

      {session && (
        <Suspense fallback={<div className="fixed inset-0 z-[145] bg-[#077150]" />}>
          <CallStage key={session.key} request={session} onClosed={onClosed} onFailed={onFailed} onCancelled={onCancelled} />
        </Suspense>
      )}

      <CallWrapUp
        call={wrapUp?.call ?? null}
        justEnded={Boolean(wrapUp?.justEnded)}
        aiSummary={Boolean(capability?.aiSummary)}
        onClose={closeWrapUp}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
            className="fixed inset-x-0 bottom-28 z-[150] mx-auto w-fit max-w-[92vw] rounded-2xl bg-ink/90 px-4 py-2.5 text-center text-[13px] font-semibold text-white shadow-float backdrop-blur"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </CallContext.Provider>
  );
}
