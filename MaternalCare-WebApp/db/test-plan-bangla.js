/**
 * The vaccine and exercise plans, and what may cause a sign, in Bangla: no
 * sentence may stay in English.
 *
 * Every rule that can fire is made to, over many different mothers, and each
 * sentence that comes out must be in the tables under models/i18n. A changed or
 * new English sentence fails here until its Bangla is written.
 *
 *   npm run plans:bangla
 */
process.env.DATABASE_URL ||= 'postgres://nobody@127.0.0.1:1/none';
const vaccine = require('../models/vaccinePlanModel');
const exercise = require('../models/exercisePlanModel');
const { MOTHER, CHILD, QUESTIONS: VQ } = require('../models/data/vaccineCatalog');
const { QUESTIONS: XQ } = require('../models/data/exerciseCatalog');
const vaxBn = require('../models/i18n/vaccines');
const exBn = require('../models/i18n/exercise');
const clinical = require('../clinical/index.mjs');

const TODAY = '2026-12-11';
const ago = (days) => {
  const d = new Date(`${TODAY}T00:00:00`);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// the same mothers every run
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (list) => list[Math.floor(rnd() * list.length)];
const maybe = (p, f) => (rnd() < p ? f() : undefined);

/** Abbreviations, units and names printed the same in both languages. */
const SAME = new Set(('tdap tt td mmr bcg dpt hepb hib opv ipv fipv pcv mr tcv hpv covid epi who hbig hiv bmi bpm mmhg mg dl c '
  + 'opv1 opv2 opv3 fipv1 fipv2 tt1 tt2 tt3 tt4 tt5 zara kg').split(' '));
const english = (text) => (String(text).match(/[A-Za-z][A-Za-z0-9]+/g) || []).filter((w) => !SAME.has(w.toLowerCase()));

const left = new Map();
let sentences = 0;
/** Walks the plan beside its English and checks every string that is read. */
const READ = new Set(['shown', 'protects', 'detail', 'caution', 'reason', 'schedule', 'age', 'text', 'hint', 'benefit',
  'steps', 'reasons', 'cautions', 'ceilingLabel', 'ceilingWhy', 'title', 'why', 'factors']);
function check(node, key, where) {
  if (typeof node === 'string') {
    if (!READ.has(key) && !(key === 'label' && where.includes('questions'))) return;
    sentences += 1;
    if (english(node).length) left.set(node, where);
  } else if (Array.isArray(node)) node.forEach((n) => check(n, key, where));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) check(v, k, `${where}.${k}`);
}

const answersFrom = (questions) => Object.fromEntries(questions
  .map((q) => [q.id, maybe(0.6, () => pick(q.options)[0])]).filter(([, v]) => v !== undefined));

/* ---------------------------------------------------------- vaccines */
const vNames = ['Tdap', 'TT', 'Influenza', 'COVID-19', 'MMR', 'Varicella', 'Hepatitis B'];
const cNames = ['BCG', 'Pentavalent', 'OPV', 'PCV', 'MR', 'Typhoid (TCV)', 'HPV', 'Vitamin A', 'Hepatitis B birth dose'];
for (let i = 0; i < 3000; i += 1) {
  const stage = pick(['pregnant', 'planning', 'new-mother', 'loss', 'parent', 'general']);
  const children = ['new-mother', 'parent'].includes(stage)
    ? [{ id: 1, name: 'Zara', gender: pick(['female', 'male']), dob: ago(pick([0, 3, 7, 20, 60, 90, 130, 200, 290, 400, 480, 700, 1500, 3400, 3700, 4500])) }] : [];
  const row = (subject, name) => ({
    subject, name, child_id: subject === 'child' ? 1 : null, status: 'done', completed_on: ago(Math.floor(rnd() * 500)), due_date: TODAY,
  });
  const records = [
    ...vNames.flatMap((n) => Array.from({ length: maybe(0.25, () => pick([1, 1, 2, 3])) || 0 }, () => row('mother', n))),
    ...(children.length ? cNames.flatMap((n) => Array.from({ length: maybe(0.3, () => pick([1, 2, 3])) || 0 }, () => row('child', n))) : []),
  ];
  const decisions = maybe(0.3, () => {
    const child = children.length && rnd() < 0.5;
    return [{
      vaccine_id: pick(Object.keys(child ? CHILD : MOTHER)), child_id: child ? 1 : null, decision: pick(vaccine.DECISIONS), note: null, until: maybe(0.6, () => '2027-03-01'),
    }];
  }) || [];
  const answers = { ...answersFrom(VQ), ...maybe(0.4, () => ({ baby_vax: 'Yes', child_vax: 'Yes' })) };
  const plan = vaccine.evaluate({
    today: TODAY, stage, lmp: maybe(0.85, () => ago(Math.floor(rnd() * 294))) || null, children, answers, records, decisions,
    conditions: maybe(0.4, () => pick(['Hepatitis B', 'HIV', 'Cancer', 'Asthma'])) || '',
  });
  check(vaxBn.inBangla(plan), '', 'vaccine');
}

/* ---------------------------------------------------------- exercise */
const SIGNS = [...clinical.MOTHER_COMMON, 'Vomiting', 'Bleeding', 'Low mood', 'Poor sleep', 'Dizziness', 'Constipation', 'Swelling', 'Headache', 'Cramps', 'Back ache', 'Fatigue', 'Nausea', 'Heartburn', 'Anxiety']
  .map((s) => (typeof s === 'string' ? s : s.label || s.name));
const conditions = clinical.CONDITIONS.map((c) => c.en);
for (let i = 0; i < 6000; i += 1) {
  const stage = pick(['pregnant', 'planning', 'new-mother', 'loss', 'parent', 'general']);
  const on = ago(pick([0, 3, 30]));
  const vitals = {};
  const set = (cols) => Object.entries(cols).forEach(([k, v]) => { vitals[k] = v; vitals[`${k}_on`] = on; });
  maybe(0.6, () => { const [s, d] = pick([[72, 40], [86, 56], [95, 60], [118, 76], [134, 86], [146, 94], [172, 114]]); set({ systolic: s, diastolic: d }); });
  maybe(0.3, () => set({ temp_c: pick([33.5, 35.2, 36.8, 37.7, 38.6, 40.4]) }));
  maybe(0.3, () => set({ heart_bpm: pick([38, 70, 108, 118, 145]) }));
  maybe(0.3, () => set({ fetal_bpm: pick([90, 140, 172, 190]) }));
  maybe(0.5, () => set({ sugar: pick([40, 62, 88, 104, 150, 230, 420]) }));
  maybe(0.5, () => set({ weight_kg: pick([40, 58, 72, 92, 125]) }));
  const intake = {
    ...answersFrom(XQ),
    ...maybe(0.5, () => ({
      past_complications: pick([['Miscarriage'], ['Preterm birth'], ['Pre-eclampsia'], ['Gestational diabetes'], ['Stillbirth']]),
      complications: pick([['Miscarriage'], ['Preterm birth'], ['Pre-eclampsia'], ['Gestational diabetes']]),
      multiples: pick(['Twins', 'Triplets or more', 'No']), under_care: pick(['Yes', 'Not yet']), mood: pick(['Often', 'Sometimes']),
    })),
  };
  const plan = exercise.evaluate({
    today: TODAY, stage, lang: 'bn', intake, vitals,
    age: pick([null, 14, 17, 26, 38]),
    lmp: maybe(0.8, () => ago(Math.floor(rnd() * 294))) || null,
    heightCm: maybe(0.7, () => 158) || null, preWeightKg: pick([null, 42, 55, 68, 80, 108]), weightKg: 60,
    children: ['new-mother', 'parent'].includes(stage) ? [{ id: '1', dob: ago(pick([4, 9, 20, 40, 50, 70, 100, 500, 2000])) }] : [],
    conditions: maybe(0.45, () => pick(conditions)) || '',
    symptoms: Array.from({ length: pick([0, 0, 1, 2]) }, () => ({ name: pick(SIGNS), intensity: pick(['mild', 'mid', 'high', 'severe']), created_at: TODAY, date: TODAY, days: 1 })),
    logs: maybe(0.4, () => [0, 1, 2].map((d) => ({ date: ago(d), mood: pick(['Stress', 'Sad', 'Happy']), sleep_hours: pick([4.5, 5, 8]) }))) || [],
  });
  check(exBn.inBangla(plan), '', 'exercise');
}

/* ------------------------------------------- the sentences in the code */
// a rule the sweep never reaches is still in the source; its plain sentences are looked up directly
const fs = require('node:fs');
const path = require('node:path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'models', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
for (const [file, { say, BN }] of [['vaccinePlanModel.js', vaxBn], ['data/vaccineCatalog.js', vaxBn], ['exercisePlanModel.js', exBn], ['data/exerciseCatalog.js', exBn]]) {
  const keys = Object.keys(BN);
  for (const m of src(file).matchAll(/'((?:[^'\\\n]|\\.)*)'|"([^"\n]*)"/g)) {
    const text = (m[1] ?? m[2]).replace(/\\'/g, "'").trim();
    if (!/^[A-Z“].* .*[.?]$/.test(text) || /\$\d|SELECT|FROM /.test(text)) continue;
    sentences += 1;
    // half of a longer sentence is in the table with its other half
    if (english(say(text)).length && !keys.some((k) => k.includes(text))) left.set(text, file);
  }
}

/* ----------------------------------- what may cause a sign, what helps */
async function causes() {
  const { CAUSES_BN } = await import('../clinical/causes.bn.mjs');
  for (const who of ['mother', 'child']) {
    for (const s of clinical.allSigns(who)) {
      for (const line of [...s.causes, ...s.relief, ...Object.values(s.causesByStage || {}).flat()]) {
        sentences += 1;
        if (!CAUSES_BN[line]) left.set(line, `clinical ${s.id}`);
      }
    }
  }
}

causes().then(() => {
if (left.size) {
  console.error(`\n  ✗ ${left.size} sentences still in English:\n`);
  for (const [text, where] of [...left].slice(0, 80)) console.error(`    [${where}] ${text}`);
  process.exitCode = 1;
} else console.log(`\n  ✓ Plans and causes are in Bangla: ${sentences} sentences read, none in English\n`);
});
