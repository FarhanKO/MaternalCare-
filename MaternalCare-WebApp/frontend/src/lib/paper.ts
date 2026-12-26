/**
 * Finding the sheet of paper in a photograph, and laying it flat.
 *
 * Paper is the large, light, colourless four-sided thing in the picture. That
 * is all this looks for, and it only answers when it is sure: a page on a
 * white bed sheet, two overlapping slips or a hand across a corner give null,
 * and the photograph is kept as it was taken. A wrong crop could cut off a
 * dose, so "not sure" always means "leave it".
 */

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Point { x: number; y: number }
/** top left, top right, bottom right, bottom left */
export type Quad = [Point, Point, Point, Point];

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const area = (q: Point[]) => Math.abs(q.reduce((s, p, i) => {
  const n = q[(i + 1) % q.length];
  return s + p.x * n.y - n.x * p.y;
}, 0)) / 2;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;

/** Largest (or smallest) value within `r` pixels, along rows and then columns. */
function spread(src: Uint8Array, w: number, h: number, r: number, pick: (a: number, b: number) => number) {
  const pass = (from: Uint8Array, len: number, lines: number, step: number, line: number) => {
    const out = new Uint8Array(from.length);
    for (let l = 0; l < lines; l += 1) {
      for (let i = 0; i < len; i += 1) {
        let v = from[l * line + i * step];
        for (let k = Math.max(0, i - r); k <= Math.min(len - 1, i + r); k += 1) v = pick(v, from[l * line + k * step]);
        out[l * line + i * step] = v;
      }
    }
    return out;
  };
  return pass(pass(src, w, h, 1, w), h, w, w, 1);
}

/** The level that best splits the picture into light and dark (Otsu). */
function splitLevel(v: Uint8Array) {
  const hist = new Array<number>(256).fill(0);
  for (const x of v) hist[x] += 1;
  let sum = 0;
  hist.forEach((n, i) => { sum += n * i; });
  let below = 0; let sumBelow = 0; let best = 0; let level = 128;
  for (let t = 0; t < 256; t += 1) {
    below += hist[t];
    if (!below) continue;
    const above = v.length - below;
    if (!above) break;
    sumBelow += t * hist[t];
    const gap = sumBelow / below - (sum - sumBelow) / above;
    const score = below * above * gap * gap;
    if (score > best) { best = score; level = t; }
  }
  return level;
}

/** The biggest connected light patch, as a mask. */
function biggestPatch(v: Uint8Array, w: number, h: number, level: number) {
  const seen = new Int32Array(v.length);
  const queue = new Int32Array(v.length);
  let best = 0; let bestLabel = 0; let label = 0;
  for (let s = 0; s < v.length; s += 1) {
    if (seen[s] || v[s] <= level) continue;
    label += 1;
    let head = 0; let tail = 0;
    queue[tail++] = s; seen[s] = label;
    while (head < tail) {
      const p = queue[head++]; const x = p % w;
      for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (n >= 0 && n < v.length && !seen[n] && v[n] > level) { seen[n] = label; queue[tail++] = n; }
      }
    }
    if (tail > best) { best = tail; bestLabel = label; }
  }
  return { size: best, has: (i: number) => best > 0 && seen[i] === bestLabel };
}

function hullOf(has: (i: number) => boolean, w: number, h: number) {
  const pts: Point[] = [];
  for (let y = 0; y < h; y += 1) {
    let l = -1; let r = -1;
    for (let x = 0; x < w; x += 1) if (has(y * w + x)) { if (l < 0) l = x; r = x; }
    if (l >= 0) pts.push({ x: l, y }, { x: r, y });
  }
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  const hull = [...half(pts), ...half([...pts].reverse())];
  // the points that matter least go first, until few enough are left to try every four
  while (hull.length > 24) {
    let least = Infinity; let at = 0;
    for (let i = 0; i < hull.length; i += 1) {
      const a = Math.abs(cross(hull[(i + hull.length - 1) % hull.length], hull[i], hull[(i + 1) % hull.length]));
      if (a < least) { least = a; at = i; }
    }
    hull.splice(at, 1);
  }
  return hull;
}

function largestFour(hull: Point[]): Point[] | null {
  let best = 0; let out: Point[] | null = null;
  const n = hull.length;
  for (let a = 0; a < n - 3; a += 1) for (let b = a + 1; b < n - 2; b += 1) for (let c = b + 1; c < n - 1; c += 1) {
    const base = Math.abs(cross(hull[a], hull[b], hull[c]));
    for (let d = c + 1; d < n; d += 1) {
      const s = base + Math.abs(cross(hull[a], hull[c], hull[d]));
      if (s > best) { best = s; out = [hull[a], hull[b], hull[c], hull[d]]; }
    }
  }
  return out;
}

/** Clockwise from the corner nearest the top left. */
function ordered(q: Point[]): Quad {
  const c = { x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 };
  const round = [...q].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  const first = round.reduce((at, p, i) => (p.x + p.y < round[at].x + round[at].y ? i : at), 0);
  return [0, 1, 2, 3].map((i) => round[(first + i) % 4]) as Quad;
}

const inside = (q: Quad, x: number, y: number) => q.every((p, i) => cross(p, q[(i + 1) % 4], { x, y }) >= 0);

type Line = { p: Point; d: Point };
const meet = (a: Line, b: Line): Point | null => {
  const k = a.d.x * b.d.y - a.d.y * b.d.x;
  if (Math.abs(k) < 1e-6) return null;
  const t = ((b.p.x - a.p.x) * b.d.y - (b.p.y - a.p.y) * b.d.x) / k;
  return { x: a.p.x + a.d.x * t, y: a.p.y + a.d.y * t };
};

/** The straight line through most of the points, ignoring the ones that stray. */
function fit(points: Point[]): Line | null {
  let pts = points;
  let line: Line | null = null;
  for (let round = 0; round < 3; round += 1) {
    if (pts.length < 6) return line;
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    let xx = 0; let xy = 0; let yy = 0;
    for (const p of pts) { xx += (p.x - mx) ** 2; xy += (p.x - mx) * (p.y - my); yy += (p.y - my) ** 2; }
    const a = Math.atan2(2 * xy, xx - yy) / 2;
    line = { p: { x: mx, y: my }, d: { x: Math.cos(a), y: Math.sin(a) } };
    const off = (p: Point) => Math.abs((p.x - mx) * line!.d.y - (p.y - my) * line!.d.x);
    const limit = Math.max(0.8, 2 * median(pts.map(off)));
    pts = pts.filter((p) => off(p) <= limit);
  }
  return line;
}

/**
 * Where the paper is, in the pixels of a small copy of the photo (about 480
 * across), or null when that is not clear.
 */
export function findPaper({ data, width: w, height: h }: Pixels): Quad | null {
  const long = Math.max(w, h);
  // the weakest of the three colours: high only for something light *and* colourless
  const pale = new Uint8Array(w * h);
  for (let i = 0; i < pale.length; i += 1) pale[i] = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  // writing is thin, so growing the light parts and shrinking them again wipes it out
  const r = Math.max(2, Math.round(long / 80));
  const clean = spread(spread(pale, w, h, r, Math.max), w, h, r, Math.min);
  const level = splitLevel(clean);

  const colour = (x: number, y: number) => {
    const out = [0, 0, 0]; let n = 0;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const px = Math.round(x) + dx; const py = Math.round(y) + dy;
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const i = (py * w + px) * 4;
      out[0] += data[i]; out[1] += data[i + 1]; out[2] += data[i + 2]; n += 1;
    }
    return n ? out.map((v) => v / n) : null;
  };
  /** how different the picture is on the two sides of an edge; `n` points inward */
  const step = (p: Point, n: Point, reach: number) => {
    const a = colour(p.x + n.x * reach, p.y + n.y * reach);
    const b = colour(p.x - n.x * reach, p.y - n.y * reach);
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
  };
  const reach = Math.max(2.5, long / 140);
  const nearEdge = (p: Point, q: Point) => {
    const m = long * 0.015;
    return (p.x < m && q.x < m) || (p.y < m && q.y < m)
      || (p.x > w - 1 - m && q.x > w - 1 - m) || (p.y > h - 1 - m && q.y > h - 1 - m);
  };

  /** how clearly the picture changes across a whole side, corner `a` to corner `b` */
  const contrast = (a: Point, b: Point) => {
    const len = dist(a, b) || 1;
    const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
    const seen: number[] = [];
    for (let s = 1; s < 30; s += 1) seen.push(step({ x: a.x + ((b.x - a.x) * s) / 30, y: a.y + ((b.y - a.y) * s) / 30 }, n, reach));
    return median(seen);
  };

  const attempt = (at: number): Quad | null => {
    const patch = biggestPatch(clean, w, h, at);
    if (patch.size < w * h * 0.12) return null;
    const four = largestFour(hullOf(patch.has, w, h));
    if (!four) return null;
    let q = ordered(four);

    // four straight sides, or it is not a page
    let within = 0; let filled = 0;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      if (!inside(q, x, y)) continue;
      within += 1;
      if (patch.has(y * w + x)) filled += 1;
    }
    if (!within || filled / within < 0.8 || filled / patch.size < 0.97) return null;

    // settle each side on the actual edge
    const sides = q.map((p, i): Line => {
      const n2 = q[(i + 1) % 4];
      const len = dist(p, n2) || 1;
      const d = { x: (n2.x - p.x) / len, y: (n2.y - p.y) / len };
      if (nearEdge(p, n2)) return { p, d };
      const n = { x: -d.y, y: d.x };
      const found: Point[] = [];
      for (let s = 0; s < 48; s += 1) {
        const t = len * (0.06 + (0.88 * s) / 47);
        let best = 14; let where: Point | null = null;
        for (let o = -long * 0.02; o <= long * 0.02; o += 0.5) {
          const c = { x: p.x + d.x * t + n.x * o, y: p.y + d.y * t + n.y * o };
          const v = step(c, n, 1.5);
          if (v > best) { best = v; where = c; }
        }
        if (where) found.push(where);
      }
      return (found.length >= 20 && fit(found)) || { p, d };
    });
    const corners = [0, 1, 2, 3].map((i) => meet(sides[(i + 3) % 4], sides[i]));
    if (corners.every((c, i): c is Point => c !== null && dist(c, q[i]) < long * 0.06)) q = corners as Quad;

    /*
     * A clinic's letterhead is often a band of solid colour, which the light
     * patch stops at. The paper's two other sides carry on past it, so while
     * they do, so does the page.
     */
    for (let i = 0; i < 4; i += 1) {
      const a = q[i]; const b = q[(i + 1) % 4]; const c = q[(i + 2) % 4]; const d = q[(i + 3) % 4];
      if (nearEdge(a, b)) continue;
      const along = { x: (b.x - a.x) / (dist(a, b) || 1), y: (b.y - a.y) / (dist(a, b) || 1) };
      const back = { x: -along.x, y: -along.y };
      let far = 0; let missed = 0;
      const firsts: (number[] | null)[] = [null, null];
      // the same change of colour as where the band began: a pattern on a tablecloth keeps flipping
      const holds = (p: Point, n: Point, side: number) => {
        const u = colour(p.x + n.x * reach, p.y + n.y * reach);
        const v = colour(p.x - n.x * reach, p.y - n.y * reach);
        if (!u || !v) return false;
        const now = u.map((x, k) => x - v[k]);
        const size = Math.hypot(...now);
        if (size < 26) return false;
        const first = (firsts[side] ??= now);
        return now.reduce((s, x, k) => s + x * first[k], 0) / (size * Math.hypot(...first)) > 0.8;
      };
      for (let t = 0.01; t <= 0.4 && missed < 2; t += 0.01) {
        const l = { x: a.x + (a.x - d.x) * t, y: a.y + (a.y - d.y) * t };
        const m = { x: b.x + (b.x - c.x) * t, y: b.y + (b.y - c.y) * t };
        if ([l, m].some((p) => p.x < 0 || p.y < 0 || p.x > w - 1 || p.y > h - 1)) break;
        const both = [holds(l, along, 0), holds(m, back, 1)].every(Boolean);
        if (both) { far = t; missed = 0; } else missed += 1;
      }
      if (far > 0.035) {
        const l = { x: a.x + (a.x - d.x) * far, y: a.y + (a.y - d.y) * far };
        const m = { x: b.x + (b.x - c.x) * far, y: b.y + (b.y - c.y) * far };
        // it has to end in an edge of its own; the grain of a wooden table does not
        if (nearEdge(l, m) || contrast(l, m) >= 24) { q[i] = l; q[(i + 1) % 4] = m; }
      }
    }

    // the shape of a page seen at an angle
    for (let i = 0; i < 4; i += 1) {
      const p = q[i]; const a = q[(i + 3) % 4]; const b = q[(i + 1) % 4];
      const cos = ((a.x - p.x) * (b.x - p.x) + (a.y - p.y) * (b.y - p.y)) / ((dist(a, p) * dist(b, p)) || 1);
      if (Math.abs(cos) > 0.5) return null;
    }
    const [t, ri, bo, le] = [dist(q[0], q[1]), dist(q[1], q[2]), dist(q[2], q[3]), dist(q[3], q[0])];
    if (Math.min(t, bo) / Math.max(t, bo) < 0.55 || Math.min(ri, le) / Math.max(ri, le) < 0.55) return null;

    const share = area(q) / (w * h);
    if (share < 0.18 || share > 0.97) return null;

    // and something else around it, on every side that is not the frame's own
    let edges = 0;
    for (let i = 0; i < 4; i += 1) {
      const a = q[i]; const b = q[(i + 1) % 4];
      if (nearEdge(a, b)) continue;
      if (contrast(a, b) < 24) return null;
      edges += 1;
    }
    return edges >= 2 ? q : null;
  };

  for (const shift of [0, 18, -18, 36]) {
    const q = attempt(level + shift);
    if (q) return q.map((p) => ({ x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) })) as Quad;
  }
  return null;
}

/** The page inside `quad`, squared up, at most `max` pixels on its long side. */
export function flatten(src: Pixels, quad: Quad, max: number): Pixels {
  // a hair inside the edges found, so no sliver of the table is left along them
  const mid = { x: quad.reduce((s, p) => s + p.x, 0) / 4, y: quad.reduce((s, p) => s + p.y, 0) / 4 };
  const [a, b, c, d] = quad.map((p) => ({ x: p.x + (mid.x - p.x) * 0.01, y: p.y + (mid.y - p.y) * 0.01 }));
  const wide = Math.max(dist(a, b), dist(d, c));
  const tall = Math.max(dist(b, c), dist(a, d));
  const k = Math.min(1, max / Math.max(wide, tall));
  const width = Math.max(1, Math.round(wide * k));
  const height = Math.max(1, Math.round(tall * k));

  // unit square -> quad (Heckbert)
  const dx1 = b.x - c.x; const dx2 = d.x - c.x; const sx = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y; const dy2 = d.y - c.y; const sy = a.y - b.y + c.y - d.y;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den;
  const hh = (dx1 * sy - sx * dy1) / den;
  const m = [b.x - a.x + g * b.x, d.x - a.x + hh * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + hh * d.y, a.y];

  const out = new Uint8ClampedArray(width * height * 4);
  const from = src.data; const w = src.width;
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const z = g * u + hh * v + 1;
      const px = Math.min(w - 1.001, Math.max(0, (m[0] * u + m[1] * v + m[2]) / z - 0.5));
      const py = Math.min(src.height - 1.001, Math.max(0, (m[3] * u + m[4] * v + m[5]) / z - 0.5));
      const x0 = px | 0; const y0 = py | 0; const fx = px - x0; const fy = py - y0;
      const i = (y0 * w + x0) * 4; const o = (y * width + x) * 4;
      for (let ch = 0; ch < 3; ch += 1) {
        out[o + ch] = (from[i + ch] * (1 - fx) + from[i + 4 + ch] * fx) * (1 - fy)
          + (from[i + w * 4 + ch] * (1 - fx) + from[i + w * 4 + 4 + ch] * fx) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, width, height };
}
