import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalTrack } from 'livekit-client';
import { api, type VideoCall } from '@/lib/api';
import { CallGate } from './CallGate';
import CallScreen from './CallScreen';
import type { CallRequest, CallSession } from './CallProvider';

/**
 * One call from the button press to the hang-up: permission first, then the
 * room.
 *
 * When she answers, the server is told at once, so the ring does not run out
 * while she is reading the permission prompt. When the clinician starts a
 * call it rings only after their microphone is ready, so nobody picks up to
 * silence.
 */
export default function CallStage({
  request, onClosed, onFailed, onCancelled,
}: {
  request: CallRequest;
  onClosed: (final: VideoCall) => void;
  onFailed: (err: unknown) => void;
  onCancelled: () => void;
}) {
  const [session, setSession] = useState<CallSession | null>(null);
  const [tracks, setTracks] = useState<LocalTrack[] | null>(null);
  const opened = useRef(false);
  const over = useRef(false);
  const held = useRef<LocalTrack[]>([]);

  const letGo = useCallback(() => {
    held.current.forEach((track) => track.stop());
    held.current = [];
  }, []);

  const open = useCallback(async () => {
    if (opened.current) return;
    opened.current = true;
    try {
      const s = await request.open();
      // cancelled while the server was answering: hang up what it just opened
      if (over.current) void api.endCall(s.call.id).catch(() => {});
      else setSession(s);
    } catch (err) {
      if (over.current) return;
      over.current = true;
      letGo();
      onFailed(err);
    }
  }, [request, letGo, onFailed]);

  useEffect(() => { if (request.openFirst) void open(); }, [request, open]);

  const ready = useCallback((got: LocalTrack[]) => {
    if (over.current) { got.forEach((track) => track.stop()); return; }
    held.current = got;
    setTracks(got);
    void open();
  }, [open]);

  const cancel = () => {
    over.current = true;
    letGo();
    if (session) void api.endCall(session.call.id).catch(() => {});
    onCancelled();
  };

  if (session && tracks) return <CallScreen session={session} tracks={tracks} onClosed={onClosed} />;
  return (
    <CallGate kind={request.kind} name={request.name} waiting={Boolean(tracks)} onReady={ready} onCancel={cancel} />
  );
}
