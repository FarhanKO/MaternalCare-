import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ConnectionState, RoomEvent, type Room } from 'livekit-client';
import type { CallPicture } from '@/lib/api';
import { Board, boardImage, type BoardPacket, type Side } from './board';
import { todayHere, type NewPicture, type PictureKind } from './PictureAdder';

const TOPIC = 'mc-board';

/**
 * The shared whiteboard, wired to the call: marks go straight to the other
 * browser over the call's own connection, and saving makes a picture of the
 * sheet. Whoever put the board up saves what is on it if the call ends first.
 */
export function useBoard(room: Room, side: Side, head: { left: string; right: string }, share: {
  addPicture: (p: NewPicture) => Promise<CallPicture>; removePicture: (id: string) => Promise<void>;
}) {
  const board = useMemo(() => new Board(side, (p: BoardPacket) => {
    if (room.state !== ConnectionState.Connected) return;       // made good by sync() on reconnecting
    room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(p)), { reliable: true, topic: TOPIC }).catch(() => {});
  }), [room, side]);

  useEffect(() => {
    const onData = (payload: Uint8Array, _who: unknown, _kind: unknown, topic?: string) => {
      if (topic !== TOPIC) return;
      try { board.receive(JSON.parse(new TextDecoder().decode(payload)) as BoardPacket); } catch { /* not ours */ }
    };
    const sync = () => board.sync();
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.Connected, sync);
    room.on(RoomEvent.Reconnected, sync);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.Connected, sync);
      room.off(RoomEvent.Reconnected, sync);
    };
  }, [room, board]);

  // the screen needs only this much; the sheet itself listens to every point
  const state = useSyncExternalStore(board.subscribe, () => `${board.openedBy ?? ''}|${board.empty}|${board.canUndo}|${board.version}|${board.news}`);
  const headRef = useRef(head);
  headRef.current = head;
  const shareRef = useRef(share);
  shareRef.current = share;

  /** the version last saved, and where: saving the same sheet again replaces that picture */
  const saved = useRef<{ version: number; id: string; kind: PictureKind } | null>(null);
  const [, showSaved] = useState(0);
  const save = useCallback(async (kind: PictureKind) => {
    const { version } = board;
    const old = saved.current;
    const pic = await shareRef.current.addPicture({ image: await boardImage(board, headRef.current), kind, takenOn: todayHere(), board: true });
    saved.current = { version, id: pic.id, kind };
    showSaved((n) => n + 1);
    if (old && old.kind === kind) await shareRef.current.removePicture(old.id).catch(() => { /* two copies are better than none */ });
  }, [board]);

  /** a new sheet: the picture already saved stays as it is */
  const clear = useCallback(() => {
    saved.current = null;
    board.clear();
  }, [board]);

  const owner = useRef(false);
  if (board.openedBy === side) owner.current = true;
  const saveLeftover = useCallback(async () => {
    if (!owner.current || board.empty || saved.current?.version === board.version) return;
    await save(saved.current?.kind ?? 'note');
  }, [board, save]);

  return {
    board, state, save, clear, saveLeftover,
    openedBy: board.openedBy,
    unsaved: !board.empty && saved.current?.version !== board.version,
  };
}
