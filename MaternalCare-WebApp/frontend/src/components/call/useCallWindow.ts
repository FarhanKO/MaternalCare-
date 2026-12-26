import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { onBack } from '@/lib/backStack';

interface Rect { x: number; y: number; w: number; h: number }

const EDGE = 8;
const MIN_W = 148;
const MIN_H = 160;
const phone = () => window.innerWidth < 640;

function clamp(r: Rect): Rect {
  const w = Math.min(Math.max(r.w, MIN_W), window.innerWidth - EDGE * 2);
  const h = Math.min(Math.max(r.h, MIN_H), window.innerHeight - EDGE * 2);
  return {
    w, h,
    x: Math.min(Math.max(r.x, EDGE), window.innerWidth - w - EDGE),
    y: Math.min(Math.max(r.y, EDGE), window.innerHeight - h - EDGE),
  };
}

/** Bottom right, clear of a phone's tab bar. */
function resting(video: boolean): Rect {
  const w = phone() ? 156 : video ? 340 : 280;
  const h = phone() ? 220 : video ? 250 : 190;
  return clamp({ w, h, x: window.innerWidth, y: window.innerHeight - h - (phone() ? 96 : 24) });
}

/**
 * The call at two sizes: the whole screen, or a window over the page that can
 * be dragged anywhere and pulled larger or smaller. "Back" (the browser's or
 * the phone's) shrinks a full-screen call, as other calling apps do; the call
 * itself goes on.
 */
export function useCallWindow(video: boolean, onShrink: () => void) {
  const [mini, setMini] = useState(false);
  const [rect, setRect] = useState<Rect>(() => resting(video));
  const [moving, setMoving] = useState(false);
  /** the size before the notes needed more room */
  const before = useRef<Rect | null>(null);
  const placed = useRef(false);

  /* full screen owns one step of history, so back has something to undo */
  const entered = useRef(false);
  const enter = useCallback(() => {
    if (entered.current) return;
    entered.current = true;
    window.history.pushState({ ...window.history.state, mcCall: true }, '');
  }, []);
  const leave = useCallback(() => {
    if (!entered.current) return;
    entered.current = false;
    if (window.history.state?.mcCall) window.history.back();
  }, []);

  const shrink = useCallback(() => {
    if (!placed.current) { placed.current = true; setRect(resting(video)); } else setRect(clamp);
    setMini(true);
    onShrink();
    leave();
  }, [leave, video, onShrink]);
  const expand = useCallback(() => { setMini(false); enter(); }, [enter]);

  const miniRef = useRef(mini);
  miniRef.current = mini;
  useEffect(() => {
    enter();
    const onPop = () => {
      if (!entered.current || miniRef.current || window.history.state?.mcCall) return;
      entered.current = false;          // the browser already took the step back
      shrink();
    };
    window.addEventListener('popstate', onPop);
    const off = onBack(() => {
      if (miniRef.current) return false;
      shrink();
      return true;
    });
    const onResize = () => setRect(clamp);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('resize', onResize);
      off();
    };
  }, [enter, shrink]);

  /* ---------------------------------------------- dragging and resizing */
  const grab = useRef<{ id: number; x: number; y: number; from: Rect; kind: 'move' | 'size'; moved: boolean } | null>(null);

  const down = (kind: 'move' | 'size') => (e: PointerEvent<HTMLElement>) => {
    if (!mini || e.button !== 0) return;
    if (kind === 'move' && (e.target as HTMLElement).closest('button, textarea, input, a, [data-no-drag]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: rect, kind, moved: false };
    e.stopPropagation();
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    if (!g.moved) { g.moved = true; setMoving(true); }
    setRect(clamp(g.kind === 'move'
      ? { ...g.from, x: g.from.x + dx, y: g.from.y + dy }
      // pulled from the top left corner: the opposite corner stays where it is
      : sized(g.from, dx, dy)));
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    grab.current = null;
    setMoving(false);
    // a tap on the small picture opens it again, as it does on a phone
    if (g.kind === 'move' && !g.moved && e.type === 'pointerup' && e.pointerType === 'touch') expand();
  };

  /** arrow keys on the corner handle, for anyone not using a pointer */
  const nudge = (dw: number, dh: number) => setRect((r) => sized(r, -dw, -dh));

  /** the notes need more room than a small picture; give it back after */
  const makeRoom = useCallback((open: boolean) => {
    setRect((r) => {
      if (open) {
        before.current = r;
        const w = Math.max(r.w, phone() ? window.innerWidth - EDGE * 2 : 360);
        const h = Math.max(r.h, Math.min(window.innerHeight * (phone() ? 0.66 : 0.8), 600));
        return clamp({ w, h, x: r.x + r.w - w, y: r.y + r.h - h });
      }
      const old = before.current;
      before.current = null;
      return old ? clamp({ w: old.w, h: old.h, x: r.x + r.w - old.w, y: r.y + r.h - old.h }) : r;
    });
  }, []);

  const style: CSSProperties = mini
    ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h }
    : { left: 0, top: 0, width: '100%', height: '100%' };

  return {
    mini, moving, style, width: mini ? rect.w : window.innerWidth, height: mini ? rect.h : window.innerHeight,
    shrink, expand, leave, makeRoom, nudge,
    drag: { onPointerDown: down('move'), onPointerMove: move, onPointerUp: up, onPointerCancel: up, onDoubleClick: () => { if (mini) expand(); } },
    corner: { onPointerDown: down('size'), onPointerMove: move, onPointerUp: up, onPointerCancel: up },
  };
}

function sized(from: Rect, dx: number, dy: number): Rect {
  const right = from.x + from.w;
  const bottom = from.y + from.h;
  const w = Math.min(Math.max(from.w - dx, MIN_W), right - EDGE);
  const h = Math.min(Math.max(from.h - dy, MIN_H), bottom - EDGE);
  return { w, h, x: right - w, y: bottom - h };
}
