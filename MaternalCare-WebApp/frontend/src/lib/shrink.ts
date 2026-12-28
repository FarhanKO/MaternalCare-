/**
 * How far one picture can be compressed before its writing starts to suffer.
 *
 * One fixed quality is wrong for most pictures: high enough for a grainy photo
 * of small print, it wastes half the file on a clean page. So a few pieces of
 * the picture are tried at several qualities and measured against the
 * original (SSIM, on brightness), and the lowest quality that still keeps the
 * writing is used for the whole of it. Pieces, because trying the whole
 * picture would take a phone seconds.
 */

/** JPEG works in blocks of 16; pieces cut on that grid lose exactly what the whole would. */
const PIECE = 96;
const ACROSS = 6;
const DOWN = 5;
const WINDOW = 8;

/** The qualities tried, least first. Below these, JPEG shifts the colour of the paper. */
const QUALITIES = [0.5, 0.55, 0.62, 0.7, 0.78];
const FINEST = 0.86;
/** How alike the worst tenth of the writing must stay. 1 is the same picture. */
const KEEP = 0.92;

type Pixels = Uint8ClampedArray;
const light = (p: Pixels, i: number) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];

function spread(p: Pixels, width: number, x0: number, y0: number, size: number, step = 1) {
  let sum = 0; let squares = 0; let n = 0;
  for (let y = y0; y < y0 + size; y += step) {
    for (let x = x0; x < x0 + size; x += step) {
      const v = light(p, (y * width + x) * 4);
      sum += v; squares += v * v; n += 1;
    }
  }
  return squares / n - (sum / n) ** 2;
}

/** SSIM of the window at x, y in two pictures of one size. */
function alike(a: Pixels, b: Pixels, width: number, x0: number, y0: number) {
  let sa = 0; let sb = 0; let saa = 0; let sbb = 0; let sab = 0;
  for (let y = y0; y < y0 + WINDOW; y += 1) {
    for (let x = x0; x < x0 + WINDOW; x += 1) {
      const i = (y * width + x) * 4;
      const va = light(a, i); const vb = light(b, i);
      sa += va; sb += vb; saa += va * va; sbb += vb * vb; sab += va * vb;
    }
  }
  const n = WINDOW * WINDOW;
  const ma = sa / n; const mb = sb / n;
  const c1 = 6.5025; const c2 = 58.5225;
  return ((2 * ma * mb + c1) * (2 * (sab / n - ma * mb) + c2))
    / ((ma * ma + mb * mb + c1) * (saa / n - ma * ma + sbb / n - mb * mb + c2));
}

const at = (sorted: number[], share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

/** Pieces from the faintest writing to the boldest, side by side on one small canvas. */
function sample(canvas: HTMLCanvasElement) {
  const columns = Math.floor(canvas.width / PIECE);
  const rows = Math.floor(canvas.height / PIECE);
  const from = canvas.getContext('2d', { willReadFrequently: true });
  if (!from || columns * rows < ACROSS * DOWN) return null;
  const { data } = from.getImageData(0, 0, columns * PIECE, rows * PIECE);
  const pieces: { x: number; y: number; detail: number }[] = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      pieces.push({ x: x * PIECE, y: y * PIECE, detail: spread(data, columns * PIECE, x * PIECE, y * PIECE, PIECE, 3) });
    }
  }
  pieces.sort((a, b) => a.detail - b.detail);
  // the plainest quarter is empty paper
  const written = pieces.slice(Math.floor(pieces.length / 4));
  const small = document.createElement('canvas');
  small.width = ACROSS * PIECE; small.height = DOWN * PIECE;
  const to = small.getContext('2d', { willReadFrequently: true });
  if (!to) return null;
  for (let i = 0; i < ACROSS * DOWN; i += 1) {
    const p = written[Math.floor((i * (written.length - 1)) / (ACROSS * DOWN - 1))];
    to.drawImage(canvas, p.x, p.y, PIECE, PIECE, (i % ACROSS) * PIECE, Math.floor(i / ACROSS) * PIECE, PIECE, PIECE);
  }
  return { small, ctx: to };
}

/** The lowest quality that keeps what is written in the picture. */
export async function leanQuality(canvas: HTMLCanvasElement): Promise<number> {
  const taken = sample(canvas);
  if (!taken) return 0.8;
  const { small, ctx } = taken;
  const { width, height } = small;
  const before = ctx.getImageData(0, 0, width, height).data;

  const windows: { x: number; y: number; detail: number }[] = [];
  for (let y = 0; y < height; y += WINDOW) {
    for (let x = 0; x < width; x += WINDOW) windows.push({ x, y, detail: spread(before, width, x, y, WINDOW) });
  }
  // what empty paper varies by is the camera's grain, which may go
  const grain = at(windows.map((w) => w.detail).sort((a, b) => a - b), 0.2);
  const written = windows.filter((w) => w.detail > grain * 4 + 12);
  const judged = written.length > 40 ? written : windows;

  for (const quality of QUALITIES) {
    const image = new Image();
    image.src = small.toDataURL('image/jpeg', quality);
    await image.decode();
    ctx.drawImage(image, 0, 0);
    const after = ctx.getImageData(0, 0, width, height).data;
    const scores = judged.map((w) => alike(before, after, width, w.x, w.y)).sort((a, b) => a - b);
    const worst = at(scores, 0.1);
    if (worst >= KEEP) return quality;
  }
  return FINEST;
}
