/**
 * Bangla for a finished plan (vaccines, exercise).
 *
 * The rules write English, and the English plan is what the clinician, the
 * tests and the AI layer read. Her screen gets a copy with the words changed
 * here, sentence by sentence, so no rule has to know about language.
 *
 * A table is keyed by the English sentence. `{0}`, `{1}` stand for what the
 * rule put into it. A text made of several sentences is matched one after the
 * other. What has no translation comes back in English rather than half done;
 * db/test-plan-bangla.js fails when a sentence has none.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL = new RegExp(`^(\\d{1,2}) (${MONTHS.join('|')})[a-z]* (\\d{4})$`);
const MONTH = new RegExp(`^(${MONTHS.join('|')})[a-z]* (\\d{4})$`);
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A date the rule had already written out. */
function day(text) {
  const full = text.match(FULL);
  if (full) {
    return new Date(Number(full[3]), MONTHS.indexOf(full[2]), Number(full[1]))
      .toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const month = text.match(MONTH);
  if (!month) return null;
  return new Date(Number(month[2]), MONTHS.indexOf(month[1]), 1).toLocaleDateString('bn-BD', { month: 'long', year: 'numeric' });
}

function speaker(table) {
  const patterns = Object.keys(table)
    .map((key) => {
      const order = [];
      const body = key.split(/(\{\d+\})/).map((part) => {
        const hole = part.match(/^\{(\d+)\}$/);
        if (!hole) return literal(part);
        order.push(Number(hole[1]));
        return '(.+?)';
      }).join('');
      return { bn: table[key], order, whole: new RegExp(`^${body}$`, 's'), start: new RegExp(`^${body}\\s+(\\S.*)$`, 's'), size: key.replace(/\{\d+\}/g, '').length };
    })
    // the most particular first, so "{0} is due now" never swallows a longer sentence
    .sort((a, b) => b.size - a.size);

  const fill = (p, m) => p.bn.replace(/\{(\d+)\}/g, (_, i) => {
    const value = m[p.order.indexOf(Number(i)) + 1];
    return tell(value) ?? value;
  });

  /** The Bangla, or null when some part of it is not in the table. */
  function tell(text) {
    if (Object.hasOwn(table, text)) return table[text];
    const date = day(text);
    if (date) return date;
    for (const p of patterns) {
      const m = text.match(p.whole);
      // a hole that took in a full stop has eaten the sentence after it
      if (m && !m.slice(1).some((v) => /[a-z)\d][.?!] \S/i.test(v) && tell(v) === null)) return fill(p, m);
    }
    for (const p of patterns) {
      const m = text.match(p.start);
      if (!m || m.slice(1, -1).some((v) => /[a-z)\d][.?!] \S/i.test(v))) continue;
      const rest = tell(m.at(-1));
      if (rest !== null) return `${fill(p, m)} ${rest}`;
    }
    return null;
  }
  return (text) => (text ? tell(String(text)) ?? text : text);
}

module.exports = { speaker };
