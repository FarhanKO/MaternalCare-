/**
 * What must never leave the server, and the check that it does not.
 *
 *   identityOf(userId)   who she is, in the words that would give her away
 *   scrub(text, who)     free text with those words taken out
 *   leaks(value, who)    what is still in there; claudeClient refuses to send
 *                        anything for which this is not empty
 *
 * The files sent to the AI are built from fixed fields, so `leaks` should
 * never find anything. It is there for the day somebody adds a field.
 */
const db = require('../../config/db');

const EMAIL = /[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}/gi;
const LINK = /\b(?:https?:\/\/|www\.)\S+/gi;
/** Phone and ID numbers, in either set of digits. "120 80 110 70" is four readings, not a phone. */
const LONG_NUMBER = /(?:\+|(?<![0-9\u09E6-\u09EF.])(?:0|\u09E6|880|\u09EE\u09EE\u09E6))(?:[\s().-]?[0-9\u09E6-\u09EF]){8,}|[0-9\u09E6-\u09EF]{8,}/g;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Runs `fn` on the text between dates: 2026-12-27 looks like a phone number and is not one. */
const keepDates = (t, fn) => t.split(/(\b\d{4}-\d{2}-\d{2}\b)/).map((p) => (ISO_DATE.test(p) ? p : fn(p))).join('');

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The word, and the word with an ending: Zara's, Zarar, Zarake, আয়েশার, আয়েশাকে. */
const wordRe = (w) => new RegExp(`(?<![\\p{L}\\p{M}])${escape(w)}(?:['’]s|e?r|ke|ra|র|ের|এর|কে|রা|দের|ও|ই)?(?![\\p{L}\\p{M}])`, 'giu');
/** What people write in a name field that names nobody. */
const NOBODY = /^(mst|mrs|miss|begum|khatun|akter|the|and|baby|babu|bebi|sona|child|son|daughter|girl|boy|mother|mom|unknown|none|not|named|yet|বাবু|বেবি|সোনা|শিশু|ছেলে|মেয়ে|বাচ্চা)$/iu;

/** "Mst. Ayesha Rahman" → the full name and each part long enough to mean her. */
function nameParts(names) {
  const out = new Set();
  for (const raw of names) {
    const name = String(raw || '').normalize('NFC').replace(/\s+/g, ' ').trim();
    if (name.length < 2) continue;
    if (!NOBODY.test(name)) out.add(name);
    for (const p of name.split(/[\s.,()-]+/)) if (p.length >= 3 && !NOBODY.test(p)) out.add(p);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/** `births` are kept apart: a child born last week has a birth date that is also a day in the log. */
const asIdentity = ({ names = [], exact = [], births = [] } = {}) => ({
  names: nameParts(names),
  exact: exact.map((x) => String(x || '').trim()).filter((x) => x.length >= 6),
  births: births.filter(Boolean).map((x) => String(x).slice(0, 10)),
});

/** `also` are other people in the same text, such as her doctor on a call. */
async function identityOf(userId, also = []) {
  const [user, children, contacts] = await Promise.all([
    db.one('SELECT name, email, phone, dob FROM users WHERE id = $1', [userId]),
    db.sql('SELECT name, dob FROM children WHERE user_id = $1', [userId]),
    db.sql('SELECT name, phone FROM emergency_contacts WHERE user_id = $1', [userId]),
  ]);
  return asIdentity({
    names: [...also, user?.name, ...children.map((c) => c.name), ...contacts.map((c) => c.name)],
    exact: [user?.email, user?.phone, ...contacts.map((c) => c.phone)],
    births: [user?.dob, ...children.map((c) => c.dob)],
  });
}

function scrub(text, who) {
  let t = String(text || '').normalize('NFC');
  for (const x of [...who.exact, ...who.births]) t = t.split(x).join('[removed]');
  t = keepDates(t.replace(EMAIL, '[removed]').replace(LINK, '[removed]'), (rest) => rest.replace(LONG_NUMBER, '[removed]'));
  for (const n of who.names) t = t.replace(wordRe(n), '[name]');
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Every string in `value` that carries something about who she is.
 * `known` are the app's own words ("Happy" is a mood before it is a name).
 */
function leaks(value, who, known = new Set()) {
  const found = [];
  const look = (s, at) => {
    if (known.has(s) || ISO_DATE.test(s)) return;
    if (scrub(s, who) !== s.normalize('NFC').replace(/\s+/g, ' ').trim()) found.push(at);
  };
  const walk = (v, at) => {
    if (typeof v === 'string') look(v, at);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k);
  };
  walk(value, '');
  return found;
}

module.exports = { identityOf, asIdentity, scrub, leaks };
