import { useCallback, useEffect, useRef, useState } from 'react';
import { ConnectionState, RoomEvent, type Room } from 'livekit-client';
import { api, type CallMessage, type CallPicture } from '@/lib/api';
import type { NewPicture } from './PictureAdder';

const TOPIC = 'mc-share';
const POLL_MS = 5000;
/** LiveKit's reliable packets hold about 15 KB; longer notes are fetched instead. */
const MAX_PACKET = 13_000;

type Packet = { t: 'notes'; text: string } | { t: 'message'; m: CallMessage } | { t: 'sync' } | { t: 'pictures' };
export type SaveState = 'loading' | 'idle' | 'saving' | 'saved' | 'error';

export interface CallShare {
  mine: string;
  setMine: (v: string) => void;
  saveState: SaveState;
  /** the other side's notes; null where they are private to them */
  theirs: string | null;
  messages: CallMessage[];
  say: (body: string) => Promise<void>;
  /** photos and whiteboards from both sides */
  pictures: CallPicture[];
  addPicture: (p: NewPicture) => Promise<CallPicture>;
  removePicture: (id: string) => Promise<void>;
  /** save anything typed in the last second */
  flush: () => Promise<void>;
}

/**
 * What both sides write during a call: their notes and the conversation.
 *
 * Every word is saved on the server (a second after typing stops, and again
 * as the call or the page closes). It also goes straight to the other
 * browser over the call's own connection, so notes appear as they are typed.
 * Asking the server every few seconds covers whatever that misses.
 *
 * It lives with the call, not with the panel: closing the panel changes
 * nothing about what is saved or received.
 */
export function useCallShare(callId: string, room: Room): CallShare {
  const [mine, setMineState] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('loading');
  const [theirs, setTheirs] = useState<string | null>('');
  const [messages, setMessages] = useState<CallMessage[]>([]);
  const [pictures, setPictures] = useState<CallPicture[]>([]);
  const latest = useRef('');
  const dirty = useRef(false);
  const saveTimer = useRef(0);
  const sendTimer = useRef(0);
  const lastLive = useRef(0);
  const lastId = useRef(0);

  const publish = useCallback((p: Packet) => {
    if (room.state !== ConnectionState.Connected) return;
    let bytes = new TextEncoder().encode(JSON.stringify(p));
    if (bytes.length > MAX_PACKET) bytes = new TextEncoder().encode(JSON.stringify({ t: 'sync' }));
    room.localParticipant.publishData(bytes, { reliable: true, topic: TOPIC }).catch(() => { /* the poll brings it */ });
  }, [room]);

  const addMessages = useCallback((list: CallMessage[]) => {
    if (!list.length) return;
    setMessages((cur) => {
      const known = new Set(cur.map((m) => m.id));
      const fresh = list.filter((m) => !known.has(m.id));
      return fresh.length ? [...cur, ...fresh].sort((a, b) => Number(a.id) - Number(b.id)) : cur;
    });
  }, []);

  const showPictures = useCallback((list: CallPicture[]) => {
    const key = (l: CallPicture[]) => l.map((p) => p.id).join();
    setPictures((cur) => (key(cur) === key(list) ? cur : list));
  }, []);

  /* what is already there: a rejoined call has notes and messages */
  const load = useCallback(async () => {
    const n = await api.getCallNotes(callId);
    // typed before this answered: what they typed wins
    if (!dirty.current) { latest.current = n.notes; setMineState(n.notes); }
    setTheirs(n.theirs ? n.theirs.notes : null);
    addMessages(n.messages);
    showPictures(n.pictures);
    lastId.current = Number(n.messages[n.messages.length - 1]?.id ?? 0);
    setSaveState('idle');
  }, [callId, addMessages, showPictures]);

  const loaded = useRef(false);
  const poll = useCallback(async () => {
    try {
      if (!loaded.current) { await load(); loaded.current = true; return; }
      const s = await api.getCallShared(callId, lastId.current);
      // a poll can be a second behind the words that came straight from them
      if (Date.now() - lastLive.current > 4000) setTheirs(s.theirs ? s.theirs.notes : null);
      addMessages(s.messages);
      showPictures(s.pictures);
      if (s.messages.length) lastId.current = Number(s.messages[s.messages.length - 1].id);
    } catch { /* offline for a moment: the next one tries again */ }
  }, [callId, load, addMessages, showPictures]);

  useEffect(() => {
    void poll();
    const id = window.setInterval(() => { void poll(); }, POLL_MS);
    return () => window.clearInterval(id);
  }, [poll]);

  /* straight from the other browser */
  useEffect(() => {
    const onData = (payload: Uint8Array, _who: unknown, _kind: unknown, topic?: string) => {
      if (topic !== TOPIC) return;
      try {
        const p = JSON.parse(new TextDecoder().decode(payload)) as Packet;
        if (p.t === 'notes' && typeof p.text === 'string') { lastLive.current = Date.now(); setTheirs(p.text); }
        else if (p.t === 'message' && p.m && typeof p.m.body === 'string') addMessages([p.m]);
        else if (p.t === 'pictures') void poll();
        else if (p.t === 'sync') { lastLive.current = 0; window.setTimeout(() => { void poll(); }, 1600); }
      } catch { /* not ours */ }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => { room.off(RoomEvent.DataReceived, onData); };
  }, [room, addMessages, poll]);

  const flush = useCallback(async () => {
    window.clearTimeout(saveTimer.current);
    if (!dirty.current) return;
    dirty.current = false;
    setSaveState('saving');
    try {
      await api.saveCallNotes(callId, { notes: latest.current });
      setSaveState(dirty.current ? 'saving' : 'saved');
    } catch {
      dirty.current = true;
      setSaveState('error');
      saveTimer.current = window.setTimeout(() => { void flush(); }, 4000);
    }
  }, [callId]);

  const setMine = useCallback((v: string) => {
    setMineState(v);
    latest.current = v;
    dirty.current = true;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { void flush(); }, 1000);
    if (!sendTimer.current) {
      sendTimer.current = window.setTimeout(() => {
        sendTimer.current = 0;
        publish({ t: 'notes', text: latest.current });
      }, 250);
    }
  }, [flush, publish]);

  /* leaving the tab, or closing it, must not cost the last sentence */
  useEffect(() => {
    const save = () => {
      if (dirty.current) void api.saveCallNotes(callId, { notes: latest.current }, true).catch(() => {});
    };
    const onHide = () => { if (document.visibilityState === 'hidden') save(); };
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', onHide);
      window.clearTimeout(saveTimer.current);
      window.clearTimeout(sendTimer.current);
      sendTimer.current = 0;
      save();
    };
  }, [callId]);

  const say = useCallback(async (body: string) => {
    const m = await api.sendCallMessage(callId, body);
    addMessages([m]);
    publish({ t: 'message', m });
  }, [callId, addMessages, publish]);

  const addPicture = useCallback(async (p: NewPicture) => {
    const pic = await api.addCallPicture(callId, p);
    setPictures((cur) => (cur.some((x) => x.id === pic.id) ? cur : [...cur, pic]));
    publish({ t: 'pictures' });
    return pic;
  }, [callId, publish]);
  const removePicture = useCallback(async (id: string) => {
    await api.removeCallPicture(callId, id);
    setPictures((cur) => cur.filter((x) => x.id !== id));
    publish({ t: 'pictures' });
  }, [callId, publish]);

  return { mine, setMine, saveState, theirs, messages, say, flush, pictures, addPicture, removePicture };
}
