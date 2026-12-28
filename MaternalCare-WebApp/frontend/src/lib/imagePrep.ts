/**
 * Every picture the app uploads passes through here first.
 *
 * Whatever format it arrives in, it leaves as a JPEG small enough to open
 * quickly on a phone connection and large enough to read a prescription from.
 * JPEG rather than WebP because the health report embeds these files in a PDF,
 * and a PDF can hold a JPEG. Encoding it again also drops what a camera writes
 * into a photo, the place it was taken included.
 *
 * With `crop`, a photo of a page is cut to the page and squared up when its
 * edges are clear (see paper.ts); the whole photo is kept beside it so the
 * person uploading can choose.
 */
import { findPaper, flatten } from './paper';
import { leanQuality } from './shrink';

export class ImageError extends Error {}

export interface ReadyImage { dataUrl: string; size: number; width: number; height: number }
export interface PreparedImage extends ReadyImage {
  /** the same photo uncropped; null when it was not cropped */
  whole: ReadyImage | null;
}

/** For a file input: every picture, including the kinds some systems do not call one. */
export const IMAGE_ACCEPT = 'image/*,.heic,.heif,.tif,.tiff';
/** What a camera or scanner can reasonably produce. */
export const MAX_ORIGINAL_BYTES = 40 * 1024 * 1024;

type Source = { image: CanvasImageSource; width: number; height: number; release: () => void };

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new ImageError('This browser could not open that picture');
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
};

const fromPixels = (data: Uint8ClampedArray<ArrayBuffer>, width: number, height: number): Source => {
  const { canvas, ctx } = canvasOf(width, height);
  ctx.putImageData(new ImageData(data, width, height), 0, 0);
  return { image: canvas, width, height, release: () => { canvas.width = 1; canvas.height = 1; } };
};

function heic(bytes: ArrayBuffer): Promise<Source> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module' });
    const finish = (then: () => void) => { worker.terminate(); then(); };
    worker.onmessage = (e: MessageEvent<{ error?: string; data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }>) => finish(() => (
      e.data.error ? reject(new ImageError(e.data.error)) : resolve(fromPixels(e.data.data, e.data.width, e.data.height))
    ));
    worker.onerror = () => finish(() => reject(new ImageError('That photo could not be opened')));
    worker.postMessage(bytes, [bytes]);
  });
}

async function tiff(bytes: ArrayBuffer): Promise<Source> {
  const { default: UTIF } = await import('utif');
  const [page] = UTIF.decode(bytes);
  if (!page) throw new ImageError('No picture in that file');
  UTIF.decodeImage(bytes, page);
  return fromPixels(new Uint8ClampedArray(UTIF.toRGBA8(page)), page.width, page.height);
}

/** Through an <img>, for what createImageBitmap refuses (SVG). */
async function viaTag(file: Blob): Promise<Source> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return {
      image, width: image.naturalWidth || 1600, height: image.naturalHeight || 1600, release: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function open(file: Blob): Promise<Source> {
  // the browser's own decoders first: fastest, and they turn a sideways photo upright
  try {
    const image = await createImageBitmap(file);
    return { image, width: image.width, height: image.height, release: () => image.close() };
  } catch { /* not a format it knows */ }
  try { return await viaTag(file); } catch { /* nor this way */ }

  const bytes = await file.arrayBuffer();
  const start = new TextDecoder('latin1').decode(bytes.slice(0, 32));
  try {
    if (start.slice(4, 8) === 'ftyp' && /hei[cxms]|hev[cxms]|mif1|msf1/.test(start)) return await heic(bytes);
    if (start.startsWith('II*\0') || start.startsWith('MM\0*')) return await tiff(bytes);
  } catch { /* said below */ }
  throw new ImageError('That file could not be opened as a picture. Try a photo or a PDF.');
}

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new ImageError('That picture could not be read'));
  reader.readAsDataURL(blob);
});

/**
 * As the smallest JPEG that keeps what is written on it (see shrink.ts), and at
 * most about `target` bytes, giving up fineness before size.
 * toDataURL, not toBlob: Chrome leaves a toBlob until the page is idle, which
 * on a page with anything moving on it was two to three seconds.
 */
async function encode(from: HTMLCanvasElement, target: number): Promise<ReadyImage> {
  const lean = await leanQuality(from);
  const qualities = lean > 0.55 ? [lean, 0.5] : [lean];
  let canvas = from;
  for (let round = 0; ; round += 1) {
    for (const quality of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const size = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
      if (size < 100) throw new ImageError('This browser could not prepare that picture');
      if (size <= target || (round === 3 && quality === qualities[qualities.length - 1])) {
        return { dataUrl, size, width: canvas.width, height: canvas.height };
      }
    }
    const smaller = canvasOf(canvas.width * 0.85, canvas.height * 0.85);
    smaller.ctx.drawImage(canvas, 0, 0, smaller.canvas.width, smaller.canvas.height);
    canvas = smaller.canvas;
  }
}

interface Options {
  /** cut a photo of a page to the page */
  crop?: boolean;
  /** longest side, in pixels */
  max?: number;
  /** about how large the result may be, in bytes */
  target?: number;
}

export async function prepareImage(
  file: Blob, { crop = false, max = 1600, target = 450 * 1024 }: Options = {},
): Promise<PreparedImage> {
  if (file.size > MAX_ORIGINAL_BYTES) throw new ImageError('That picture is over 40 MB. Choose a smaller one.');
  const source = await open(file);
  try {
    const { width: w, height: h } = source;
    const draw = (scale: number) => {
      const made = canvasOf(w * scale, h * scale);
      // a see-through picture gets paper behind it, not black
      made.ctx.fillStyle = '#fff';
      made.ctx.fillRect(0, 0, made.canvas.width, made.canvas.height);
      made.ctx.drawImage(source.image, 0, 0, made.canvas.width, made.canvas.height);
      return made;
    };
    const long = Math.max(w, h);
    const whole = await encode(draw(Math.min(1, max / long)).canvas, target);
    if (!crop) return { ...whole, whole: null };

    const small = draw(Math.min(1, 480 / long));
    const page = findPaper(small.ctx.getImageData(0, 0, small.canvas.width, small.canvas.height));
    if (!page) return { ...whole, whole: null };

    // from a copy big enough that the page itself comes out at full size
    const size = Math.max(...page.map((p, i) => Math.hypot(p.x - page[(i + 1) % 4].x, p.y - page[(i + 1) % 4].y)));
    const share = size / Math.max(small.canvas.width, small.canvas.height);
    const big = draw(Math.min(1, (max * 1.2) / (long * share), 4000 / long));
    const k = big.canvas.width / small.canvas.width;
    const ky = big.canvas.height / small.canvas.height;
    const flat = flatten(
      big.ctx.getImageData(0, 0, big.canvas.width, big.canvas.height),
      page.map((p) => ({ x: p.x * k, y: p.y * ky })) as typeof page, max,
    );
    const out = canvasOf(flat.width, flat.height);
    out.ctx.putImageData(new ImageData(flat.data as Uint8ClampedArray<ArrayBuffer>, flat.width, flat.height), 0, 0);
    return { ...await encode(out.canvas, target), whole };
  } finally {
    source.release();
  }
}

/* ----------------------------------------------------- papers she files */

export interface ReadyFile {
  dataUrl: string;
  size: number;
  /** the name to file it under: its own, with the ending it now has */
  name: string;
  isImage: boolean;
  whole: ReadyImage | null;
}

const MAX_PDF_BYTES = 5 * 1024 * 1024;

/** A prescription, report or card: a PDF with its scans made smaller, anything else as a clean picture of the page. */
export async function prepareDocument(file: File, { crop = true } = {}): Promise<ReadyFile> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > MAX_ORIGINAL_BYTES) throw new ImageError('That PDF is over 40 MB. Choose a smaller one, or photograph the page.');
    const { shrinkPdf } = await import('./pdfShrink');
    const pdf = new Blob([await shrinkPdf(new Uint8Array(await file.arrayBuffer()))], { type: 'application/pdf' });
    if (pdf.size > MAX_PDF_BYTES) throw new ImageError('That PDF is too large, even made smaller. Choose one under 5 MB, or photograph the page.');
    return { dataUrl: await asDataUrl(pdf), size: pdf.size, name: file.name, isImage: false, whole: null };
  }
  // enough detail for handwriting and small print
  const image = await prepareImage(file, { crop, max: 2000, target: 600 * 1024 });
  return {
    dataUrl: image.dataUrl, size: image.size, whole: image.whole, isImage: true,
    name: `${file.name.replace(/\.[a-z0-9]{2,5}$/i, '') || 'photo'}.jpg`,
  };
}
