import { useEffect, useRef } from 'react';

/** Between one dot and the next, in CSS pixels. */
const GAP = 11;
/** It moves in steps, like a machine, and that also keeps a cheap phone cool. */
const FRAME_MS = 1000 / 24;

/** How a dot looks at each step, from resting to the hot front of a sweep. */
const LEVELS: [radius: number, colour: string][] = [
  [1, 'rgba(255, 110, 125, 0.13)'],
  [1.25, 'rgba(255, 70, 90, 0.30)'],
  [1.6, 'rgba(255, 56, 78, 0.52)'],
  [2, 'rgba(255, 60, 80, 0.78)'],
  [2.4, 'rgba(255, 150, 140, 0.95)'],
];

/** Sweeps: how wide, how fast (pixels a second), how strong, where it starts. */
const SWEEPS = [
  { tail: 230, speed: 74, power: 1, at: 0 },
  { tail: 130, speed: 118, power: 0.72, at: 0.42 },
  { tail: 310, speed: 47, power: 0.6, at: 0.7 },
  { tail: 190, speed: 92, power: 0.85, at: 0.22 },
];

/** The same number from 0 to 1 for the same dot, so the grid looks wired and not noisy. */
const fixed = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * A panel of dots, lit by sweeps that cross it on a slant — the machine-made
 * sister of BeamsBackground. Fills its parent. Stands still for people who ask
 * for less motion, and stops while it is off the screen.
 */
export function DotMatrix() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !host || !ctx) return undefined;

    let w = 0; let h = 0; let raf = 0; let last = 0;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const draw = (seconds: number) => {
      ctx.clearRect(0, 0, w, h);
      const span = w * 0.85 + h * 0.53;
      const paths = LEVELS.map(() => new Path2D());
      for (let row = 0, y = GAP / 2; y < h; row += 1, y += GAP) {
        for (let col = 0, x = GAP / 2; x < w; col += 1, x += GAP) {
          // how far along the slant this dot is, from the bottom left corner
          const along = x * 0.85 + (h - y) * 0.53;
          let light = 0;
          for (const s of SWEEPS) {
            const round = span + s.tail * 0.6;
            const behind = ((seconds * s.speed + s.at * round) % round) - along;
            // a hard front and a long fading tail
            if (behind >= 0 && behind < s.tail) light = Math.max(light, s.power * (1 - behind / s.tail) ** 1.4);
          }
          // full strength round the rim, calmer in the middle where words sit
          const rim = Math.max(0, 1 - Math.min(x, y, w - x, h - y) / 64);
          light *= 0.6 + 0.4 * rim;
          const spark = fixed(col, row);
          const level = Math.min(LEVELS.length - 1, Math.floor(light * 4.2 + spark * 0.85));
          const r = LEVELS[level][0];
          paths[level].moveTo(x + r, y);
          paths[level].arc(x, y, r, 0, Math.PI * 2);
        }
      }
      paths.forEach((path, i) => { ctx.fillStyle = LEVELS[i][1]; ctx.fill(path); });
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < FRAME_MS) return;
      last = now;
      draw(now / 1000);
    };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };

    const sizes = new ResizeObserver(() => {
      const box = host.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, box.width);
      h = Math.max(1, box.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(still ? 4 : performance.now() / 1000);
    });
    sizes.observe(host);

    const seen = new IntersectionObserver(([entry]) => {
      stop();
      if (entry.isIntersecting && !still) raf = requestAnimationFrame(loop);
    });
    seen.observe(host);

    return () => { stop(); sizes.disconnect(); seen.disconnect(); };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}
