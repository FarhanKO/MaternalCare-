/**
 * Reads what someone says, or what their record holds, and answers one
 * question: how fast does this need a clinician?
 *
 * No model and no network. It runs the same on the server and in the browser,
 * so a symptom is checked even when the connection is not there.
 *
 * Three rules sit above all the others:
 *   1. Words it does not recognise are never answered with "look after it at
 *      home". They come back as `check`.
 *   2. Something missing is never read as something normal.
 *   3. When a detail that matters is unknown — the week, the child's age — the
 *      more urgent answer wins.
 */
import { MOTHER_SIGNS } from './signs.mother.mjs';
import { CHILD_SIGNS } from './signs.child.mjs';
import { MOTHER_TEXT, CHILD_TEXT } from './text.mjs';
import { RANK, worst, atLeast, urgency } from './actions.mjs';
import {
  LIMITS, FRESH, band, bpBand, CHILD_LIMITS,
} from './limits.mjs';
import { conditionsIn, rhNegative } from './conditions.mjs';
import { COMBOS } from './combos.mjs';
import { fill, words } from './words.mjs';
import { WORDS, NEAR } from './near.mjs';

/* ------------------------------------------------------------ text */

/** Spellings that mean the same word. Applied to phrases and to what is typed. */
const SAME = [
  [/\bcan ?not\b/g, 'cant'], [/\bis not\b/g, 'isnt'], [/\bare not\b/g, 'arent'],
  [/\b(does|do|did|has|have|had|was|will|would|could) not\b/g, (m, v) => ({ will: 'wont' }[v] || `${v}nt`)],
  [/\b(not able|unable) to\b/g, 'cant'],
  [/\b(batha|bytha|byatha|baytha|betha|bethaa)\b/g, 'betha'],
  [/\b(jhor|jwor|jor|joro)\b/g, 'jor'],
  [/\b(lagche|lagse|lagtese|lagteche|lagchhe)\b/g, 'lagche'],
  [/\b(hocche|hoche|hosse|hochche|hoitese|hoitase|hochhe)\b/g, 'hocche'],
  [/\b(jacche|jache|jasse|jachche|jaitese|jachhe)\b/g, 'jacche'],
  [/\b(korche|korse|kortese|kortase|korchhe)\b/g, 'korche'],
  [/\b(norche|norse|nortese|norchhe)\b/g, 'norche'],
  [/\b(porche|porse|portese|porchhe)\b/g, 'porche'],
  [/\b(khacche|khache|khasse|khachche|khaitese)\b/g, 'khacche'],
  [/\b(bacha|baccha|bacca|bachcha|bachha|babu)\b/g, 'baccha'],
  [/\b(?:bacca|bachcha|bachha|baccha|babu)(ke|r|der|ti)\b/g, 'baccha$1'], [/\bbachake\b/g, 'bacchake'],
  [/\b(ichchha|ichcha|ichchhe|ichche|icche|ichha|ichhe|issa|isse|icca|isscha|ichca)\b/g, 'iccha'],
  [/\b(shami|swami|sami|shwami|jamai|husbend|hasband|husban)\b/g, (w) => (w.startsWith('h') ? 'husband' : 'shami')],
  [/\b(marse|marche|marchhe|martese|martase|marlo|mareche|marese|maren|maray|mare)\b/g, 'mare'],
  [/\b(valo|bhalo|balo|vhalo|bhalow)\b/g, 'valo'], [/\b(haat|hat)\b/g, 'hat'],
  [/\b(onek|onk|onak)\b/g, 'onek'],
  [/\bdiarr?h?o?e?a\b|\bdiarr?[iy]a\b/g, 'diarrhoea'], [/\blabor/g, 'labour'], [/\b(fevar|feber|fiver|feaver|fevr|favor er)\b/g, 'fever'],
  [/\b(stomac|stomch|stomache)\b/g, 'stomach'], [/\b(blod|bloood)\b/g, 'blood'], [/\bconvul[ts]+ion(s?)\b/g, 'convulsion$1'], [/\b(caugh|cof|coff|cogh)(ing)?\b/g, 'cough$2'], [/\bashe?na\b/g, 'ashe na'], [/\bhoyna\b/g, 'hoy na'], [/\b(vomet|vomitt?)(?=ing|ed|s?\b)/g, 'vomit'], [/\b(hedache?|headach|headace|hadache|headake|hedake)\b/g, 'headache'],
  [/\b(breth|breathe?ing|brething)\b/g, (m) => (/ing$/.test(m) ? 'breathing' : 'breath')],
  [/\b(shas|shash|sash|shaash|nishash|nissash)\b/g, 'shash'], [/\b(kosto|koshto|kosht|kosht?o)\b/g, 'kosto'], [/\b(proshab|prosrab|prosab|poshab)\b/g, 'proshab'],
  [/\b(paykhana|paikhana|payekhana|paykana)\b/g, 'paykhana'], [/\b(geche|gese|gechhe|gase)\b/g, 'geche'], [/\b(ful[ae]|fulse|phula|phule)\b/g, 'fule'],
  [/\b(ghurche|ghurtese|ghurse|ghurchhe|ghure|ghuray)\b/g, 'ghurche'],
  [/ব্যাথা/g, 'ব্যথা'], [/বেথা/g, 'ব্যথা'], [/ণ/g, 'ন'], [/ভালো/g, 'ভাল'], [/মতো/g, 'মত'], [/কোনো/g, 'কোন'],
  [/হইতেছে|হইতাছে|হচ্ছেনা/g, (m) => (m === 'হচ্ছেনা' ? 'হচ্ছে না' : 'হচ্ছে')],
];

const BN_DIGIT = '০১২৩৪৫৬৭৮৯';

/** Lower case, one space, no apostrophes; `,` and `¦` kept as their own words. */
export function tidy(raw, { phrase = false } = {}) {
  let t = String(raw || '').normalize('NFC').toLowerCase()
    .replace(/[০-৯]/g, (d) => BN_DIGIT.indexOf(d))
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/ঁ/g, '')
    .replace(/[’‘`´']/g, '');
  if (!phrase) {
    t = t.replace(/(\d)[.,](\d)/g, '$1·$2')
      .replace(/\b(but|however|though|although|except|then|because)\b|কিন্তু|তবে|তারপর/g, ' ¦ ')
      .replace(/[.;:!?\n\r।]+/g, ' ¦ ')
      .replace(/,/g, ' , ')
      .replace(/·/g, '.')
      .replace(/[^a-z0-9./°,¦\u0980-\u09ff]+/g, ' ');
  } else {
    t = t.replace(/-/g, ' ');
  }
  t = t.replace(/\s+/g, ' ').trim();
  for (const [re, to] of SAME) t = t.replace(re, to);
  return t.replace(/\s+/g, ' ').trim();
}

/** Words that say nothing about which sign it is: "পেট খুব ব্যথা" is "পেট ব্যথা". */
const FILLER = new Set(('very really so quite too just my the a an is are was were has been being got gets getting be also still '
  + 'much some bit little lot always sometimes suddenly again today now since feel feels feeling i im ive like of '
  + 'খুব অনেক বেশি প্রচন্ড তীব্র ভীষন একটু সামান্য আমার আজ আজকে এখন হঠাত হঠাৎ আবার সবসময় শুধু অসহ্য আমি যেন ওর তার বাচ্চার মেয়ের ছেলের '
  + 'amar khub onek beshi ektu aj ekhon abar hotath shudhu ami or tar prochondo').split(' ').map((x) => x.normalize('NFC')));

/**
 * The same sentence without its fillers, and a map back to where each word
 * stood, so that denials and "how bad" are still read from the full sentence.
 */
function bare(text) {
  const kept = [];
  let at = 0;
  const all = text.split(' ').map((w) => { const t = { w, from: at, to: at + w.length }; at += w.length + 1; return t; });
  for (let i = 0; i < all.length; i += 1) {
    if (FILLER.has(all[i].w)) continue;
    // "দুই দিন ধরে", "for two days", "2 din dhore"
    if (/^(\d+|এক|দুই|তিন|চার|পাচ|সাত|one|two|three|four|five|ek|dui|tin)$/.test(all[i].w) && /^(days?|weeks?|hours?|দিন|সপ্তাহ|ঘন্টা|din|soptaho|ghonta)$/.test(all[i + 1]?.w || '')) {
      i += 1;
      if (/^(ধরে|dhore)$/.test(all[i + 1]?.w || '')) i += 1;
      continue;
    }
    kept.push(all[i]);
  }
  const marks = [];
  let s = '';
  for (const t of kept) { if (s) s += ' '; marks.push([s.length, t]); s += t.w; }
  return {
    text: s,
    back(a, b) {
      const inside = marks.filter(([i, t]) => i < b && i + t.w.length > a);
      return [inside[0][1].from, inside[inside.length - 1][1].to];
    },
  };
}

/** One phrase of the library, as a regular expression over tidied text. */
function phraseRe(phrase) {
  const body = tidy(phrase, { phrase: true })
    .replace(/\((?!\?)/g, '(?:')
    .replace(/ \* /g, '(?: [^\\s,¦]+){0,3} ')
    .replace(/ \*$/, '')
    .replace(/~/g, '[^\\s,¦]*');
  return `(?:${body})`;
}
const listRe = (...lists) => {
  const all = lists.filter(Boolean).flatMap((l) => l.split(';')).map((p) => p.trim()).filter(Boolean);
  return all.length ? new RegExp(`(?:^|\\s)(?:${all.map(phraseRe).join('|')})(?=\\s|$)`, 'g') : null;
};

/**
 * Where a phrase stands. The space in front of it is part of the match but not
 * of the phrase. A lookbehind would say this more simply, but iPhones before
 * iOS 16.4 refuse to load any file that contains one.
 */
const spansOf = (re, text) => [...text.matchAll(re)].map((m) => [m.index + (/^\s/.test(m[0]) ? 1 : 0), m.index + m[0].length]);

/** "belly+pain": both words within four of each other, whichever comes first. */
const GAP = '(?: [^\\s,¦]+){0,4} ';
function orders(list) {
  if (list.length < 2) return [list];
  return list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest]));
}
const wordRe = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, phraseRe(v)]));
function nearRe(spec) {
  if (!spec) return null;
  const all = spec.split(';').map((x) => x.trim().split('+')).flatMap(orders).map((ks) => ks.map((k) => {
    if (!wordRe[k]) throw new Error(`near.mjs has no word list called ${k}`);
    return wordRe[k];
  }).join(GAP));
  return new RegExp(`(?:^|\\s)(?:${all.join('|')})(?=\\s|$)`, 'g');
}

/* ------------------------------------------------------ the library */

const split = (s) => (Array.isArray(s) ? s : String(s || '').split('|').map((x) => x.trim()).filter(Boolean));

function prepare(signs, text, near) {
  const list = signs.map((s) => {
    const t = s.text ? text[s.label] : s;
    return {
      ...s,
      effect: t.effect,
      causes: split(t.causes),
      causesByStage: t.byStage,
      relief: split(t.relief),
      young: t.young ?? s.young,
      find: listRe(s.say, s.sayBn),
      not: listRe(s.unless),
      harder: listRe(s.severePhrases),
      near: nearRe(near[s.id]?.any),
      nearNot: nearRe(near[s.id]?.not),
    };
  });
  return {
    list,
    byId: new Map(list.map((s) => [s.id, s])),
    byLabel: new Map(list.map((s) => [s.label.toLowerCase(), s])),
  };
}

const LIB = { mother: prepare(MOTHER_SIGNS, MOTHER_TEXT, NEAR.mother), child: prepare(CHILD_SIGNS, CHILD_TEXT, NEAR.child) };
const lib = (who) => LIB[who === 'child' ? 'child' : 'mother'];

export const allSigns = (who) => lib(who).list;
export const signById = (id, who) => lib(who).byId.get(id) || null;
export const signByLabel = (label, who) => lib(who).byLabel.get(String(label || '').trim().toLowerCase()) || null;

/* ---------------------------------------------------------- typing */

/** Every English word the library knows, for putting typing mistakes right. */
const VOCAB = new Set([...MOTHER_SIGNS, ...CHILD_SIGNS].flatMap((s) => tidy(`${s.say} ${s.unless || ''}`, { phrase: true }).split(/[^a-z~]+/).filter((w) => /^[a-z]{6,}$/.test(w))));
/** Openings the library already accepts ("chok~"), so there is nothing to put right. */
const OPENINGS = [...new Set([...MOTHER_SIGNS, ...CHILD_SIGNS].flatMap((s) => (tidy(s.say, { phrase: true }).match(/[a-z]+(?=~)/g) || []).filter((w) => w.length > 2)))];
/** Bangla typed in English letters has its own spellings; an English ear only does harm. */
const BANGLISH = /(che|chi|chhe|tese|tase|tesi|lam|ben)$/;
const REAL_WORDS = new Set(('needing seeding heeding meeting keeping seeing leading reading heading breeding feeling healing dealing peeling '
  + 'before better bottle little middle mother father sister brother really should though through thought morning evening '
  + 'during having taking making eating drinks sleeps second minute normal doctor clinic people family around another '
  + 'please thanks thirty twenty walked talked working weeing baking shaking waking making asking lately bitter batter matter '
  + 'chewing passed pushed posted pasted wearing hearing bearing starting staring sharing stating').split(' '));

function oneApart(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y
    || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
const fixed = new Map();
/** "bleding" is "bleeding". Only long words, one letter out, and never a real word. */
function untypo(text) {
  return text.replace(/[a-z]+/g, (w) => {
    if (w.length < 6 || VOCAB.has(w) || REAL_WORDS.has(w) || BANGLISH.test(w) || OPENINGS.some((o) => w.startsWith(o))) return w;
    if (!fixed.has(w)) {
      if (fixed.size > 500) fixed.clear();
      fixed.set(w, [...VOCAB].find((v) => v[0] === w[0] && oneApart(w, v)) || w);
    }
    return fixed.get(w);
  });
}

/* -------------------------------------------------------- negation */

const NEGATORS = new Set(['no', 'not', 'without', 'dont', 'doesnt', 'didnt', 'havent', 'hasnt', 'hadnt', 'never', 'isnt', 'wasnt', 'arent', 'nor', 'neither', 'zero', 'kono', 'কোন']);
/** Words that may stand between "no" and the thing it denies. */
const BETWEEN = new Set(('have any been the a an had having got get getting feel feeling see seeing seen noticed notice '
  + 'experienced experiencing signs sign of symptoms symptom vaginal heavy severe real more actual other further her my his '
  + 'current new is there to be really such').split(' '));
const NOT_AFTER = new Set(['না', 'নেই', 'নাই', 'নয়', 'নি', 'হয়নি', 'আসেনি', 'করেনি', 'ছিলনা', 'nai', 'nei', 'na', 'noy', 'hoyni', 'hoini'].map((w) => w.normalize('NFC')));
/** What may stand between a Bangla symptom and the word that denies it. "কমছে না" is not here: a fever that will not go down is still a fever. */
const HELPERS = new Set(('হচ্ছে হয় হয়না আছে করছে করে লাগছে লাগে আসছে আসে আর এখন একদম মোটেও পাচ্ছি দেখছি ছিল ও এর টা '
  + 'hocche hoy ache korche lagche ashe ekhon ar').split(' ').map((w) => w.normalize('NFC')));
const NO_WORD = new Set(['কোন', 'kono']);

/** "শ্বাস নিতে পারছি না", "nite parchi na": what she cannot do, not what she does not have. */
const CANNOT = /(?:^|\s)(?:পার\S*|parch\S*|pari|parte\S*|pare)$/;

function denied(text, start, end) {
  if (CANNOT.test(text.slice(0, end).trimEnd())) return false;
  const before = text.slice(0, start).trim().split(' ').filter(Boolean);
  const after = text.slice(end).trim().split(' ').filter(Boolean);

  // Bangla and romanised Bangla deny afterwards
  for (let i = 0; i < Math.min(after.length, 4); i += 1) {
    if (NOT_AFTER.has(after[i])) return true;
    if (!HELPERS.has(after[i])) break;
  }

  // English denies before, and "or" carries it along: "no bleeding or pain"
  let free = 0;
  for (let i = before.length - 1; i >= 0; i -= 1) {
    const w = before[i];
    if (w === '¦') return false;
    if (NEGATORS.has(w) && !NO_WORD.has(w)) return true;
    if (w === 'or' || w === 'nor') { free = 4; continue; }
    if (w === ',') {
      // "no fever, bleeding, or pain" is one list only if it ends in "or"
      const rest = `${before.slice(i + 1).join(' ')} ${after.join(' ')}`.split('¦')[0];
      if (!/(^|\s)(or|nor)\s/.test(rest) && !free) return false;
      free = 4;
      continue;
    }
    if (BETWEEN.has(w)) continue;
    if (free > 0) { free -= 1; continue; }
    return false;
  }
  return false;
}

const GONE = /^\s*(?:(?:is|has|have|are|was|all|now|completely|fully|a|bit) )*(?:gone|stopped|went away|disappeared|cleared|resolved|settled|better now|over now|চলে গেছে|সেরে গেছে|ভাল হয়ে গেছে|নেই এখন|chole geche|shere geche)(?=\s|$)/;

/** "Breathing is normal", "headache is better": named, but not a trouble. */
const FINE = /^\s*(?:(?:is|are|was|were|seems?|looks?|all|totally|completely|very|now|quite|also|ache|আছে|এখন) )*(?:normal|fine|ok|okay|good|better|perfect|clear|স্বাভাবিক|ভাল|ঠিক|valo|thik)(?=\s|$)/;

/* ------------------------------------------------------- intensity */

const HOW = {
  severe: /(?:^|\s)(unbearable|excruciating|worst|severe|severely|extreme\S*|agony|killing me|10\/10|9\/10|cant bear|intolerable|অসহ্য\S*|প্রচন্ড\S*|প্রচণ্ড\S*|তীব্র\S*|ভীষণ\S*|মারাত্মক\S*|সহ্য হচ্ছে না|সহ্য করতে পার\S*|oshojjo|prochondo|sohjo hocche na)(?=\s|$)/g,
  high: /(?:^|\s)(really bad|very bad|very|terrible|awful|intense|bad|badly|strong|a lot|too much|heavy|heavily|constant\S*|getting worse|worse|8\/10|7\/10|খুব|অনেক|বেশি|বাড়ছে|khub|onek|beshi|barche)(?=\s|$)/g,
  mild: /(?:^|\s)(mild|slight|a bit|a little|light(?! head)|slightly|1\/10|2\/10|3\/10|হালকা|একটু|সামান্য|অল্প|halka|ektu|olpo)(?=\s|$)/g,
};
HOW.severe = new RegExp(HOW.severe.source.replace(/ণ/g, 'ন').normalize('NFC'), 'g');
const LEVEL_WORDS = { mild: 0, mid: 1, high: 2, severe: 3 };
export const INTENSITY_ORDER = ['mild', 'mid', 'high', 'severe'];

function clauseAt(text, start, end) {
  const from = Math.max(text.lastIndexOf('¦', start), text.lastIndexOf(',', start)) + 1;
  const ends = [text.indexOf('¦', end), text.indexOf(',', end)].filter((i) => i >= 0);
  return text.slice(from, ends.length ? Math.min(...ends) : text.length).trim();
}

/** Something said beyond what was denied: "no bleeding but something is wrong". */
const saysMore = (text) => text.split(/[¦,]| (?:but|although|except|kintu|কিন্তু|তবে) /).some((part) => {
  const words = part.trim().split(' ').filter(Boolean);
  if (words.some((w) => NEGATORS.has(w) || NOT_AFTER.has(w))) return false;
  return words.some((w) => !FILLER.has(w) && !/^(all|everything|fine|good|ok|okay|normal|well|better|and|or|today|yesterday|ভাল|ভালো|ঠিক|সব|valo|bhalo|thik|shob)$/.test(w));
});

function howBad(clause) {
  for (const k of ['severe', 'high', 'mild']) {
    for (const m of clause.matchAll(HOW[k])) {
      const prev = clause.slice(0, m.index).trim().split(' ').pop();
      if (!NEGATORS.has(prev)) return k;
    }
  }
  return 'mid';
}

/* ------------------------------------------------- numbers in text */

const NUM = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1, an: 1,
  এক: 1, দুই: 2, তিন: 3, চার: 4, পাঁচ: 5, পাচ: 5, ছয়: 6, সাত: 7, ek: 1, dui: 2, tin: 3, char: 4, pach: 5, choy: 6, sat: 7,
};
const UNIT = /(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|an|এক|দুই|তিন|চার|পাচ|ছয়|সাত|ek|dui|tin|char|pach|choy|sat) (?:whole |full )?(days?|weeks?|months?|দিন|সপ্তাহ|মাস|din|soptaho|mash)(?=\s|$)(?! (?:old|ago|pregnant|আগে))/;

function daysIn(clause) {
  const m = clause.normalize('NFC').match(new RegExp(UNIT.source.normalize('NFC')));
  if (m) {
    const n = Number(m[1]) || NUM[m[1]] || 1;
    const per = /week|সপ্তাহ|soptaho/.test(m[2]) ? 7 : /month|মাস|mash/.test(m[2]) ? 30 : 1;
    return Math.min(n * per, 365);
  }
  if (/since yesterday|গতকাল থেকে|kal theke/.test(clause)) return 2;
  return null;
}

/** A blood pressure or a temperature written in the sentence. */
export function readingsIn(raw) {
  const t = tidy(raw);
  const out = {};
  const bp = t.match(/(?:^|\s)(\d{2,3}) ?(?:\/|over|by) ?(\d{2,3})(?=\s|$)/);
  if (bp) {
    const [s, d] = [Number(bp[1]), Number(bp[2])];
    if (s >= 60 && s <= 280 && d >= 30 && d <= 180 && s > d) { out.systolic = s; out.diastolic = d; }
  }
  for (const m of t.matchAll(/(?:^|\s)(\d{2,3}(?:\.\d+)?) ?(°? ?[cf]\b|°|degrees?|ডিগ্রি|digree)?(?=\s|$)/g)) {
    const v = Number(m[1]);
    const near = t.slice(Math.max(0, m.index - 40), m.index + 40);
    const about = m[2] || /fever|temp|jor|জ্বর|তাপমাত্রা|thermometer/.test(near);
    if (!about) continue;
    if (v >= 95 && v <= 110) out.temp_c = Math.round(((v - 32) * 5 / 9) * 10) / 10;
    else if (v >= 33 && v <= 43.5) out.temp_c = v;
  }
  return out;
}

/* --------------------------------------------------- what was said */

/**
 * Every sign in a sentence.
 *
 * `matches` are the signs, most urgent spelling first removed by a more exact
 * one. `denied` are those she said she does not have, so the caller can tell
 * "no bleeding" from silence.
 */
export function readText(raw, who = 'mother') {
  const text = untypo(tidy(raw));
  const readings = readingsIn(raw);
  const found = new Map();
  const deniedIds = new Set();
  if (!text) return { matches: [], denied: [], unmatched: false, readings, aboutChild: false };

  const short = bare(text);
  for (const s of lib(who).list) {
    const barred = s.not ? spansOf(s.not, text) : [];
    const spans = spansOf(s.find, text);
    if (short.text !== text) for (const at of spansOf(s.find, short.text)) spans.push(short.back(...at));
    // word pairs are a second look, only for what the phrases did not catch
    if (!spans.length) {
      if (s.near) {
        for (const [a, b] of spansOf(s.near, short.text)) {
          const span = short.back(a, b);
          // "belly is fine, no pain": a denial between the two words
          if (/ (no|not|without|isnt|never|fine|ok|normal) /.test(` ${short.text.slice(a, b)} `)) continue;
          if (FINE.test(text.slice(span[1]))) { deniedIds.add(s.id); continue; }
          spans.push(span);
        }
      }
      if (s.nearNot) for (const at of spansOf(s.nearNot, short.text)) spans.push([...short.back(...at), true]);
    }
    for (const [a, b, taken] of spans) {
      if (barred.some(([x, y]) => a < y && b > x)) continue;
      if (!taken && denied(text, a, b)) { deniedIds.add(s.id); continue; }
      if ((GONE.test(text.slice(b)) || FINE.test(text.slice(b))) && s.level !== 'emergency') { deniedIds.add(s.id); continue; }
      const clause = clauseAt(text, a, b);
      let intensity = howBad(clause);
      if (s.harder && clause.match(s.harder) && LEVEL_WORDS[intensity] < 2) intensity = 'severe';
      const days = daysIn(clause);
      const had = found.get(s.id);
      if (!had || LEVEL_WORDS[intensity] > LEVEL_WORDS[had.intensity]) {
        found.set(s.id, { sign: s, intensity, days: days ?? had?.days ?? null, text: text.slice(a, b) });
      }
    }
  }

  // a number is a sign too
  if (readings.temp_c >= 38) {
    const had = found.get('fever');
    const intensity = readings.temp_c >= 40 ? 'severe' : readings.temp_c >= 39 ? 'high' : had?.intensity ?? 'mid';
    found.set('fever', { sign: lib(who).byId.get('fever'), intensity, days: had?.days ?? null, text: String(readings.temp_c) });
    deniedIds.delete('fever');
  }

  // "severe" turns some signs into a more serious one
  for (const [id, f] of [...found]) {
    if (f.sign.severe && f.intensity === 'severe') {
      const up = lib(who).byId.get(f.sign.severe);
      found.delete(id);
      if (!found.has(up.id)) found.set(up.id, { ...f, sign: up });
    }
  }
  for (const f of [...found.values()]) for (const id of f.sign.over || []) if (id !== f.sign.id) found.delete(id);

  const matches = [...found.values()].map((f) => {
    const keepsMild = (f.sign.rules || []).some((r) => r.max);
    const mildUrgent = f.intensity === 'mild' && !keepsMild && atLeast(f.sign.level, 'today');
    return { ...f, intensity: mildUrgent ? 'mid' : f.intensity };
  });
  return {
    matches,
    denied: [...deniedIds].filter((id) => !found.has(id)),
    unmatched: matches.length === 0 && !readings.systolic && !readings.temp_c && (deniedIds.size === 0 || saysMore(text)),
    readings,
    aboutChild: who !== 'child' && /(?:^|\s)(my |the |our )?(baby|child|son|daughter|toddler|newborn|baccha|বাচ্চা\S*|শিশু\S*|ছেলে\S*|মেয়ে\S*) (has|is|isnt|wont|cant|had|keeps|gets|got|feels|looks|র |এর |jor|জ্বর)/.test(text),
  };
}

/* ----------------------------------------------------------- level */

const PREGNANT = 'pregnant';

/**
 * The stage whose rules apply. A birth in the last year still counts, and one
 * longer ago no longer does: a mother who never said her baby had turned one
 * was judged by the weeks after a birth for ever.
 */
export function stageOf({ stage, week, postpartumDays } = {}) {
  if (stage === 'new-mother' && postpartumDays > 365) return 'parent';
  if (stage === PREGNANT || stage === 'loss' || stage === 'new-mother' || stage === 'planning') return stage;
  if (Number.isFinite(postpartumDays) && postpartumDays >= 0 && postpartumDays <= 365) return 'new-mother';
  if (Number.isFinite(week)) return PREGNANT;
  return stage === 'parent' || stage === 'general' ? stage : PREGNANT;
}

/** How fast one sign needs a clinician, for this person. */
export function levelOf(sign, ctx = {}, who = 'mother') {
  const at = LEVEL_WORDS[ctx.intensity ?? 'mid'];
  const days = ctx.days ?? 1;
  const stage = who === 'child' ? null : stageOf(ctx);
  const week = Number.isFinite(ctx.week) ? ctx.week : null;
  const age = Number.isFinite(ctx.ageMonths) ? ctx.ageMonths : 0;
  const maybe = [];
  for (const r of sign.rules || []) {
    if (r.stage && !r.stage.includes(stage)) continue;
    if (r.min && at < LEVEL_WORDS[r.min]) continue;
    if (r.max && at > LEVEL_WORDS[r.max]) continue;
    if (r.days && days < r.days) continue;
    if (r.under !== undefined && !(age < r.under)) continue;
    if (r.atLeast !== undefined && !(age >= r.atLeast)) continue;
    if (r.from !== undefined || r.to !== undefined) {
      if (week === null) { maybe.push(r.level); continue; }
      if (r.from !== undefined && week < r.from) continue;
      if (r.to !== undefined && week > r.to) continue;
    }
    return worst([r.level, ...maybe]);
  }
  return worst([sign.level, ...maybe]);
}

/** True when a child's age is why this is urgent. */
export function youngRule(sign, ageMonths) {
  const age = Number.isFinite(ageMonths) ? ageMonths : 0;
  return (sign.rules || []).some((r) => r.under !== undefined && !r.min && !r.days && age < r.under);
}

/** The signs a stored entry stands for: its own label, or what the words say. */
export function resolve(name, who = 'mother') {
  const own = signByLabel(name, who);
  if (own) return [{ sign: own, intensity: null, days: null }];
  return readText(name, who).matches;
}

/** Words that make an unrecognised sentence a same-day matter. */
const ALARM = new RegExp(`(?:^|\\s)(?:${('blood\\S* bleed\\S* breath\\S* chest unconscious collaps\\S* faint\\S* paralys\\S* poison\\S* overdos\\S* die dying dead death kill\\S* emergency '
  + 'seizure\\S* convuls\\S* unbearable swollen severe\\S* cord রক্ত\\S* শ্বাস\\S* বুকে\\S* অজ্ঞান\\S* মরে\\S* মারা\\S* বিষ\\S* অসহ্য\\S* খিচুনি\\S* rokto shash buke oggan more mara bish').split(' ').join('|')})(?=\\s|$)`.normalize('NFC'));
const HARMLESS = /blood (pressure|sugar|group|test|tests|report|type|donat\S*)|breath work|chest milk|রক্ত (পরীক্ষা|চাপ|গ্রুপ)|bp|more(?! (ja|je|ge|za)\S*)/g;
const alarming = (name) => ALARM.test(tidy(name).replace(HARMLESS, ' '));

/**
 * One journal entry, judged. A name the library does not know still gets an
 * answer, and that answer is `check`.
 */
export function judge(entry, ctx = {}, who = 'mother') {
  const name = typeof entry === 'string' ? entry : entry.name;
  const said = typeof entry === 'string' ? null : entry.intensity;
  const days = Math.max(1, Number(entry?.daysPresent ?? entry?.days_present ?? entry?.days ?? 1) || 1);
  const found = resolve(name, who);
  if (!found.length) {
    // "no bleeding, no pain": nothing is there to be seen for
    const { denied: not, unmatched } = readText(name, who);
    if (not.length && !unmatched && !/(?:^|\s)(?:cant|cannot|unable|পার\S*|parch\S*|pari)(?=\s|$)/.test(tidy(name))) return { name, known: false, level: 'none', signs: [], lead: null };
    const level = said === 'severe' || said === 'high' || alarming(name) ? 'today' : 'check';
    return { name, known: false, level, signs: [], lead: null };
  }
  const signs = found.map((f) => {
    const intensity = [f.intensity, said].filter(Boolean)
      .sort((x, y) => LEVEL_WORDS[y] - LEVEL_WORDS[x])[0] || 'mid';
    return {
      sign: f.sign, intensity, level: levelOf(f.sign, { ...ctx, intensity, days: Math.max(days, f.days || 1) }, who),
    };
  }).sort((a, b) => RANK[b.level] - RANK[a.level]);
  return { name, known: true, level: signs[0].level, signs, lead: signs[0] };
}

/* ---------------------------------------------------------- vitals */

const DAY = 86400000;
const dayOf = (d) => {
  if (!d) return null;
  if (d instanceof Date) return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const [y, m, n] = String(d).slice(0, 10).split('-').map(Number);
  return y && m && n ? Date.UTC(y, m - 1, n) : null;
};
/** Days since a reading. No date means it was just typed in. */
const ageOf = (on, today) => {
  const a = dayOf(on);
  return a === null ? 0 : Math.max(0, Math.round((dayOf(today || new Date()) - a) / DAY));
};
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * Every reading on record, banded.
 *
 * `v` is the newest value of each measurement with the day it was taken as
 * `<name>_on`. A reading too old to trust comes back as `missing`, never as
 * normal, and an old dangerous one says to measure again today.
 */
export function readVitals(v = {}, ctx = {}, lang = 'en') {
  const { stage, today } = ctx;
  const effective = stageOf(ctx);
  const care = effective === PREGNANT || effective === 'loss' || (effective === 'new-mother' && stage === 'new-mother')
    || (Number.isFinite(ctx.postpartumDays) && ctx.postpartumDays <= 84);
  const out = [];
  const put = (id, row, value, on, extra = {}) => {
    const fresh = FRESH[id];
    const age = ageOf(on, today);
    if (value === null || age > fresh.keep) {
      out.push({ id, band: 'missing', level: 'none', points: 0, value: null, on: null });
      return;
    }
    if (!row) { out.push({ id, band: 'ok', level: 'none', points: 0, value, on: on ?? null, age, ...extra }); return; }
    const old = age > fresh.acute && atLeast(row.level, 'today');
    const level = old && row.level === 'emergency' ? 'today' : row.level;
    out.push({
      id, band: row.band, level, points: row.points, value, on: on ?? null, age, old, src: row.src, confirm: Boolean(row.confirm), ...extra,
    });
  };

  const s = num(v.systolic);
  const d = num(v.diastolic);
  const bpOn = v.systolic_on ?? v.diastolic_on;
  put('bp', bpBand(s, d, care), s === null && d === null ? null : `${s ?? '–'}/${d ?? '–'}`, bpOn, { care });
  put('sugar', band(care ? LIMITS.sugar.care : LIMITS.sugar.other, num(v.sugar)), num(v.sugar), v.sugar_on);
  put('temp', band(LIMITS.temp, num(v.temp_c)), num(v.temp_c), v.temp_c_on);
  put('heart', band(LIMITS.heart, num(v.heart_bpm)), num(v.heart_bpm), v.heart_bpm_on);
  if (effective === PREGNANT) put('fetal', band(LIMITS.fetal, num(v.fetal_bpm)), num(v.fetal_bpm), v.fetal_bpm_on);

  const say = words(lang).vitals;
  return out.map((f) => {
    if (f.level === 'none' && f.band !== 'ok') return f;
    const key = f.old && atLeast(f.level, 'today') ? 'old' : f.band;
    const t = say[f.id][key] || (f.old && say.old);
    return t ? {
      ...f,
      title: fill(t.title ?? say.old.title, { value: f.value, days: f.age, name: say.names[f.id] }),
      text: fill(t.text ?? say.old.text, { value: f.value, days: f.age, name: say.names[f.id] }),
    } : f;
  });
}

/* --------------------------------------------------- the whole person */

/** One id from every group, and never the same id standing for two of them. */
function together(combo, present) {
  const hits = combo.all.map((group) => group.filter((id) => present.has(id)));
  if (hits.some((h) => !h.length)) return false;
  return new Set(hits.flat()).size >= combo.all.length;
}

/**
 * How long an entry in the journal still speaks for her, in days. The journal
 * keeps her last entry until she writes another, so without this a bleed
 * logged in spring would still be an emergency in autumn.
 */
const JOURNAL = { acute: 3, keep: 14 };
function fromJournal(symptoms, today) {
  return symptoms.map((s) => ({ s, age: ageOf(s?.loggedAt ?? s?.logged_at, today) })).filter((x) => x.age <= JOURNAL.keep);
}
const aged = (j, age) => (age > JOURNAL.acute && j.level === 'emergency'
  ? { ...j, level: 'today', signs: j.signs.map((x) => (x.level === 'emergency' ? { ...x, level: 'today' } : x)) } : j);

/** Risk points a sign adds, by how urgent it is. */
const SIGN_POINTS = { emergency: 85, today: 40, check: 15, soon: 15, watch: 0, none: 0 };
export const bandOf = (score) => (score >= 55 ? 'high' : score >= 25 ? 'medium' : 'low');

/**
 * Everything on a mother's record, judged together.
 *
 * Every screen, alert and list reads this one answer, so none of them can call
 * her settled while another calls her an emergency.
 */
export function assessPerson(input = {}, lang = 'en') {
  const {
    ageYears, vitals = {}, history = {}, today,
  } = input;
  const week = Number.isFinite(input.week) ? input.week : null;
  const stage = stageOf({ ...input, week });
  // she counted today and felt nothing: the same as writing it in her journal
  const symptoms = input.kicksToday === 0 && stage === PREGNANT && week >= 24
    ? [...(input.symptoms || []), { name: lib('mother').byId.get('no_movement').label, intensity: 'mid', daysPresent: 1 }]
    : input.symptoms || [];
  const pregnant = stage === PREGNANT;
  const w = words(lang);
  const factors = [];
  const findings = [];
  const add = (id, bandId, points, vars = {}, extra = {}) => factors.push({
    id, band: bandId, points, vars, ...extra,
  });

  /* readings */
  const read = readVitals(vitals, { stage: input.stage, week, postpartumDays: input.postpartumDays, today }, lang);
  const careful = pregnant || stage === 'new-mother' || stage === 'loss';
  for (const f of read) {
    if (f.band === 'missing' && !(f.id === 'bp' || (f.id === 'sugar' && pregnant))) continue;
    add(f.id, f.band, f.points, { value: f.value });
    if (atLeast(f.level, 'soon')) {
      findings.push({
        id: `v:${f.id}_${f.band}`, kind: 'vital', level: f.level, title: f.title, text: f.text, src: f.src, metric: f.id, value: f.value,
      });
    }
  }

  /* age and week */
  const age = num(ageYears);
  if (careful || stage === 'planning') {
    if (age === null || age < 10 || age > 60) add('age', 'missing', 0, { age });
    else if (age <= 14) add('age', 'child', 55, { age });
    else if (age <= 17) add('age', 'low', 25, { age });
    else if (age === 18) add('age', 'low', 20, { age });
    else if (age >= 40) add('age', 'very_high', 35, { age });
    else if (age >= 35) add('age', 'high', 25, { age });
    else add('age', 'ok', 0, { age });
  }
  if (pregnant) {
    if (week === null) add('week', 'missing', 0);
    else if (week >= 42) add('week', 'post', 40, { week });
    else if (week >= 41) add('week', 'late', 25, { week });
    else if (week >= 37) add('week', 'term', 10, { week });
    else if (week >= 28) add('week', 'third', 5, { week });
    else add('week', 'ok', 0, { week });
    if (week >= 42) {
      findings.push({ id: 'w:post', kind: 'week', level: 'today', title: fill(w.week.post.title, { week }), text: w.week.post.text, src: 'convention' });
    }
  }

  /* what she told the questionnaire */
  if (careful || stage === 'planning') {
    if (history.hadPreeclampsia) add('prev_preeclampsia', 'noted', 30);
    if (history.hadGdm) add('prev_gdm', 'noted', 25);
    if (history.hadPreterm) add('prev_preterm', 'noted', 25);
    if (history.hadCsection) add('prev_csection', 'noted', 25);
    if (history.hadStillbirth) add('prev_stillbirth', 'noted', 40);
  }
  if (pregnant) {
    if (history.multiples === 'twins') add('multiples', 'twins', 30);
    if (history.multiples === 'triplets') add('multiples', 'triplets', 55);
    if (history.previousPregnancies >= 5) add('many_births', 'noted', 25, { n: history.previousPregnancies });
  }

  /* conditions and blood group */
  const conditions = conditionsIn(input.conditions, { pregnant, stage });
  const told = new Set([history.hadPreeclampsia && 'preeclampsia', history.hadGdm && 'gdm', history.hadCsection && 'scar'].filter(Boolean));
  for (const c of conditions) {
    // the questionnaire and the free text are two tellings of one history
    if (told.has(c.id) && (c.past || c.id === 'scar')) continue;
    add(`c:${c.id}`, 'noted', careful || stage === 'planning' ? c.points : Math.min(c.points, 40), {}, {
      condition: c.id, name: lang === 'bn' ? c.bn : c.en, detail: c.care ? c.care[0] : w.onRecord, private: Boolean(c.private),
    });
  }
  const rh = rhNegative(input.bloodGroup) || /\brh(esus)?[ -]*(neg|-|−)/i.test(String(input.conditions || ''));
  if (rh && (pregnant || stage === 'loss')) add('rh', 'noted', 10);

  /* symptoms */
  const judged = fromJournal(symptoms, today).map(({ s, age: old }) => ({
    ...aged(judge(s, { stage: input.stage, week, postpartumDays: input.postpartumDays }), old), entry: s, old,
  }));
  // a sign from last week does not combine with one from today
  const present = new Set(judged.filter((j) => j.old <= JOURNAL.acute).flatMap((j) => j.signs.map((x) => x.sign.id)));
  for (const j of judged) {
    if (!atLeast(j.level, 'soon')) continue;
    const sign = j.lead?.sign;
    findings.push({
      id: sign ? `s:${sign.id}` : `s:?${j.name}`,
      kind: 'symptom',
      level: j.level,
      name: sign ? (lang === 'bn' ? sign.bn : j.signs.length === 1 && signByLabel(j.name) ? sign.label : j.name) : j.name,
      title: sign ? (lang === 'bn' ? sign.bn : sign.label) : j.name,
      text: sign ? (lang === 'bn' ? sign.doBn || urgency(j.level, 'bn').text : sign.relief[0]) : urgency('check', lang).text,
      src: sign?.src ?? null,
      private: Boolean(sign?.private),
      metric: 'symptom',
      value: j.name,
    });
  }

  /* things that mean more together than apart */
  for (const f of read) if (f.band !== 'missing' && f.band !== 'ok' && !(f.age > FRESH[f.id].keep)) present.add(`v:${f.id}_${f.band}`);
  for (const c of conditions) if (!c.past) present.add(`c:${c.id}`);
  if (history.hadCsection) present.add('c:scar');
  if (rh) present.add('rh');
  for (const c of COMBOS) {
    if (c.stage && !c.stage.includes(stage)) continue;
    if (c.from !== undefined && week !== null && week < c.from) continue;
    if (c.to !== undefined && week !== null && week > c.to) continue;
    if (!together(c, present)) continue;
    const t = c[lang === 'bn' ? 'bn' : 'en'];
    findings.push({
      id: `x:${c.id}`, kind: 'together', level: c.level, title: t[0], text: t[1], src: c.src, metric: 'together', value: null, private: (c.private || []).some((id) => present.has(id)),
    });
  }

  findings.sort((a, b) => RANK[b.level] - RANK[a.level] || (a.kind === 'together' ? -1 : 0) - (b.kind === 'together' ? -1 : 0));
  const urgent = worst(findings.map((f) => f.level));

  const signLevel = worst(findings.filter((f) => f.kind === 'symptom' || f.kind === 'together').map((f) => f.level));
  if (SIGN_POINTS[signLevel]) {
    const lead = findings.find((f) => (f.kind === 'symptom' || f.kind === 'together') && f.level === signLevel);
    add('signs', signLevel, SIGN_POINTS[signLevel], { name: lead.title }, { private: Boolean(lead.private) });
  }

  // her age leads the list, then the readings, then what is on her history
  factors.sort((a, b) => (b.id === 'age') - (a.id === 'age'));
  const score = Math.min(100, factors.reduce((n, f) => n + f.points, 0));
  const noBp = read.find((f) => f.id === 'bp').band === 'missing';
  const level = noBp && score < 25 ? 'unknown' : bandOf(score);
  return {
    level, score, urgency: urgent, action: urgency(urgent, lang), findings, factors, stage, pregnant, conditions, rhNegative: rh, judged, vitals: read,
  };
}

/* ------------------------------------------------------- a child */

/** A child's symptoms and today's log, judged together. */
export function assessChild({
  ageMonths, symptoms = [], log = {}, today,
} = {}, lang = 'en') {
  const w = words(lang).child;
  const age = Number.isFinite(ageMonths) ? ageMonths : null;
  const findings = [];
  const judged = fromJournal(symptoms, today).map(({ s, age: old }) => ({ ...aged(judge(s, { ageMonths: age }, 'child'), old), entry: s, old }));
  const present = new Set(judged.filter((j) => j.old <= JOURNAL.acute).flatMap((j) => j.signs.map((x) => x.sign.id)));
  for (const j of judged) {
    if (!atLeast(j.level, 'soon')) continue;
    const sign = j.lead?.sign;
    const young = sign && youngRule(sign, age) ? sign.young : null;
    findings.push({
      id: sign ? `s:${sign.id}` : `s:?${j.name}`,
      kind: 'symptom',
      level: j.level,
      title: sign ? (lang === 'bn' ? sign.bn : sign.label) : j.name,
      text: sign ? (lang === 'bn' ? sign.doBn || urgency(j.level, 'bn').text : young || sign.relief[0]) : urgency('check', lang).text,
      private: Boolean(sign?.private),
      src: sign?.src ?? null,
    });
  }
  const measure = (id, row, value) => {
    if (!row) return;
    // a count taken at breakfast is not a day's count: say what to look for
    // by evening instead of calling a well baby ill
    if (log.soFar && (id === 'feeds' || id === 'wetNappies')) {
      findings.push({
        id: `v:${id}_sofar`, kind: 'vital', level: 'watch', title: fill(w[id].sofar.title, { value }), text: w[id].sofar.text, src: row.src,
      });
      return;
    }
    present.add(`v:${id}_${row.band}`);
    const t = w[id][row.band];
    findings.push({
      id: `v:${id}_${row.band}`, kind: 'vital', level: row.level, title: fill(t.title, { value }), text: fill(t.text, { value }), src: row.src,
    });
  };
  measure('temp', CHILD_LIMITS.temp(log.tempC, age), log.tempC);
  measure('feeds', CHILD_LIMITS.feeds(log.feeds, age), log.feeds);
  measure('wetNappies', CHILD_LIMITS.wetNappies(log.wetNappies, age), log.wetNappies);
  measure('breaths', CHILD_LIMITS.breaths(log.breaths, age), log.breaths);

  for (const c of COMBOS.child) {
    if (c.under !== undefined && !((age ?? 0) < c.under)) continue;
    if (!together(c, present)) continue;
    const t = c[lang === 'bn' ? 'bn' : 'en'];
    findings.push({ id: `x:${c.id}`, kind: 'together', level: c.level, title: t[0], text: t[1], src: c.src });
  }
  findings.sort((a, b) => RANK[b.level] - RANK[a.level]);
  const urgent = worst(findings.map((f) => f.level));
  return { urgency: urgent, action: urgency(urgent, lang), findings, judged };
}
