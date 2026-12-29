/*
 * The main sentence of a pop-up is written like her name in the greeting: the
 * serif, in italics. Bangla has no italics, and a browser asked for one only
 * leans the letters over, so anything with Bangla in it keeps its own look.
 */
export const written = (text: string, italic: string, plain: string) => (/[\u0980-\u09FF]/.test(text)
  ? plain
  : `font-serif italic lining-nums tracking-normal ${italic}`);

/** When the last word of it has begun. */
export const wordsEnd = (text: string, from: number, gap: number) => from + (text.split(' ').length - 1) * gap;
