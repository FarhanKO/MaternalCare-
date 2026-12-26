import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ConnectionQuality, ConnectionState, DisconnectReason, Room, RoomEvent, Track,
  type LocalTrack, type LocalVideoTrack, type RemoteParticipant,
} from 'livekit-client';
import {
  Loader2, Lock, Mic, MicOff, NotebookPen, PhoneOff, SwitchCamera, Video, VideoOff, Volume2, WifiOff, X,
} from 'lucide-react';
import { api, type VideoCall } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { ROOM } from './callMedia';
import type { CallSession } from './CallProvider';

const OVER: VideoCall['status'][] = ['ended', 'missed', 'declined', 'cancelled'];
const initials = (name: string) => name.replace(/^Dr\.?\s+/i, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

/** Four bars, lit by LiveKit's own estimate of the link. */
function Quality({ q }: { q: ConnectionQuality }) {
  const lit = q === ConnectionQuality.Excellent ? 4 : q === ConnectionQuality.Good ? 3 : q === ConnectionQuality.Poor ? 1 : q === ConnectionQuality.Lost ? 0 : 2;
  const tone = lit >= 3 ? 'bg-white' : lit >= 2 ? 'bg-amber-300' : 'bg-rose-300';
  return (
    <span className="flex items-end gap-[2px]" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={cn('w-[3px] rounded-sm', i < lit ? tone : 'bg-white/25')} style={{ height: 4 + i * 3 }} />
      ))}
    </span>
  );
}

function ControlButton({
  label, onClick, active = true, danger = false, children, dot = false, disabled = false,
}: {
  label: string; onClick: () => void; active?: boolean; danger?: boolean; children: React.ReactNode; dot?: boolean; disabled?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <motion.button
        type="button"
        whileTap={{ scale: 0.92 }}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        title={label}
        aria-pressed={danger ? undefined : !active}
        className={cn(
          'relative grid h-14 w-14 place-items-center rounded-full transition-colors disabled:opacity-40 sm:h-[60px] sm:w-[60px]',
          danger ? 'w-[72px] bg-rose-600 text-white hover:bg-rose-700 sm:w-20'
            : active ? 'bg-white text-brand-600 hover:bg-brand-50'
              : 'bg-white/15 text-white ring-1 ring-white/40 hover:bg-white/25',
        )}
      >
        {children}
        {dot && <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-brand-500 ring-2 ring-white" />}
      </motion.button>
      <span className="hidden text-[11px] font-semibold text-white/90 sm:block">{label}</span>
    </div>
  );
}

/**
 * Her or his own notes, written during the call. Saved a second after typing
 * stops, and once more as the call closes, so nothing typed is lost to the
 * hang-up.
 */
function NotesPanel({
  callId, role, onClose, flushRef, onHasNotes,
}: {
  callId: string; role: 'doctor' | 'mother'; onClose: () => void;
  flushRef: React.MutableRefObject<(() => Promise<void>) | null>; onHasNotes: (v: boolean) => void;
}) {
  const { t } = useT();
  const [text, setText] = useState('');
  const [state, setState] = useState<'loading' | 'idle' | 'saving' | 'saved' | 'error'>('loading');
  const latest = useRef('');
  const dirty = useRef(false);
  const timer = useRef(0);

  useEffect(() => {
    let alive = true;
    api.getCallNotes(callId)
      .then((n) => { if (alive) { setText(n.notes); latest.current = n.notes; onHasNotes(Boolean(n.notes.trim())); setState('idle'); } })
      .catch(() => { if (alive) setState('idle'); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId]);

  const save = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    setState('saving');
    try {
      await api.saveCallNotes(callId, { notes: latest.current });
      setState('saved');
    } catch {
      dirty.current = true;
      setState('error');
    }
  }, [callId]);

  useEffect(() => { flushRef.current = save; return () => { flushRef.current = null; }; }, [save, flushRef]);

  // closing the panel mid-sentence still keeps the sentence
  useEffect(() => () => {
    window.clearTimeout(timer.current);
    if (dirty.current) void api.saveCallNotes(callId, { notes: latest.current }).catch(() => {});
  }, [callId]);

  const change = (v: string) => {
    setText(v);
    latest.current = v;
    dirty.current = true;
    onHasNotes(Boolean(v.trim()));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void save(); }, 1000);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-5 pb-3 pt-4">
        <NotebookPen className="h-4 w-4 text-emerald-200" />
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-bold">{t('call.notes.title')}</div>
          <div className="text-[11px] text-white/75">{t('call.notes.private')}</div>
        </div>
        <span className="text-[11px] font-semibold text-white/75" aria-live="polite">
          {state === 'saving' ? t('call.notes.saving') : state === 'saved' ? t('call.notes.saved') : state === 'error' ? t('call.notes.error') : ''}
        </span>
        <button type="button" onClick={onClose} aria-label={t('call.notes.hide')}
          className="grid h-8 w-8 place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
      <textarea
        value={text}
        onChange={(e) => change(e.target.value)}
        onBlur={() => { void save(); }}
        disabled={state === 'loading'}
        maxLength={20000}
        placeholder={role === 'doctor' ? t('call.notes.placeholderDoctor') : t('call.notes.placeholderMother')}
        className="mx-4 mb-4 flex-1 resize-none rounded-2xl bg-white/[0.08] p-4 text-[14px] leading-relaxed text-white placeholder:text-white/60 ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-white/50"
      />
    </div>
  );
}

function ReconnectButton({ busy, onClick, className }: { busy: boolean; onClick: () => void; className?: string }) {
  const { t } = useT();
  return (
    <button type="button" onClick={onClick} disabled={busy}
      className={cn('flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[14px] font-bold text-brand-700 shadow-float disabled:opacity-60', className)}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <WifiOff className="h-4 w-4" />} {t('call.reconnect')}
    </button>
  );
}

/**
 * The call itself. Joins the LiveKit room with the token the server minted,
 * shows the other person large and her own picture small, and keeps the
 * server's view of the call (ringing → active → ended) in step by asking it.
 */
export default function CallScreen({ session, tracks, onClosed }: {
  session: CallSession;
  /** microphone and camera, already allowed (CallGate) */
  tracks: LocalTrack[];
  onClosed: (final: VideoCall) => void;
}) {
  const { t } = useT();
  const { join } = session;
  const [call, setCall] = useState<VideoCall>(session.call);
  const role = call.role;
  const other = call.with;
  const video = call.kind === 'video';
  const room = useMemo(() => new Room(ROOM), []);

  const [, setTick] = useState(0);
  const rerender = useCallback(() => setTick((n) => n + 1), []);
  const [conn, setConn] = useState<ConnectionState>(ConnectionState.Connecting);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [hasNotes, setHasNotes] = useState(false);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [canFlip, setCanFlip] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [remoteLeft, setRemoteLeft] = useState(false);
  const [ending, setEnding] = useState(false);
  /** a phone's upright picture on a wide screen is shown whole, not cropped to its middle */
  const [showWhole, setShowWhole] = useState(false);
  const flushNotes = useRef<(() => Promise<void>) | null>(null);
  const closed = useRef(false);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);

  /* ---------------------------------------------------- leaving */
  const finish = useCallback(async (final: VideoCall) => {
    if (closed.current) return;
    closed.current = true;
    try { await flushNotes.current?.(); } catch { /* best effort */ }
    await room.disconnect();
    // the room stops only what it sent: a call that never connected would
    // otherwise leave the camera light on
    tracks.forEach((track) => track.stop());
    onClosed(final);
  }, [room, tracks, onClosed]);

  const hangUp = useCallback(async () => {
    if (ending) return;
    setEnding(true);
    let final = call;
    try { final = await api.endCall(call.id); } catch { /* the room still closes below */ }
    await finish(final);
  }, [call, ending, finish]);

  /** the voice first, so they are heard before they are seen */
  const send = async () => {
    for (const source of [Track.Source.Microphone, Track.Source.Camera]) {
      if (source === Track.Source.Camera && !tracks.some((track) => track.source === source)) continue;
      const ready = tracks.find((track) => track.source === source && track.mediaStreamTrack.readyState === 'live');
      try {
        if (ready) await room.localParticipant.publishTrack(ready);
        else if (source === Track.Source.Camera) await room.localParticipant.setCameraEnabled(true);
        else await room.localParticipant.setMicrophoneEnabled(true);
      } catch (err) { setMediaError(err instanceof Error ? err.message : String(err)); }
    }
  };

  /* ------------------------------------------------- the room */
  useEffect(() => {
    const events = [
      RoomEvent.ParticipantConnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished,
      RoomEvent.ConnectionQualityChanged, RoomEvent.AudioPlaybackStatusChanged, RoomEvent.ActiveDeviceChanged,
      RoomEvent.ActiveSpeakersChanged,
    ];
    events.forEach((e) => room.on(e, rerender));
    room.on(RoomEvent.ConnectionStateChanged, (s) => { setConn(s); rerender(); });
    room.on(RoomEvent.ParticipantConnected, () => setRemoteLeft(false));
    room.on(RoomEvent.ParticipantDisconnected, () => { setRemoteLeft(true); rerender(); });
    room.on(RoomEvent.MediaDevicesError, (e: Error) => setMediaError(e.message));
    room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      if (closed.current) return;
      // the other side hung up and the server closed the room, or our token
      // was refused: either way ask the server what the call is now
      if (reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.PARTICIPANT_REMOVED || reason === DisconnectReason.DUPLICATE_IDENTITY) {
        api.getCall(call.id).then((c) => finish(c)).catch(() => finish({ ...call, status: 'ended' }));
      }
    });

    let cancelled = false;
    (async () => {
      try {
        await room.connect(join.url, join.token);
      } catch (err) {
        if (!cancelled) setJoinError(err instanceof Error ? err.message : String(err));
        return;
      }
      if (cancelled) return;
      await send();
      if (video) try {
        const cams = await Room.getLocalDevices('videoinput', false);
        if (!cancelled) setCanFlip(cams.length > 1);
      } catch { /* no list, no flip */ }
      rerender();
    })();
    return () => {
      cancelled = true;
      room.removeAllListeners();
      void room.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  /* a connection LiveKit gave up on: a fresh token and try again */
  const [rejoining, setRejoining] = useState(false);
  const reconnect = async () => {
    setRejoining(true);
    try {
      const fresh = await api.rejoinCall(call.id);
      await room.connect(fresh.join.url, fresh.join.token);
      await send();
      setJoinError(null);
    } catch (err) {
      const c = await api.getCall(call.id).catch(() => null);
      if (c && OVER.includes(c.status)) { void finish(c); return; }
      setJoinError(err instanceof Error ? err.message : String(err));
    } finally {
      setRejoining(false);
      rerender();
    }
  };

  /* --------------------------------- keep in step with the server */
  useEffect(() => {
    if (closed.current) return undefined;
    const every = call.status === 'ringing' ? 2000 : 6000;
    const id = window.setInterval(() => {
      api.getCall(call.id)
        .then((c) => {
          if (OVER.includes(c.status)) void finish(c);
          else setCall(c);
        })
        .catch(() => { /* a blip; the next tick tries again */ });
    }, every);
    return () => window.clearInterval(id);
  }, [call.id, call.status, finish]);

  /* the clock, and a ringing call that runs out on our side first */
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  /* keep the screen awake, and ask before a tab close drops the call */
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => { /* not supported */ });
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); void lock?.release().catch(() => {}); };
  }, []);

  /* ----------------------------------------------- the pictures */
  const remote: RemoteParticipant | undefined = [...room.remoteParticipants.values()][0];
  const remoteCam = remote?.getTrackPublication(Track.Source.Camera);
  const remoteMic = remote?.getTrackPublication(Track.Source.Microphone);
  const localCam = room.localParticipant.getTrackPublication(Track.Source.Camera);
  const localMic = room.localParticipant.getTrackPublication(Track.Source.Microphone);
  const camOn = Boolean(localCam?.track && !localCam.isMuted);
  const micOn = Boolean(localMic?.track && !localMic.isMuted);
  const remoteVideoOn = Boolean(remoteCam?.videoTrack && !remoteCam.isMuted);
  const remoteMuted = Boolean(remoteMic && remoteMic.isMuted);

  // each element follows its track: attached when one arrives, let go when it is replaced
  const localTrack = localCam?.videoTrack;
  const remoteTrack = remoteCam?.videoTrack;
  const remoteSound = remoteMic?.audioTrack;
  useEffect(() => {
    const el = localVideo.current;
    if (!localTrack || !el) return undefined;
    localTrack.attach(el);
    return () => { localTrack.detach(el); };
  }, [localTrack]);
  useEffect(() => {
    const el = remoteVideo.current;
    if (!remoteTrack || !el) return undefined;
    remoteTrack.attach(el);
    return () => { remoteTrack.detach(el); };
  }, [remoteTrack]);
  useEffect(() => {
    const el = remoteAudio.current;
    if (!remoteSound || !el) return undefined;
    remoteSound.attach(el);
    return () => { remoteSound.detach(el); };
  }, [remoteSound]);

  const toggleMic = async () => {
    try { await room.localParticipant.setMicrophoneEnabled(!micOn); setMediaError(null); } catch (err) { setMediaError(String(err)); }
    rerender();
  };
  const toggleCam = async () => {
    try { await room.localParticipant.setCameraEnabled(!camOn); setMediaError(null); } catch (err) { setMediaError(String(err)); }
    rerender();
  };
  const flip = async () => {
    const next = facing === 'user' ? 'environment' : 'user';
    const track = localCam?.videoTrack as LocalVideoTrack | undefined;
    if (!track) return;
    try { await track.restartTrack({ facingMode: next }); setFacing(next); } catch { /* one camera after all */ }
    rerender();
  };

  const fitPicture = () => {
    const el = remoteVideo.current;
    if (!el?.videoWidth) return;
    setShowWhole(el.videoWidth / el.videoHeight < 1 && el.clientWidth > el.clientHeight);
  };

  /* ------------------------------------------------- what to say */
  const ringing = call.status === 'ringing';
  const connected = call.status === 'active' && !!remote && !remoteLeft;
  const elapsed = call.answeredAt ? (now - Date.parse(call.answeredAt)) / 1000 : 0;
  const ringLeft = call.ringsUntil ? Math.max(0, Math.ceil((Date.parse(call.ringsUntil) - now) / 1000)) : 0;
  const reconnecting = conn === ConnectionState.Reconnecting || conn === ConnectionState.SignalReconnecting;
  const quality = room.localParticipant.connectionQuality;

  let stageLine: string;
  if (joinError) stageLine = t('call.stage.joinFailed');
  else if (ringing) stageLine = role === 'doctor' ? t('call.stage.ringing', { name: other.name }) : t('call.stage.connecting');
  else if (remoteLeft) stageLine = t('call.stage.left', { name: other.name });
  else if (!remote) stageLine = t('call.stage.waiting', { name: other.name });
  else if (video && !remoteVideoOn) stageLine = t('call.stage.cameraOff', { name: other.name });
  else stageLine = '';

  const statusChip = joinError ? null
    : reconnecting ? { tone: 'bg-amber-300 text-amber-950', text: t('call.status.reconnecting') }
      : ringing ? { tone: 'bg-white/20 text-white', text: role === 'doctor' ? t('call.status.ringing', { s: ringLeft }) : t('call.status.connecting') }
        : connected ? { tone: 'bg-white text-emerald-800', text: clock(elapsed) }
          : { tone: 'bg-white/20 text-white', text: t('call.status.waiting') };

  return (
    <motion.div
      role="dialog" aria-modal="true" aria-label={t(`call.aria.${call.kind}`, { name: other.name })}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      className="fixed inset-0 z-[130] flex flex-col bg-[#043d2c] text-white lg:flex-row"
    >
      {/* ------------------------------------------------ the stage */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <video
          ref={remoteVideo}
          autoPlay playsInline onResize={fitPicture} onLoadedMetadata={fitPicture}
          className={cn('absolute inset-0 h-full w-full transition-opacity duration-500', showWhole ? 'object-contain' : 'object-cover', remoteVideoOn && !remoteLeft ? 'opacity-100' : 'opacity-0')}
        />
        <audio ref={remoteAudio} autoPlay />

        {/* who you are waiting for, until their picture arrives */}
        <AnimatePresence>
          {(!remoteVideoOn || remoteLeft || ringing) && (
            <motion.div
              key="placeholder"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 grid place-items-center bg-gradient-to-b from-[#0a8a63] via-[#077150] to-[#044e38]"
            >
              <div className="flex flex-col items-center px-6 text-center">
                <div className="relative">
                  {(ringing || !remote) && !joinError && [0, 1, 2].map((i) => (
                    <motion.span
                      key={i}
                      className="absolute inset-0 rounded-full ring-2 ring-white/40"
                      initial={{ scale: 1, opacity: 0.6 }}
                      animate={{ scale: 2.1, opacity: 0 }}
                      transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.8, ease: 'easeOut' }}
                    />
                  ))}
                  {/* on an audio call this is who you are looking at: it answers their voice */}
                  <span
                    className="relative grid h-32 w-32 place-items-center rounded-full bg-white text-4xl font-extrabold text-emerald-800 transition-shadow duration-150"
                    style={{ boxShadow: remote?.isSpeaking ? `0 0 0 ${8 + Math.round((remote.audioLevel ?? 0) * 26)}px rgba(255,255,255,0.28)` : '0 0 0 0 rgba(255,255,255,0)' }}
                  >
                    {initials(other.name)}
                  </span>
                </div>
                <div className="mt-6 text-2xl font-extrabold tracking-tight">{other.name}</div>
                {other.specialty && <div className="mt-0.5 text-[13px] text-white/85">{other.specialty}</div>}
                {stageLine && <div className="mt-3 max-w-xs text-[14px] text-white/90">{stageLine}</div>}
                {joinError && (
                  <div className="mt-3 max-w-sm rounded-2xl bg-black/25 px-4 py-2.5 text-[13px] text-white">
                    {t('call.stage.joinFailedHelp')}
                  </div>
                )}
                {joinError && !ending && <ReconnectButton busy={rejoining} onClick={() => { void reconnect(); }} className="mt-5" />}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* top bar */}
        <div className="absolute inset-x-0 top-0 flex items-start gap-3 bg-gradient-to-b from-black/55 to-transparent px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-[15px] font-bold">{other.name}</span>
              {remoteMuted && connected && <MicOff className="h-3.5 w-3.5 flex-none text-rose-300" aria-label={t('call.remoteMuted')} />}
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11.5px] text-white/90">
              {statusChip && (
                <span className={cn('rounded-full px-2 py-0.5 font-bold tabular-nums', statusChip.tone)}>{statusChip.text}</span>
              )}
              <span className="flex items-center gap-1"><Lock className="h-3 w-3" /> {t('call.private')}</span>
            </div>
          </div>
          {conn === ConnectionState.Connected && <Quality q={quality} />}
          {conn === ConnectionState.Disconnected && !joinError && <WifiOff className="h-4 w-4 text-rose-300" />}
        </div>

        {/* their own picture */}
        {video && <motion.div
          drag dragMomentum={false} dragElastic={0.1}
          className="absolute right-3 top-20 z-10 h-40 w-28 cursor-grab overflow-hidden rounded-3xl bg-[#055840] shadow-2xl ring-2 ring-white/40 active:cursor-grabbing sm:right-6 sm:h-52 sm:w-40"
        >
          <video
            ref={localVideo}
            autoPlay playsInline muted
            className={cn('h-full w-full object-cover', facing === 'user' && '-scale-x-100', !camOn && 'hidden')}
          />
          {!camOn && (
            <div className="grid h-full w-full place-items-center">
              <VideoOff className="h-6 w-6 text-white/80" />
            </div>
          )}
          {!micOn && (
            <span className="absolute bottom-2 left-2 grid h-6 w-6 place-items-center rounded-full bg-rose-500/90"><MicOff className="h-3.5 w-3.5" /></span>
          )}
          <span className="absolute bottom-2 right-2 rounded-md bg-black/40 px-1.5 py-0.5 text-[10px] font-semibold">{t('call.you')}</span>
        </motion.div>}

        {/* a browser that blocked sound until a tap */}
        {!room.canPlaybackAudio && (
          <button type="button" onClick={() => { void room.startAudio(); }}
            className="absolute left-1/2 top-24 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-bold text-ink shadow-float">
            <Volume2 className="h-4 w-4" /> {t('call.enableSound')}
          </button>
        )}

        {conn === ConnectionState.Disconnected && !joinError && !ending && (
          <ReconnectButton busy={rejoining} onClick={() => { void reconnect(); }}
            className="absolute bottom-36 left-1/2 z-10 -translate-x-1/2" />
        )}

        {(mediaError || (connected && quality === ConnectionQuality.Poor)) && (
          <div role="status" className="absolute inset-x-4 bottom-32 z-10 mx-auto max-w-md rounded-2xl bg-amber-200 px-4 py-2.5 text-center text-[13px] font-semibold text-amber-950 sm:bottom-36">
            {mediaError ? t('call.mediaBlocked') : t('call.weak')}
          </div>
        )}

        {/* controls */}
        <div className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black/60 to-transparent px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-12">
          <div className="flex items-end gap-3 rounded-[28px] bg-[#044e38]/85 px-4 py-3 sm:gap-4 sm:px-5">
            <ControlButton label={micOn ? t('call.ctl.mute') : t('call.ctl.unmute')} active={micOn} onClick={toggleMic} disabled={!!joinError}>
              {micOn ? <Mic className="h-[22px] w-[22px]" /> : <MicOff className="h-[22px] w-[22px]" />}
            </ControlButton>
            {video && <ControlButton label={camOn ? t('call.ctl.cameraOff') : t('call.ctl.cameraOn')} active={camOn} onClick={toggleCam} disabled={!!joinError}>
              {camOn ? <Video className="h-[22px] w-[22px]" /> : <VideoOff className="h-[22px] w-[22px]" />}
            </ControlButton>}
            {video && canFlip && (
              <ControlButton label={t('call.ctl.flip')} onClick={flip} disabled={!camOn}>
                <SwitchCamera className="h-[22px] w-[22px]" />
              </ControlButton>
            )}
            <ControlButton label={t('call.ctl.notes')} active={!notesOpen} onClick={() => setNotesOpen((v) => !v)} dot={hasNotes && !notesOpen}>
              <NotebookPen className="h-[22px] w-[22px]" />
            </ControlButton>
            <ControlButton label={ringing && role === 'doctor' ? t('call.ctl.cancel') : t('call.ctl.end')} danger onClick={() => { void hangUp(); }} disabled={ending}>
              {ending ? <Loader2 className="h-6 w-6 animate-spin" /> : <PhoneOff className="h-6 w-6" />}
            </ControlButton>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------ notes */}
      <AnimatePresence initial={false}>
        {notesOpen && (
          <motion.aside
            key="notes"
            initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="h-[46%] flex-none border-t border-white/15 bg-[#055840] lg:h-auto lg:w-[380px] lg:border-l lg:border-t-0"
          >
            <NotesPanel callId={call.id} role={role} onClose={() => setNotesOpen(false)} flushRef={flushNotes} onHasNotes={setHasNotes} />
          </motion.aside>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
