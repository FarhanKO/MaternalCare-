import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent,
} from 'react';
import { useLocation } from 'react-router-dom';
import { onBack } from '@/lib/backStack';
import { isNative } from '@/lib/native';

interface Rect { x: number; y: number; w: number; h: number }
interface Point { x: number; y: number }

const EDGE = 8;
const MIN_W = 148;
const MIN_H = 160;
/** where the small window's layout changes: fewer buttons under one, notes beside the picture over the other */
export const NARROW = 250;
export const WIDE = 620;
const layout = (w: number) => (w < NARROW ? 0 : w < WIDE ? 1 : 2);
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

/** On a phone, let go anywhere and it goes to the nearer side, out of the way of the page. */
function toSide(r: Rect): Rect {
  if (!phone()) return r;
  const left = r.x + r.w / 2 < window.innerWidth / 2;
  return clamp({ ...r, x: left ? EDGE : window.innerWidth - r.w - EDGE });
}

/** `k` times the size, the same shape, with the point under the fingers staying under them. */
function scaled(from: Rect, k: number, at: Point, now: Point = at): Rect {
  const least = Math.min(1, Math.max(MIN_W / from.w, MIN_H / from.h));
  const most = Math.max(1, Math.min((window.innerWidth - EDGE * 2) / from.w, (window.innerHeight - EDGE * 2) / from.h));
  const by = Math.min(Math.max(k, least), most);
  const w = from.w * by;
  const h = from.h * by;
  return clamp({ w, h, x: now.x - ((at.x - from.x) / from.w) * w, y: now.y - ((at.y - from.y) / from.h) * h });
}

/** Pulled from the top left corner: the opposite corner stays where it is. */
function pulled(from: Rect, dx: number, dy: number): Rect {
  const right = from.x + from.w;
  const bottom = from.y + from.h;
  const w = Math.min(Math.max(from.w - dx, MIN_W), right - EDGE);
  const h = Math.min(Math.max(from.h - dy, MIN_H), bottom - EDGE);
  return { w, h, x: right - w, y: bottom - h };
}

/**
 * The call at two sizes: the whole screen, or a window over the page that can
 * be dragged anywhere and made larger or smaller, by its corner or with two
 * fingers. "Back" (the button, or a slide in from the edge of the screen)
 * shrinks a full-screen call, as other calling apps do; the call goes on.
 *
 * While a finger moves it, the window's place is written straight to the page
 * and React hears of it at the end: the call's buttons, notes and pictures
 * would otherwise all be worked out again for every pixel.
 */
export function useCallWindow(video: boolean, onShrink: () => void) {
  const frame = useRef<HTMLDivElement>(null);
  const [mini, setMini] = useState(false);
  const [rect, setRect] = useState<Rect>(() => resting(video));
  const [moving, setMoving] = useState(false);
  /** where it is this moment; ahead of `rect` during a drag */
  const at = useRef(rect);
  /** where they left it: a keyboard or a turned phone moves it only for a while */
  const home = useRef<Rect | null>(null);
  /** the size before the notes needed more room */
  const before = useRef<Rect | null>(null);

  const place = useCallback((r: Rect) => {
    const s = frame.current?.style;
    if (!s) return;
    s.left = `${r.x}px`; s.top = `${r.y}px`; s.width = `${r.w}px`; s.height = `${r.h}px`;
  }, []);
  const drawing = useRef(0);
  /** during a drag */
  const follow = useCallback((r: Rect) => {
    if (layout(r.w) !== layout(at.current.w)) setRect(r);
    at.current = r;
    if (!drawing.current) drawing.current = requestAnimationFrame(() => { drawing.current = 0; place(at.current); });
  }, [place]);
  /** for good */
  const settle = useCallback((r: Rect) => {
    cancelAnimationFrame(drawing.current);
    drawing.current = 0;
    at.current = r;
    home.current = r;
    setMoving(false);
    setRect(r);
  }, []);
  // React writes only what differs from its last render, which a drag has since moved
  useLayoutEffect(() => { if (mini && !moving) place(rect); }, [mini, moving, rect, place]);
  useEffect(() => () => cancelAnimationFrame(drawing.current), []);

  const shrink = useCallback(() => {
    // opened full with the notes out: it comes back as the small picture it was
    if (before.current) { home.current = before.current; before.current = null; }
    settle(home.current ? clamp(home.current) : resting(video));
    setMini(true);
    onShrink();
  }, [settle, video, onShrink]);
  const expand = useCallback(() => setMini(false), []);

  useEffect(() => (mini ? undefined : onBack(shrink)), [mini, shrink]);

  // small, "back" is the page's own again: except on the first page of the
  // visit, where it would leave the site and take the call with it
  const { key } = useLocation();
  useEffect(() => {
    if (!mini || isNative || (window.history.state?.idx ?? 0) > 0) return undefined;
    return onBack(() => { frame.current?.animate([{ scale: 1 }, { scale: 1.06 }, { scale: 1 }], { duration: 360, easing: 'ease-out' }); });
  }, [mini, key]);

  useEffect(() => {
    const onResize = () => { if (home.current) { at.current = clamp(home.current); setRect(at.current); } };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  /* ------------------------------ dragging, the corner, and two fingers */
  const points = useRef(new Map<number, Point>());
  const grab = useRef<{ id: number; from: Rect; start: Point; kind: 'move' | 'size'; moved: boolean } | null>(null);
  const pinch = useRef<{ from: Rect; far: number; mid: Point } | null>(null);
  const two = () => {
    const [a, b] = [...points.current.values()];
    return { far: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  useEffect(() => { if (!mini) { points.current.clear(); grab.current = null; pinch.current = null; } }, [mini]);

  const down = (kind: 'move' | 'size') => (e: PointerEvent<HTMLElement>) => {
    if (!mini || e.button !== 0) return;
    const on = e.target as HTMLElement;
    if (kind === 'move' && on.closest('[data-no-drag]')) return;
    if (kind === 'size') e.stopPropagation();
    const point = { x: e.clientX, y: e.clientY };
    if (e.isPrimary) points.current.clear();       // the first finger: nothing older can still be down
    points.current.set(e.pointerId, point);
    if (points.current.size === 2) {
      // a second finger, wherever it lands: from here on it is a pinch and not a press
      for (const id of points.current.keys()) { try { frame.current?.setPointerCapture(id); } catch { /* let go already */ } }
      grab.current = null;
      pinch.current = { from: at.current, ...two() };
      setMoving(true);
      return;
    }
    if (points.current.size > 2 || (kind === 'move' && on.closest('button, textarea, input, a'))) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { id: e.pointerId, from: at.current, start: point, kind, moved: false };
  };
  // the corner is inside the window, so its moves arrive here as well
  const move = (e: PointerEvent<HTMLElement>) => {
    if (!points.current.has(e.pointerId)) return;
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = pinch.current;
    if (p) {
      const now = two();
      follow(scaled(p.from, now.far / p.far, p.mid, now.mid));
      return;
    }
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.start.x;
    const dy = e.clientY - g.start.y;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    if (!g.moved) { g.moved = true; setMoving(true); }
    follow(g.kind === 'move' ? clamp({ ...g.from, x: g.from.x + dx, y: g.from.y + dy }) : pulled(g.from, dx, dy));
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    if (!points.current.delete(e.pointerId)) return;
    if (pinch.current) {
      if (points.current.size > 1) { pinch.current = { from: at.current, ...two() }; return; }
      // the finger still down does nothing more until it is lifted
      pinch.current = null;
      settle(toSide(at.current));
      return;
    }
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    grab.current = null;
    if (g.moved) settle(g.kind === 'move' ? toSide(at.current) : at.current);
    // a tap on the small picture opens it again, as it does on a phone
    else if (g.kind === 'move' && e.type === 'pointerup' && e.pointerType === 'touch') expand();
  };

  /* two fingers on a laptop's touchpad reach a page as ctrl + wheel */
  useEffect(() => {
    const el = frame.current;
    if (!mini || !el) return undefined;
    let done = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();                    // or the whole page would zoom
      setMoving(true);
      follow(scaled(at.current, Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01), { x: e.clientX, y: e.clientY }));
      window.clearTimeout(done);
      done = window.setTimeout(() => settle(at.current), 160);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { window.clearTimeout(done); el.removeEventListener('wheel', onWheel); };
  }, [mini, follow, settle]);

  /** arrow keys on the corner handle, for anyone not using a pointer */
  const nudge = (dw: number, dh: number) => settle(pulled(at.current, -dw, -dh));

  /** the notes need more room than a small picture; give it back after */
  const makeRoom = useCallback((open: boolean) => {
    const r = at.current;
    if (open) {
      before.current = r;
      const w = Math.max(r.w, phone() ? window.innerWidth - EDGE * 2 : 360);
      const h = Math.max(r.h, Math.min(window.innerHeight * (phone() ? 0.66 : 0.8), 600));
      settle(clamp({ w, h, x: r.x + r.w - w, y: r.y + r.h - h }));
      return;
    }
    const old = before.current;
    before.current = null;
    if (old) settle(toSide(clamp({ w: old.w, h: old.h, x: r.x + r.w - old.w, y: r.y + r.h - old.h })));
  }, [settle]);

  const style: CSSProperties = mini
    ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h }
    : { left: 0, top: 0, width: '100%', height: '100%' };

  return {
    frame, mini, moving, style, narrow: mini && rect.w < NARROW, wide: mini && rect.w >= WIDE,
    shrink, expand, makeRoom, nudge,
    drag: { onPointerDown: down('move'), onPointerMove: move, onPointerUp: up, onPointerCancel: up, onDoubleClick: () => { if (mini) expand(); } },
    corner: { onPointerDown: down('size') },
  };
}
