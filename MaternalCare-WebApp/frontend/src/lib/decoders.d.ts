declare module 'libheif-js/libheif/libheif.js' {
  interface Shown { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    display(into: Shown, done: (shown: Shown | null) => void): void;
  }
  const load: () => { HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[] } };
  export default load;
}

declare module 'utif' {
  interface Page { width: number; height: number }
  const UTIF: {
    decode(bytes: ArrayBuffer): Page[];
    decodeImage(bytes: ArrayBuffer, page: Page): void;
    toRGBA8(page: Page): Uint8Array;
  };
  export default UTIF;
}
