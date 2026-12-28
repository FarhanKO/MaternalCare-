/**
 * Everyday suggestions — what Haiku is asked, and what of its answer is kept.
 *
 * It writes about habits, never about illness. Each suggestion must point at
 * the day and the number it rests on, and that is checked against the file
 * that was sent: a suggestion resting on a number that is not there is
 * dropped, whatever it says. So are medicines, diagnoses, promises that all is
 * well, links, and foods she is allergic to. Nothing is repaired; if all of it
 * is dropped she simply sees the rules' own suggestions.
 */
const { ALLERGENS } = require('./record');
const prescribed = require('./prescribed');

const MAX_PER_PANEL = 2;

const SYSTEM = `You write short, personal suggestions about daily habits for a woman who uses a maternal and child health app in Bangladesh. You are given one JSON file with her last 14 days, one entry per day.

How to read the file
- "logged": false means she wrote nothing that day. It says nothing about how the day was. A null means that one thing was not logged.
- "complete": false is today, still going on. Never judge today's numbers.
- "summary" has the averages and whether they are below, on or above the target. They are already worked out: use them as they are and do not calculate anything yourself.
- "fromHerDoctor", when it is there, is what she was prescribed. Keep it in mind only so that nothing you suggest goes against it. Never mention it, hint at it, or ask about it.
- "goodFoodsForHer", when it is there, are kinds of food the app's rules picked for her. If you write about food, choose from these. Never say why they were picked, and never mention a test or a report.

What to write
- Up to 5 suggestions, best first. Two good ones are better than five weak ones. If the days show nothing worth saying, return an empty list.
- Only on subjects in "topicsAllowed". For subjects in "topicsAlreadyCovered" the app has already given the usual advice, so write about them only if her days show something specific.
- Look for what is particular to her: a change between the two weeks, a day that differs from the others, two habits that move together, something that is going well.
- Make each one a small step she can take today, in a home in Bangladesh. If "neverSuggestTheseFoods" is there, do not mention those foods.
- "panel" is "you" for her own habits, "other" for the baby or child, or for getting ready for the birth or a pregnancy, and "goodToKnow" for something generally useful at her stage.
- "kind" is "going-well" for praise, "try-this" for a step to take, "information" for general facts.
- "title" has at most 8 words. "detail" is 1 or 2 short, warm sentences that speak to her as "you". Say "your baby" or "your child".
- Write title and detail in the language named in "answerLanguage". For Bangla use everyday spoken Bangla in Bengali script.

Evidence
- For "you" and "other", "evidence" lists the exact entries the suggestion rests on: "person" is "her" or "child", "when" is a date from the file, or "last7Days" or "previous7Days" for an average, "field" is the name of the figure, and "value" is the value copied exactly from the file.
- A number in the text must be one that is in the file.
- "goodToKnow" may have empty evidence. Then it must be general information that does not claim anything about her.

Never
- Never mention illness, symptoms, test results, blood pressure, sugar, weight, the baby's movements, medicines, supplements or doses. The app's medical rules and her doctor handle those.
- Never say anything about a medicine she has been given: not to take it, not to leave it, not when to take it, and never ask or wonder whether she takes it or has missed it.
- Never say or suggest that she or her baby is healthy, safe or normal, or that there is nothing to worry about. The file cannot show that.
- Never tell her to stop, skip or delay seeing anyone.
- Never use links, names, or emoji.`;

const string = { type: 'string' };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['suggestions'],
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['panel', 'topic', 'kind', 'title', 'detail', 'evidence'],
        properties: {
          panel: { type: 'string', enum: ['you', 'other', 'goodToKnow'] },
          topic: { ...string, description: 'one of topicsAllowed, copied exactly' },
          kind: { type: 'string', enum: ['going-well', 'try-this', 'information'] },
          title: string,
          detail: string,
          evidence: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['person', 'when', 'field', 'value'],
              properties: {
                person: { type: 'string', enum: ['her', 'child'] },
                when: { ...string, description: 'YYYY-MM-DD, last7Days or previous7Days' },
                field: { type: 'string', enum: ['mood', 'waterLitres', 'sleepHours', 'feeds'] },
                value: { ...string, description: 'copied exactly from the file' },
              },
            },
          },
        },
      },
    },
  },
};

/* --------------------------------------------------------------- checks */

/** Medicines, supplements, doses. */
const MEDICINE = /\b(medicines?|medication|tablets?|capsules?|pills?|syrup|dose|dosage|drugs?|antibiotics?|paracetamol|napa|ibuprofen|aspirin|antacids?|supplements?|vitamin pills?|iron tablets?|folic|calcium tablets?|insulin|injections?|vaccines?|prescri(bed|ptions?)|herbal|remed(y|ies)|\d+\s?(mg|mcg|iu|ml))\b|ওষুধ|ঔষধ|ট্যাবলেট|ক্যাপসুল|বড়ি|সিরাপ|ডোজ|মাত্রায়|প্যারাসিটামল|নাপা|ইনসুলিন|ইনজেকশন|টিকা|সাপ্লিমেন্ট|প্রেসক্রিপশন|ব্যবস্থাপত্র|ফলিক|মিলিগ্রাম/i;
/** Illness, symptoms and tests: the rules' subject, not this one's. */
const CLINICAL = /\b(diagnos\w*|disease|disorder|infections?|an(a)?emi[ac]|diabet\w*|pre-?eclampsia|hypertension|blood pressure|blood sugar|glucose|depress(ion|ed)|anxiety disorder|dehydrat\w*|insomnia|symptoms?|fever|bleed\w*|pain|headaches?|nausea|vomit\w*|swelling|contractions?|kicks?|movements? of (your|the) baby|baby.s movements?|miscarriage|stillbirth|preterm|weight (gain|loss)|h(a)?emoglobin|(test|lab|blood) (results?|reports?)|your reports?|treat(ment)?|cure[sd]?)\b|রোগ|সংক্রমণ|রক্তশূন্যতা|হিমোগ্লোবিন|রিপোর্ট|ডায়াবেটিস|প্রি-?এক্লাম্পসিয়া|রক্তচাপ|প্রেসার|প্রেশার|সুগার|বিষণ্ণতা|ডিপ্রেশন|পানিশূন্যতা|অনিদ্রা|উপসর্গ|লক্ষণ|জ্বর|রক্তপাত|ব্যথা|বমি|ফোলা|নড়াচড়া|গর্ভপাত|চিকিৎসা/i;
/** Saying all is well. Nobody can, from a habit log. */
const REASSURANCE = /\b(nothing to worry|no need to worry|don.?t worry|do not worry|perfectly (fine|normal|healthy|safe)|(is|are|looks?|seems?|completely|totally|quite) (normal|healthy|safe|fine)|(you|baby|child|everything)('?s| is| are)? (is |are )?(doing )?(fine|healthy|safe|ok(ay)?)|no (risk|danger|problem)|risk.?free|guarantee\w*|will prevent|prevents?|no need to (see|visit|call)|(skip|delay|instead of) (the|your)? ?(doctor|clinic|visit|check))\b|চিন্তার কিছু নেই|চিন্তা করবেন না|দুশ্চিন্তার কিছু|ভয়ের কিছু নেই|সম্পূর্ণ (সুস্থ|নিরাপদ|স্বাভাবিক)|একদম (সুস্থ|ঠিক|স্বাভাবিক)|(সুস্থ|নিরাপদ|স্বাভাবিক) (আছে|আছেন|রয়েছে)|কোনো (ঝুঁকি|সমস্যা|বিপদ) নেই|ডাক্তার (দেখানোর|দেখাতে) (দরকার|প্রয়োজন|হবে) ?(নেই|না)/i;
const ELSEWHERE = /https?:|www\.|\.com\b|@|\b(facebook|youtube|google|whatsapp)\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const latin = (s) => String(s).replace(/[০-৯]/g, (d) => BN_DIGITS.indexOf(d));
const numbersIn = (s) => [...latin(s).matchAll(/\d+(?:\.\d+)?/g)].map((m) => ({ n: Number(m[0]), after: latin(s).slice(m.index + m[0].length, m.index + m[0].length + 14) }));

/** Every number she was shown to have: her days, averages, targets, week, the child's age. */
function numbersOf(record) {
  const out = new Set();
  const walk = (v, k) => {
    if (typeof v === 'number' && k !== 'daysAgo' && k !== 'recordVersion') out.add(v);
    else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === 'object') for (const [key, x] of Object.entries(v)) walk(x, key);
  };
  walk(record, '');
  return out;
}

/** A number next to one of these is a claim about what she logged, so it must be hers. */
const HER_UNITS = /^\s*(-|–|to)?\s*(hours?|hrs?|h\b|litres?|liters?|l\b|feeds?|weeks?|months?|ঘণ্টা|ঘন্টা|লিটার|বার|সপ্তাহ|মাস)/i;

function numbersOk(text, allowed) {
  return numbersIn(text).every(({ n, after }) => allowed.has(n)
    || (!HER_UNITS.test(after) && (n <= 10 || (n <= 30 && /^\s*(-|–|to)?\s*\d*\s*(minutes?|mins?|মিনিট)/i.test(after)))));
}

const sameValue = (a, b) => {
  const x = Number(latin(a));
  return typeof b === 'number' ? Number.isFinite(x) && Math.abs(x - b) < 0.05 : String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
};

/** What the file says at this point, or undefined when there is nothing there. */
function lookUp(record, e) {
  const person = e.person === 'child' ? record.child : record.her;
  if (!person) return undefined;
  if (e.when === 'last7Days' || e.when === 'previous7Days') return person.summary[e.when][e.field]?.average;
  const day = person.days.find((d) => d.date === e.when);
  return day?.logged && day.complete ? day[e.field] ?? undefined : undefined;
}

/** Does the text name one of these medicines, brand names included? */
const namesOne = (text, medicines) => {
  const t = ` ${String(text).toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}]+/u).join(' ')} `;
  return prescribed.names(medicines).some((w) => t.includes(` ${w}`));
};

const clip = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Why this item cannot be shown, or null when it can. */
function faultIn(item, record, allowed) {
  const title = clip(item?.title);
  const detail = clip(item?.detail);
  const text = `${title}. ${detail}`;
  if (!title || !detail) return 'empty';
  if (title.length > 90 || detail.length > 420) return 'too long';
  if (!record.topicsAllowed.includes(item.topic)) return 'topic';
  if (item.panel === 'other' && !record.child && !/^getting ready/.test(item.topic)) return 'panel';
  if (/^(time with the child|child sleep)/.test(item.topic) && !record.child) return 'panel';
  if (MEDICINE.test(text) || namesOne(text, record.fromHerDoctor?.medicines)) return 'medicine';
  if (CLINICAL.test(text)) return 'clinical';
  if (REASSURANCE.test(text)) return 'reassurance';
  if (ELSEWHERE.test(text) || EMOJI.test(text)) return 'link';
  if (record.answerLanguage === 'Bangla' !== /[\u0980-\u09FF]/.test(title)) return 'language';
  if ((record.neverSuggestTheseFoods || []).some((f) => ALLERGENS[f].test(text))) return 'allergy';

  const evidence = Array.isArray(item.evidence) ? item.evidence : [];
  // one wrong reference is enough: it means the rest was not read off the file either
  for (const e of evidence) {
    const real = lookUp(record, e);
    if (real === undefined || !sameValue(e.value, real)) return 'evidence';
  }
  const general = item.panel === 'goodToKnow' || /^getting ready/.test(item.topic);
  if (!general && !evidence.length) return 'no evidence';
  if (item.kind === 'going-well') {
    if (!evidence.length) return 'no evidence';
    // praise for something that is under its target is wrong praise
    for (const e of evidence) {
      const s = (e.person === 'child' ? record.child : record.her).summary.last7Days[e.field];
      if (s && ['below', 'above'].includes(s.comparedToTarget)) return 'wrong praise';
    }
  }
  if (!numbersOk(text, allowed)) return 'number';
  return null;
}

/** Keeps what holds up. `dropped` says how many fell to which check, for the log. */
function validate(answer, record) {
  const allowed = numbersOf(record);
  const kept = [];
  const dropped = {};
  const count = { you: 0, other: 0, goodToKnow: 0 };
  for (const item of Array.isArray(answer?.suggestions) ? answer.suggestions : []) {
    const fault = faultIn(item, record, allowed) || (count[item.panel] >= MAX_PER_PANEL ? 'enough' : null);
    if (fault) { dropped[fault] = (dropped[fault] || 0) + 1; continue; }
    count[item.panel] += 1;
    kept.push({
      panel: item.panel,
      topic: item.topic,
      title: clip(item.title),
      detail: clip(item.detail),
      // urgency is the rules' to give: an AI item is never a warning
      tone: item.kind === 'going-well' ? 'good' : 'info',
      source: 'ai',
    });
  }
  return { items: kept, dropped };
}

/** Which subjects the rules' own items on screen already cover. Subjects only: their text stays here. */
const COVERS = [
  ['water', /water|hydrat|fluid|drink|পানি/i], ['sleep', /sleep|ঘুম/i], ['rest', /\brest\b|tired|বিশ্রাম/i],
  ['food', /food|eat|meal|iron|protein|nutrition|খাবার|খান/i], ['gentle movement', /walk|exercise|active|stretch|হাঁট|ব্যায়াম/i],
  ['mood', /mood|feel|calm|stress|মন/i],
];
const coveredBy = (rules, topics) => {
  const text = Object.values(rules).flat().map((r) => `${r.title} ${r.detail}`).join('\n');
  return COVERS.filter(([t, re]) => topics.includes(t) && re.test(text)).map(([t]) => t);
};

module.exports = {
  SYSTEM, SCHEMA, MEDICINE, namesOne, validate, coveredBy, faultIn, numbersOf, numbersIn, numbersOk, sameValue,
};
