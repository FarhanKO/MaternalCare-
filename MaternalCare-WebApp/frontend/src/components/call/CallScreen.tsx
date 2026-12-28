import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ConnectionQuality, ConnectionState, DisconnectReason, Room, RoomEvent, Track,
  type LocalTrack, type LocalVideoTrack, type RemoteParticipant,
} from 'livekit-client';
import {
  Loader2, Lock, Maximize2, MessageSquareText, Mic, MicOff, Minimize2, NotebookPen, PenTool, PhoneOff, PictureInPicture2, SwitchCamera, Video,
  VideoOff, Volume2, WifiOff,
} from 'lucide-react';
import { api, type VideoCall } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { ROOM } from './callMedia';
import type { CallSession } from './CallProvider';
import { speechRoute } from './callSpeech';
import { CallSidePanel, type PanelTab } from './CallSidePanel';
import { NewMark } from './NewMark';
import { SpeechControl, useCallSpeech } from './SpeechControl';
import { Whiteboard } from './Whiteboard';
import { useBoard } from './useBoard';
import { useCallPip } from './useCallPip';
import { useCallShare } from './useCallShare';
import { useCallWindow } from './useCallWindow';
import { useKeyboard } from './useKeyboard';

/** one clear pixel: Android's own stand-in, a large play sign, would flash up before the first frame */
const CLEAR = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const HINTED = 'maternalcare.call.backHint';
/** Twice is enough to learn it. */
function useBackHint(on: boolean) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!on || !window.matchMedia('(pointer: coarse)').matches) return undefined;
    const times = Number(localStorage.getItem(HINTED) ?? 0);
    if (times >= 2) return undefined;
    localStorage.setItem(HINTED, String(times + 1));
    setShow(true);
    const id = window.setTimeout(() => setShow(false), 7000);
    return () => { window.clearTimeout(id); setShow(false); };
  }, [on]);
  return show;
}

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
  label, onClick, active = true, danger = false, children, fresh = false, count = 0, disabled = false, small = false,
}: {
  label: string; onClick: () => void; active?: boolean; danger?: boolean; children: React.ReactNode;
  /** something new from the other person behind it */
  fresh?: boolean;
  /** unread messages */
  count?: number;
  disabled?: boolean;
  /** in the small window */
  small?: boolean;
}) {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center gap-1.5">
      <motion.button
        type="button"
        whileTap={{ scale: 0.92 }}
        onClick={onClick}
        disabled={disabled}
        aria-label={count ? `${label}, ${t('call.new.count', { n: count })}` : fresh ? `${label}, ${t('call.new')}` : label}
        title={label}
        aria-pressed={danger ? undefined : !active}
        className={cn(
          'relative grid place-items-center rounded-full transition-colors disabled:opacity-40',
          small ? 'h-10 w-10 [&_svg]:h-[18px] [&_svg]:w-[18px]'
            : danger ? 'h-12 w-14 sm:h-[60px] sm:w-20' : 'h-11 w-11 min-[400px]:h-12 min-[400px]:w-12 sm:h-[60px] sm:w-[60px]',
          danger ? 'bg-rose-600 text-white hover:bg-rose-700'
            : active ? 'bg-white text-brand-600 hover:bg-brand-50'
              : 'bg-white/15 text-white ring-1 ring-white/40 hover:bg-white/25',
        )}
      >
        {children}
        {(fresh || count > 0) && <NewMark count={count} className={cn('absolute', count ? '-right-1 -top-1' : 'right-0 top-0')} />}
      </motion.button>
      {!small && <span className="hidden text-[11px] font-semibold text-white/90 sm:block">{label}</span>}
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
 *
 * It is one screen at two sizes: the whole page, or a small window over it
 * (useCallWindow) while the person reads a record or a prescription. The
 * picture and sound elements stay the same ones, so nothing is interrupted.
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
  const [panel, setPanel] = useState<PanelTab | null>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [canFlip, setCanFlip] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [remoteLeft, setRemoteLeft] = useState(false);
  const [ending, setEnding] = useState(false);
  /** a phone's upright picture on a wide screen is shown whole, not cropped to its middle */
  const [showWhole, setShowWhole] = useState(false);
  const share = useCallShare(call.id, room);
  const { flush: flushNotes } = share;
  // the small window opens as a picture; the notes are one press away in it
  const closePanel = useCallback(() => setPanel(null), []);
  const win = useCallWindow(video, closePanel);
  const stage = useRef<HTMLDivElement>(null);
  const stopSpeech = useRef<() => void>(() => {});
  const closed = useRef(false);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);

  /* the whiteboard: put up by one, up for both; each may look away from it */
  const { user } = useAuth();
  const head = useMemo(() => {
    const names = role === 'doctor' ? [user?.name, other.name] : [other.name, user?.name];
    return {
      left: names.filter(Boolean).join('  ·  '),
      // one way of writing the date, so both see the same sheet
      right: new Date(call.answeredAt ?? call.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    };
  }, [role, user?.name, other.name, call.answeredAt, call.createdAt]);
  const sheet = useBoard(room, role ?? 'mother', head, share);
  const { saveLeftover, openedBy } = sheet;
  const [away, setAway] = useState(false);
  useEffect(() => {
    setAway(false);
  }, [openedBy]);
  const boardOn = Boolean(openedBy) && !away && call.status === 'active';

  /* ---------------------------------------------------- leaving */
  const finish = useCallback(async (final: VideoCall) => {
    if (closed.current) return;
    closed.current = true;
    // the last words go on being turned into text; the summary waits for them
    stopSpeech.current();
    try { await flushNotes(); } catch { /* best effort */ }
    // not waited for: the summary shows it when it is in
    saveLeftover().catch(() => {});
    await room.disconnect();
    // the room stops only what it sent: a call that never connected would
    // otherwise leave the camera light on
    tracks.forEach((track) => track.stop());
    onClosed(final);
  }, [room, tracks, onClosed, flushNotes, saveLeftover]);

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

  /* their own words, as text, for the summary; not when her plan has none */
  const route = useMemo(() => (join.analysis ? speechRoute(join) : null), [join]);
  const speech = useCallSpeech({
    callId: call.id, route, track: localMic?.track?.mediaStreamTrack, active: call.status === 'active' && micOn,
  });
  stopSpeech.current = speech.stop;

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

  /* the same call over other apps, once this one is left */
  const { inside, floating, canFloat, float } = useCallPip({
    picture: remoteVideo, showing: remoteVideoOn && !remoteLeft, micOn, camOn,
    onMic: () => { void toggleMic(); }, onCam: () => { void toggleCam(); }, onEnd: () => { void hangUp(); },
  });
  const mini = win.mini && !inside;
  /** a phone with the notes open: the sheet is there, but small and only to look at */
  const covered = panel !== null && !mini && window.innerWidth < 1024;
  const keyboard = useKeyboard(panel !== null && !mini && !inside && window.innerWidth < 1024);

  /* ----------------- what the other side added and nobody here has looked at */
  const incoming = share.messages.filter((m) => m.sender !== role).length;
  const [seen, setSeen] = useState(0);
  const readingTalk = panel === 'talk' && !inside;
  useEffect(() => { if (readingTalk) setSeen(incoming); }, [readingTalk, incoming]);
  const unread = readingTalk ? 0 : Math.max(0, incoming - seen);

  const written = `${share.theirs ?? ''}|${share.pictures.filter((p) => p.sender !== role).map((p) => p.id).join()}`;
  const [seenNotes, setSeenNotes] = useState('|');
  const readingNotes = panel === 'notes' && !inside;
  useEffect(() => { if (readingNotes) setSeenNotes(written); }, [readingNotes, written]);
  const notesNew = !readingNotes && written !== seenNotes && written !== '|';

  const { news } = sheet.board;
  const [seenNews, setSeenNews] = useState(0);
  const atBoard = boardOn && !mini && !inside && !covered;
  useEffect(() => { if (atBoard) setSeenNews(news); }, [atBoard, news]);
  const boardNew = !atBoard && news !== seenNews;

  const { makeRoom } = win;
  const openPanel = (next: PanelTab | null) => {
    if (mini && Boolean(next) !== Boolean(panel)) makeRoom(Boolean(next));
    setPanel(next);
  };

  /** the camera is wanted for a photo: most phones run one at a time */
  const pauseCamera = async () => {
    if (!camOn) return async () => {};
    await room.localParticipant.setCameraEnabled(false).catch(() => {});
    rerender();
    return async () => {
      if (closed.current) return;
      try { await room.localParticipant.setCameraEnabled(true); } catch (err) { setMediaError(String(err)); }
      rerender();
    };
  };

  const toggleBoard = () => {
    // it is up, behind the notes: bring it forward
    if (boardOn && covered) { setPanel(null); return; }
    if (boardOn && !mini) {
      // taken down for both by whoever put it up; the other only looks away
      if (openedBy === role) sheet.board.close(); else setAway(true);
      return;
    }
    if (mini) win.expand();
    if (window.innerWidth < 1024) setPanel(null);
    setAway(false);
    if (!openedBy) sheet.board.open();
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

  const hint = useBackHint(connected && !win.mini && !inside);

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

  /** room for only the most needed buttons */
  const narrow = mini && win.narrow;
  const wide = mini && win.wide;
  const small = mini || inside;

  const place: CSSProperties = inside ? { left: 0, top: 0, width: '100%', height: '100%' }
    : keyboard ? { left: 0, top: keyboard.top, width: '100%', height: keyboard.height } : win.style;

  return (
    <motion.div
      ref={win.frame} data-call
      role="dialog" aria-modal={!mini} aria-label={t(`call.aria.${call.kind}`, { name: other.name })}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      style={place}
      {...(mini ? win.drag : {})}
      className={cn(
        // above the page's own dialogs: a record can be opened under the small window
        'fixed flex overflow-hidden bg-[#043d2c] text-white', inside ? 'z-[300] !left-0 !top-0 !h-full !w-full' : 'z-[145]',
        !win.moving && !inside && !keyboard && 'transition-[left,top,width,height,border-radius] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
        mini ? 'touch-none select-none rounded-3xl shadow-[0_24px_60px_-12px_rgba(0,0,0,0.55)] ring-1 ring-white/30' : '',
        mini ? (wide ? 'flex-row' : 'flex-col') : 'flex-col lg:flex-row',
        mini && (win.moving ? 'cursor-grabbing' : 'cursor-grab'),
      )}
    >
      {mini && (
        <button
          type="button" aria-label={t('call.win.resize')} title={t('call.win.resize')}
          {...win.corner}
          onKeyDown={(e) => {
            const step: Record<string, [number, number]> = { ArrowLeft: [24, 0], ArrowRight: [-24, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] };
            const by = step[e.key];
            if (by) { e.preventDefault(); win.nudge(...by); }
          }}
          className="absolute left-0 top-0 z-30 h-9 w-9 cursor-nwse-resize touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span aria-hidden className="absolute left-2.5 top-2.5 h-3.5 w-3.5 rounded-tl-md border-l-[3px] border-t-[3px] border-white/90 drop-shadow" />
        </button>
      )}
      {/* ------------------------------------------------ the stage */}
      <div ref={stage} className={cn('relative min-h-0 min-w-0 overflow-hidden', mini && panel && !wide ? 'h-[38%] flex-none' : keyboard ? 'h-[104px] flex-none' : 'flex-1')}>
        <video poster={CLEAR}
          ref={remoteVideo}
          autoPlay playsInline onResize={fitPicture} onLoadedMetadata={fitPicture}
          className={cn('absolute transition-opacity duration-500', boardOn
            // in the corner, above the sheet they are both looking at
            ? cn('right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[16] h-20 w-16 rounded-2xl ring-2 ring-white/50 sm:right-6 sm:w-28', (small || keyboard) && 'hidden')
            : 'inset-0 h-full w-full', showWhole && !boardOn ? 'object-contain' : 'object-cover', remoteVideoOn && !remoteLeft ? 'opacity-100' : 'opacity-0')}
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
                    className={cn('relative grid place-items-center rounded-full bg-white font-extrabold text-emerald-800 transition-shadow duration-150',
                      small ? 'h-14 w-14 text-lg' : keyboard ? 'h-16 w-16 text-xl' : 'h-32 w-32 text-4xl')}
                    style={{ boxShadow: remote?.isSpeaking ? `0 0 0 ${8 + Math.round((remote.audioLevel ?? 0) * 26)}px rgba(255,255,255,0.28)` : '0 0 0 0 rgba(255,255,255,0)' }}
                  >
                    {initials(other.name)}
                  </span>
                </div>
                {!small && !keyboard && <div className="mt-6 text-2xl font-extrabold tracking-tight">{other.name}</div>}
                {!small && !keyboard && other.specialty && <div className="mt-0.5 text-[13px] text-white/85">{other.specialty}</div>}
                {!small && !keyboard && stageLine && <div className="mt-3 max-w-xs text-[14px] text-white/90">{stageLine}</div>}
                {!small && !keyboard && joinError && (
                  <div className="mt-3 max-w-sm rounded-2xl bg-black/25 px-4 py-2.5 text-[13px] text-white">
                    {t('call.stage.joinFailedHelp')}
                  </div>
                )}
                {!small && joinError && !ending && <ReconnectButton busy={rejoining} onClick={() => { void reconnect(); }} className="mt-5" />}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {boardOn && (
          <Whiteboard board={sheet.board} side={role ?? 'mother'} head={head} mini={small} bare={inside} still={small || covered} unsaved={sheet.unsaved}
            onSave={sheet.save} onClear={sheet.clear} onClose={toggleBoard} />
        )}

        {/* top bar */}
        <div className={cn('absolute inset-x-0 top-0 z-[15] flex items-start gap-3', !boardOn && 'bg-gradient-to-b from-black/55 to-transparent',
          inside ? 'p-1.5' : mini ? 'pb-6 pl-9 pr-2 pt-2' : 'px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6')}>
          {!small && (
            <button type="button" onClick={win.shrink} aria-label={t('call.win.shrink')} title={t('call.win.shrink')}
              className="grid h-11 w-11 flex-none place-items-center rounded-full bg-black/30 transition-colors hover:bg-black/45">
              <Minimize2 className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={cn('truncate font-bold', small ? 'text-[12.5px]' : 'text-[15px]')}>{other.name}</span>
              {remoteMuted && connected && <MicOff className="h-3.5 w-3.5 flex-none text-rose-300" aria-label={t('call.remoteMuted')} />}
            </div>
            <div className={cn('flex flex-wrap items-center gap-2 text-white/90', small ? 'mt-0.5 text-[10.5px]' : 'mt-1 text-[11.5px]')}>
              {statusChip && (
                <span className={cn('rounded-full px-2 py-0.5 font-bold tabular-nums', statusChip.tone)}>{statusChip.text}</span>
              )}
              {!small && !keyboard && <span className="flex items-center gap-1"><Lock className="h-3 w-3" /> {t('call.private')}</span>}
              {!small && !keyboard && !joinError && join.analysis && <SpeechControl speech={speech} brief={boardOn} test={join.speechTest} />}
            </div>
          </div>
          {mini && (
            <button type="button" onClick={win.expand} aria-label={t('call.win.expand')} title={t('call.win.expand')}
              className="relative grid h-9 w-9 flex-none place-items-center rounded-full bg-black/40 transition-colors hover:bg-black/60">
              <Maximize2 className="h-4 w-4" />
              {(boardNew || (narrow && notesNew && unread > 0)) && <NewMark className="absolute -right-0.5 -top-0.5" />}
            </button>
          )}
          {!small && !boardOn && canFloat && (
            <button type="button" onClick={() => { void float(); }} aria-pressed={floating} aria-label={t('call.win.float')} title={t('call.win.float')}
              className="grid h-11 w-11 flex-none place-items-center rounded-full bg-black/30 transition-colors hover:bg-black/45 aria-pressed:bg-white aria-pressed:text-emerald-800">
              <PictureInPicture2 className="h-5 w-5" />
            </button>
          )}
          {!small && !boardOn && conn === ConnectionState.Connected && <Quality q={quality} />}
          {conn === ConnectionState.Disconnected && !joinError && <WifiOff className="h-4 w-4 text-rose-300" />}
        </div>

        {/* how to make it small: the arrow alone is easy to miss */}
        <AnimatePresence>
          {hint && !small && !boardOn && !keyboard && (
            <motion.button
              key="hint" type="button" onClick={win.shrink}
              initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.15 } }}
              className="absolute left-4 top-[calc(max(1rem,env(safe-area-inset-top))+5.5rem)] z-[15] max-w-[calc(100%-9.5rem)] rounded-2xl bg-white px-3.5 py-2.5 text-left text-[13px] font-semibold leading-snug text-ink shadow-float sm:left-6"
            >
              <span aria-hidden className="absolute -top-1.5 left-4 h-3 w-3 rotate-45 rounded-[3px] bg-white" />
              {t('call.win.hint')}
            </motion.button>
          )}
        </AnimatePresence>

        {/* their own picture */}
        {video && <motion.div
          style={{ display: boardOn ? 'none' : undefined }}
          drag dragMomentum={false} dragElastic={0.1} dragConstraints={stage}
          className={cn((small || keyboard) && 'hidden', panel && 'max-lg:top-16 max-lg:h-24 max-lg:w-[72px] max-lg:rounded-2xl', "absolute right-3 top-28 z-10 h-40 w-28 cursor-grab overflow-hidden rounded-3xl bg-[#055840] shadow-2xl ring-2 ring-white/40 active:cursor-grabbing sm:right-6 sm:top-20 sm:h-52 sm:w-40")}
        >
          <video poster={CLEAR}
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
          {canFlip && camOn && !mini && (
            <button type="button" onClick={() => { void flip(); }} aria-label={t('call.ctl.flip')} title={t('call.ctl.flip')}
              className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-full bg-black/45 hover:bg-black/60">
              <SwitchCamera className="h-4 w-4" />
            </button>
          )}
        </motion.div>}

        {/* a browser that blocked sound until a tap */}
        {!room.canPlaybackAudio && (
          <button type="button" onClick={() => { void room.startAudio(); }}
            className="absolute left-1/2 top-1/3 z-10 flex -translate-x-1/2 whitespace-nowrap items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-bold text-ink shadow-float">
            <Volume2 className="h-4 w-4" /> {t('call.enableSound')}
          </button>
        )}

        {conn === ConnectionState.Disconnected && !joinError && !ending && !inside && (
          <ReconnectButton busy={rejoining} onClick={() => { void reconnect(); }}
            className={cn('absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap', mini ? 'bottom-16 px-3 py-2 text-[12.5px]' : 'bottom-36')} />
        )}

        {!small && !keyboard && (mediaError || (connected && quality === ConnectionQuality.Poor)) && (
          <div role="status" className="absolute inset-x-4 bottom-32 z-10 mx-auto max-w-md rounded-2xl bg-amber-200 px-4 py-2.5 text-center text-[13px] font-semibold text-amber-950 sm:bottom-36">
            {mediaError ? t('call.mediaBlocked') : t('call.weak')}
          </div>
        )}

        {/* controls */}
        {!inside && !keyboard && <div className={cn('pointer-events-none absolute inset-x-0 bottom-0 z-[14] flex justify-center [&>*]:pointer-events-auto', !boardOn && 'bg-gradient-to-t from-black/60 to-transparent',
          mini ? 'px-1.5 pb-2 pt-8' : 'px-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-12')}>
          <div className={cn('flex items-end', mini ? 'gap-2' : 'gap-2 rounded-[28px] bg-[#044e38]/85 px-3 py-3 min-[400px]:gap-3 sm:gap-4 sm:px-5')}>
            <ControlButton small={mini} label={micOn ? t('call.ctl.mute') : t('call.ctl.unmute')} active={micOn} onClick={toggleMic} disabled={!!joinError}>
              {micOn ? <Mic className="h-[22px] w-[22px]" /> : <MicOff className="h-[22px] w-[22px]" />}
            </ControlButton>
            {video && !narrow && <ControlButton small={mini} label={camOn ? t('call.ctl.cameraOff') : t('call.ctl.cameraOn')} active={camOn} onClick={toggleCam} disabled={!!joinError}>
              {camOn ? <Video className="h-[22px] w-[22px]" /> : <VideoOff className="h-[22px] w-[22px]" />}
            </ControlButton>}
            <ControlButton small={mini} label={t('call.tab.notes')} active={panel !== 'notes'} count={narrow ? unread : 0} fresh={notesNew}
              onClick={() => openPanel(panel === 'notes' ? null : narrow && unread ? 'talk' : 'notes')}>
              <NotebookPen className="h-[22px] w-[22px]" />
            </ControlButton>
            {!narrow && (
              <ControlButton small={mini} label={t('call.tab.talk')} active={panel !== 'talk'} count={unread} onClick={() => openPanel(panel === 'talk' ? null : 'talk')}>
                <MessageSquareText className="h-[22px] w-[22px]" />
              </ControlButton>
            )}
            {!mini && (
              <ControlButton label={t('call.board')} active={!atBoard} disabled={call.status !== 'active'} onClick={toggleBoard} fresh={boardNew}>
                <PenTool className="h-[22px] w-[22px]" />
              </ControlButton>
            )}
            <ControlButton small={mini} label={ringing && role === 'doctor' ? t('call.ctl.cancel') : t('call.ctl.end')} danger onClick={() => { void hangUp(); }} disabled={ending}>
              {ending ? <Loader2 className="h-6 w-6 animate-spin" /> : <PhoneOff className="h-6 w-6" />}
            </ControlButton>
          </div>
        </div>}
      </div>

      {/* ------------------------------------- notes and conversation */}
      <AnimatePresence initial={false}>
        {panel && !inside && (
          <motion.aside
            key="panel"
            initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className={cn('cursor-auto select-text border-white/15 bg-[#055840]',
              mini ? (wide ? 'w-1/2 flex-none border-l' : 'min-h-0 flex-1 border-t')
                : keyboard ? 'min-h-0 flex-1 border-t' : 'h-[58%] flex-none border-t lg:h-auto lg:w-[400px] lg:border-l lg:border-t-0')}
          >
            <CallSidePanel tab={panel} onTab={setPanel} onClose={() => openPanel(null)} share={share} role={role} unread={unread} notesNew={notesNew} boardNew={boardNew} compact={mini}
              live={call.status === 'active'} onBoard={toggleBoard} pauseCamera={video ? pauseCamera : undefined} />
          </motion.aside>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
