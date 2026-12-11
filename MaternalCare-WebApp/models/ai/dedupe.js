/**
 * Same suggestion, said twice? — the check used when AI items are merged
 * with the rules' items.
 *
 * MedGemma is told what the rules already said and asked not to repeat it,
 * but a model rephrases rather than copies: "Hydration on track" comes back
 * as "Keep your fluids up". So the comparison is on content words, not text:
 *
 *   * the titles share most of their words, or
 *   * title and detail together overlap by at least DETAIL_OVERLAP
 *     (Jaccard over content words, after a crude stem)
 *
 * Deterministic on purpose — the same two items always give the same answer,
 * so the tests can pin it down. Bangla words are kept as words; the stem
 * only touches English endings.
 */
const DETAIL_OVERLAP = 0.4;
const TITLE_OVERLAP = 0.67;

const STOP = new Set(`the and for you your yours with this that these those are was were has have had
not but can will may might should could would its it's from into onto about over under than then
when what which who how why all any each more most much many very just also only even still now
today day days week weeks some such our their there here they them she her his him per one two
get got make keep take use being been does did done out off too`.split(/\s+/));

const stem = (w) => w.replace(/(ings|ing|ies|ied|ed|es|s)$/u, (m) => (m === 'ies' || m === 'ied' ? 'y' : ''));

function words(text) {
  return new Set(String(text || '').toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w))
    .map(stem));
}

function overlap(a, b) {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared;
}

/** True when `a` and `b` give the same advice in different words. */
function isDuplicate(a, b) {
  const ta = words(a.title);
  const tb = words(b.title);
  if (ta.size && tb.size) {
    const shared = overlap(ta, tb);
    if (shared >= Math.min(2, Math.min(ta.size, tb.size))
        && shared / Math.min(ta.size, tb.size) >= TITLE_OVERLAP) return true;
  }
  const wa = words(`${a.title} ${a.detail}`);
  const wb = words(`${b.title} ${b.detail}`);
  if (!wa.size || !wb.size) return false;
  const shared = overlap(wa, wb);
  return shared / (wa.size + wb.size - shared) >= DETAIL_OVERLAP;
}

module.exports = { isDuplicate, _words: words };
