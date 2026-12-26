/**
 * Opens an iPhone's HEIC photo in browsers that cannot. The decoder is large
 * and slow, so it is a worker of its own that only such a photo ever loads.
 */
import load from 'libheif-js/libheif/libheif.js';

const libheif = load();

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ArrayBuffer>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

scope.onmessage = (e) => {
  try {
    const [image] = new libheif.HeifDecoder().decode(new Uint8Array(e.data));
    if (!image) throw new Error('No picture in that file');
    const width = image.get_width();
    const height = image.get_height();
    image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (shown) => {
      if (!shown) scope.postMessage({ error: 'That photo is damaged' });
      else scope.postMessage({ data: shown.data, width, height }, [shown.data.buffer]);
    });
  } catch (err) {
    scope.postMessage({ error: err instanceof Error ? err.message : 'That photo could not be opened' });
  }
};
