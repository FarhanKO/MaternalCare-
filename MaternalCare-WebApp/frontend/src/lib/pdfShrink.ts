/**
 * Makes a scanned PDF smaller on the device, before it is uploaded.
 *
 * A scan is a photo of each page inside a PDF wrapper, and the photos are
 * nearly all of its size. Those are made smaller the way our own pictures are
 * (see shrink.ts). Text, lines and everything else stay exactly as they are, so
 * a typed report is as sharp as before and can still be searched.
 *
 * The file comes back untouched when it is locked, signed (a change would break
 * the signature), not understood, or would not get clearly smaller.
 */
import { leanQuality } from './shrink';

/** Longest side of a page's picture: the same as for a photographed page. */
const MAX_SIDE = 2000;

export async function shrinkPdf(original: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (new TextDecoder('latin1').decode(original).includes('/ByteRange')) return original;
  try {
    const { PDFDocument, PDFName, PDFNumber, PDFArray, PDFRawStream } = await import('pdf-lib');
    // throws on a locked file, which then stays as it is
    const doc = await PDFDocument.load(original, { updateMetadata: false });
    const name = (s: string) => PDFName.of(s);

    for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream) || object.dict.lookup(name('Subtype')) !== name('Image')) continue;
      const { dict, contents } = object;
      let filter = dict.lookup(name('Filter'));
      if (filter instanceof PDFArray && filter.size() === 1) filter = filter.lookup(0);
      if (filter !== name('DCTDecode') || dict.has(name('Decode')) || dict.has(name('Mask'))) continue;
      // print colours (CMYK) and palettes do not survive a browser's JPEG
      const space = dict.lookup(name('ColorSpace'));
      const kind = space instanceof PDFArray ? space.lookup(0) : space;
      if (![name('DeviceRGB'), name('DeviceGray'), name('ICCBased'), name('CalRGB')].includes(kind as never)) continue;
      if (space instanceof PDFArray && kind === name('ICCBased')) {
        const profile = space.lookup(1);
        const n = profile instanceof PDFRawStream ? profile.dict.lookup(name('N')) : null;
        if (!(n instanceof PDFNumber) || n.asNumber() === 4) continue;
      }

      // a PDF shows the pixels as stored, whatever way up the photo says it is
      const image = await createImageBitmap(new Blob([new Uint8Array(contents)], { type: 'image/jpeg' }), { imageOrientation: 'none' }).catch(() => null);
      if (!image) continue;
      const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) { image.close(); return original; }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const jpeg = Uint8Array.from(atob(canvas.toDataURL('image/jpeg', await leanQuality(canvas)).split(',')[1]), (c) => c.charCodeAt(0));
      if (jpeg.length < 100 || jpeg.length > contents.length * 0.85) continue;

      const next = dict.clone(doc.context);
      next.set(name('Width'), PDFNumber.of(canvas.width));
      next.set(name('Height'), PDFNumber.of(canvas.height));
      next.set(name('ColorSpace'), name('DeviceRGB'));
      next.set(name('BitsPerComponent'), PDFNumber.of(8));
      next.set(name('Filter'), name('DCTDecode'));
      next.delete(name('DecodeParms'));
      next.set(name('Length'), PDFNumber.of(jpeg.length));
      doc.context.assign(ref, PDFRawStream.of(next, jpeg));
    }
    const out = new Uint8Array(await doc.save({ updateFieldAppearances: false }));
    return out.length < original.length * 0.9 ? out : original;
  } catch {
    return original;
  }
}
