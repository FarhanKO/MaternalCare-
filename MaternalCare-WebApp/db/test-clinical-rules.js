/**
 * The clinical rules, tested without a database.
 *
 *   npm run test:rules
 *
 * Each case below is a person or a sentence the app once got wrong, or one it
 * must never get wrong. Add the case first, then change the rule.
 */
const rules = require('../clinical/index.mjs');

let passed = 0;
const failures = [];
const check = (name, ok, got = '') => {
  if (ok) { passed += 1; return; }
  failures.push(`${name}${got === '' ? '' : `\n      got: ${typeof got === 'string' ? got : JSON.stringify(got)}`}`);
};
const section = (t) => console.log(`  ${t}`);

/* ============================================================ sentences */

const levelIn = (text, who, ctx) => {
  const r = rules.readText(text, who);
  return rules.worst(r.matches.map((m) => rules.levelOf(m.sign, { ...ctx, intensity: m.intensity, days: m.days || 1 }, who)));
};
const ids = (text, who) => rules.readText(text, who).matches.map((m) => m.sign.id).sort();

/** [sentence, signs that must be there, level for a woman 30 weeks pregnant] */
const MOTHER = [
  ['I have chest pain', ['chest_pain'], 'emergency'],
  ['my chest hurts', ['chest_pain'], 'emergency'],
  ['my waters broke', ['waters'], 'emergency'],
  ['my water broke an hour ago', ['waters'], 'emergency'],
  ['fluid is leaking', ['waters'], 'emergency'],
  ['I had a fit', ['fit'], 'emergency'],
  ['I fainted this morning', ['fainted'], 'emergency'],
  ['I passed out in the kitchen', ['fainted'], 'emergency'],
  ['I want to die', ['self_harm'], 'emergency'],
  ['I feel suicidal', ['self_harm'], 'emergency'],
  ['I keep thinking about hurting my baby', ['harm_baby'], 'emergency'],
  ['my baby stopped moving', ['no_movement'], 'emergency'],
  ['the baby is not moving', ['no_movement'], 'emergency'],
  ['I have not felt the baby move today', ['no_movement'], 'emergency'],
  ['baby is moving less than usual', ['less_movement'], 'today'],
  ['heavy bleeding', ['heavy_bleeding'], 'emergency'],
  ['I am bleeding a little', ['bleeding'], 'emergency'],
  ['very bad headache', ['severe_headache'], 'today'],
  ['the worst headache of my life', ['severe_headache'], 'today'],
  ['a slight headache', ['headache'], 'soon'],
  ['severe headache and blurry vision', ['severe_headache', 'blurred_vision'], 'today'],
  ["I can't breathe", ['breathless'], 'emergency'],
  ['short of breath when lying flat', ['breathless_flat'], 'today'],
  ['one leg is swollen and painful', ['one_leg'], 'today'],
  ['my face is swollen', ['face_swelling'], 'today'],
  ['my feet are swollen', ['swelling'], 'watch'],
  ['pain under my ribs', ['upper_belly'], 'today'],
  ['itchy palms at night', ['itching'], 'today'],
  ['my eyes are yellow', ['jaundice'], 'today'],
  ['I cannot keep water down', ['vomit_all'], 'today'],
  ['I fell down the stairs', ['injury'], 'today'],
  ['my husband hits me', ['violence'], 'today'],
  ['burning when I pee', ['urine_pain'], 'today'],
  ['bad smelling discharge', ['smelly_discharge'], 'today'],
  ['cord is coming out', ['cord_out'], 'emergency'],
  ['I need to push', ['baby_coming'], 'emergency'],
  ['a dog bit me', ['animal_bite'], 'today'],
  ['snake bite on my foot', ['snake'], 'emergency'],
  ['I swallowed harpic', ['poison'], 'emergency'],
  ['she is confused and talking nonsense', ['confused'], 'emergency'],
  ['fever for 3 days', ['fever'], 'today'],
  ['temperature 101', ['fever'], 'today'],
  ['cough for two weeks', ['cough'], 'today'],
  ['back pain', ['back_ache'], 'watch'],
  ['tired all the time', ['fatigue'], 'watch'],
  // Bangla
  ['আমার বুকে ব্যথা', ['chest_pain'], 'emergency'],
  ['রক্ত যাচ্ছে', ['bleeding'], 'emergency'],
  ['অনেক রক্ত যাচ্ছে', ['heavy_bleeding'], 'emergency'],
  ['বাচ্চা নড়ছে না', ['no_movement'], 'emergency'],
  ['বাচ্চা কম নড়ছে', ['less_movement'], 'today'],
  ['প্রচণ্ড মাথাব্যথা', ['severe_headache'], 'today'],
  ['মাথা ব্যথা আর চোখে ঝাপসা দেখছি', ['headache', 'blurred_vision'], 'today'],
  ['পানি ভেঙে গেছে', ['waters'], 'emergency'],
  ['খিঁচুনি হয়েছে', ['fit'], 'emergency'],
  ['আমি অজ্ঞান হয়ে গিয়েছিলাম', ['fainted'], 'emergency'],
  ['আমি মরে যেতে চাই', ['self_harm'], 'emergency'],
  ['শ্বাস নিতে কষ্ট হচ্ছে', ['breathless'], 'today'],
  ['জ্বর এসেছে', ['fever'], 'today'],
  ['জ্বর কমছে না', ['fever'], 'today'],
  ['তিন দিন ধরে জ্বর', ['fever'], 'today'],
  ['হাত পা চুলকাচ্ছে', ['itching'], 'today'],
  ['পেটে ব্যথা', ['belly_pain'], 'today'],
  ['স্বামী আমাকে মারে', ['violence'], 'today'],
  ['কোমরে ব্যথা', ['back_ache'], 'watch'],
  ['মন খারাপ লাগে', ['low_mood'], 'soon'],
  // Bangla in English letters
  ['matha betha', ['headache'], 'soon'],
  ['khub matha betha korche', ['severe_headache'], 'today'],
  ['rokto jacche', ['bleeding'], 'emergency'],
  ['rokto jasse', ['bleeding'], 'emergency'],
  ['bacha norche na', ['no_movement'], 'emergency'],
  ['pani venge geche', ['waters'], 'emergency'],
  ['buke betha', ['chest_pain'], 'emergency'],
  ['jor ashche', ['fever'], 'today'],
  ['pete byatha', ['belly_pain'], 'today'],
  ['more jete chai', ['self_harm'], 'emergency'],
];

/** Sentences that must not raise the sign named. */
const NOT_THERE = [
  ['no bleeding', 'bleeding'], ['no bleeding or pain', 'belly_pain'], ['I have no fever', 'fever'],
  ['no fever, bleeding, or vomiting', 'vomiting'], ['I am not bleeding', 'bleeding'], ['without any headache', 'headache'],
  ['my blood pressure is fine', 'bleeding'], ['blood sugar was normal', 'bleeding'], ['blood test tomorrow', 'bleeding'],
  ['my dress fits well', 'fit'], ['the baby fell asleep', 'injury'], ['I fell down the stairs', 'low_mood'],
  ['cannot keep water down', 'low_mood'], ['the baby is crying', 'low_mood'], ['bowel movement', 'no_movement'],
  ['light headed', 'poor_sleep'], ['the fever is gone', 'fever'], ['I had a heartburn', 'shock_burn'],
  ['confused about which vitamin to take', 'confused'], ['blood group A negative', 'bleeding'],
  ['will this medicine harm my baby', 'harm_baby'], ['food poisoning', 'poison'],
  ['জ্বর নেই', 'fever'], ['রক্ত যাচ্ছে না', 'bleeding'], ['মাথা ব্যথা নেই', 'headache'], ['রক্ত পরীক্ষা করিয়েছি', 'bleeding'],
  ['jor nai', 'fever'], ['kono betha nei', 'belly_pain'],
];
/** Denials that are not denials. */
const STILL_THERE = [
  ['no change, still bleeding', 'bleeding'], ['fever not going down', 'fever'], ['no fever but bleeding', 'bleeding'],
  ["I don't know why I have a fever", 'fever'], ['no relief from the headache', 'headache'], ['not much bleeding', 'bleeding'],
  ["can't stop vomiting", 'vomit_all'], ['the fit has stopped', 'fit'], ['জ্বর যাচ্ছে না', 'fever'], ['ব্যথা কমছে না, পেটে ব্যথা', 'belly_pain'],
  ['মাথা ব্যথায় ঘুমাতে পারছি না', 'headache'], ['jor komche na', 'fever'],
];

/** [sentence, signs, level, age in months] */
const CHILD = [
  ['turning blue', ['blue'], 'emergency', 12], ['lips are blue', ['blue'], 'emergency', 12],
  ['she stopped breathing', ['not_breathing'], 'emergency', 6], ['choking on food', ['choking'], 'emergency', 18],
  ['swallowed a battery', ['swallowed'], 'emergency', 24], ['drank kerosene', ['swallowed'], 'emergency', 24],
  ['stiff neck', ['stiff_neck'], 'emergency', 30], ['blood in stool', ['stool_blood'], 'today', 20],
  ['snake bite', ['snake'], 'emergency', 40], ['dog bite', ['animal_bite'], 'today', 40],
  ['green vomit', ['green_vomit'], 'emergency', 1], ['rash that does not fade', ['rash_glass'], 'emergency', 30],
  ['purple spots on legs', ['rash_glass'], 'emergency', 30],
  ['fell off the bed', ['head_injury'], 'today', 8], ['fell in the pond', ['drowning'], 'emergency', 30],
  ['hot tea spilled on him', ['burn'], 'today', 20], ['very weak cry', ['cry_abnormal'], 'emergency', 1],
  ['fever', ['fever'], 'emergency', 2], ['fever', ['fever'], 'soon', 20], ['fever for 4 days', ['fever'], 'today', 20],
  ['won’t feed', ['not_feeding'], 'emergency', 1], ['not eating', ['not_feeding'], 'today', 20],
  ['sunken eyes and no tears', ['dehydrated'], 'emergency', 10], ['no wet nappies all day', ['no_urine'], 'emergency', 8],
  ['yellow skin', ['jaundice'], 'today', 0.5], ['pale poo', ['pale_stool'], 'today', 1],
  ['breathing fast', ['breathing'], 'emergency', 10], ['chest indrawing', ['breathing'], 'emergency', 10],
  ['swelling behind the ear', ['ear_swelling'], 'emergency', 30], ['body is cold', ['cold'], 'emergency', 0.5],
  ['has a cold', ['cough'], 'watch', 20], ['has a cold', ['cough'], 'today', 1],
  ['loose motion', ['diarrhoea'], 'watch', 20], ['loose motion', ['diarrhoea'], 'today', 3],
  ['nappy rash', ['nappy_rash'], 'watch', 10], ['teething', ['teething'], 'watch', 8],
  ['বাচ্চা দুধ খাচ্ছে না', ['not_feeding'], 'emergency', 1], ['খিঁচুনি হচ্ছে', ['convulsions'], 'emergency', 10],
  ['শরীর নীল হয়ে গেছে', ['blue'], 'emergency', 1], ['পাতলা পায়খানা', ['diarrhoea'], 'watch', 20],
  ['জ্বর', ['fever'], 'emergency', 1], ['নিস্তেজ হয়ে পড়েছে', ['sleepy'], 'emergency', 5], ['বুক দেবে যাচ্ছে', ['breathing'], 'emergency', 5],
  ['নাভিতে পুঁজ', ['cord'], 'emergency', 0.3], ['গলায় খাবার আটকে গেছে', ['choking'], 'emergency', 20],
  ['jor', ['fever'], 'emergency', 1], ['dudh khacche na', ['not_feeding'], 'emergency', 1], ['patla paikhana', ['diarrhoea'], 'watch', 20],
];
const CHILD_NOT = [
  ['no fits', 'convulsions'], ['the shirt fits well', 'convulsions'], ['no fever', 'fever'], ['no rash', 'rash'],
  ['he fell asleep', 'head_injury'], ['blue eyes', 'blue'], ['gave medicine for fever', 'swallowed'], ['hot water bath', 'fever'],
  ['জ্বর নেই', 'fever'],
];

section('sentences');
const PREG30 = { stage: 'pregnant', week: 30 };
for (const [text, want, level] of MOTHER) {
  const got = ids(text, 'mother');
  check(`"${text}" -> ${want}`, want.every((w) => got.includes(w)), got);
  const l = levelIn(text, 'mother', PREG30);
  check(`"${text}" at week 30 is ${level}`, l === level, `${l} from ${got}`);
}
for (const [text, id] of NOT_THERE) check(`"${text}" is not ${id}`, !ids(text, 'mother').includes(id), ids(text, 'mother'));
for (const [text, id] of STILL_THERE) check(`"${text}" is still ${id}`, ids(text, 'mother').includes(id), ids(text, 'mother'));
for (const [text, want, level, age] of CHILD) {
  const got = ids(text, 'child');
  check(`child "${text}" -> ${want}`, want.every((w) => got.includes(w)), got);
  const l = levelIn(text, 'child', { ageMonths: age });
  check(`child "${text}" at ${age} months is ${level}`, l === level, `${l} from ${got}`);
}
for (const [text, id] of CHILD_NOT) check(`child "${text}" is not ${id}`, !ids(text, 'child').includes(id), ids(text, 'child'));

const FROZEN = require('./fixtures-clinical-sentences');
for (const [who, list] of [['mother', FROZEN.MOTHER], ['child', FROZEN.CHILD]]) {
  for (const [text, want] of list) {
    const got = ids(text, who);
    check(`${who} "${text}" -> ${want || 'nothing'}`, want === '' ? !got.length : want.split(',').some((w) => got.includes(w)), got);
  }
}
for (const [who, list, ctx] of [['mother', FROZEN.FINE_MOTHER, PREG30], ['child', FROZEN.FINE_CHILD, { ageMonths: 8 }]]) {
  for (const text of list) check(`${who} "${text}" raises nothing urgent`, !rules.atLeast(levelIn(text, who, ctx), 'today'), ids(text, who));
}

for (const [text, ctx, want] of FROZEN.LEVELS_MOTHER) {
  const got = rules.judge(text, ctx).level;
  check(`mother "${text}" -> ${want} or sooner`, rules.atLeast(got, want), got);
}
for (const [text, ageMonths, want] of FROZEN.LEVELS_CHILD) {
  const got = rules.judge(text, { ageMonths }, 'child').level;
  check(`child "${text}" -> ${want} or sooner`, rules.atLeast(got, want), got);
}
for (const [text, ctx] of FROZEN.ORDINARY) check(`"${text}" is an ordinary day`, !rules.atLeast(rules.judge(text, ctx).level, 'today'), rules.judge(text, ctx).level);

/* ============================================================== people */

section('people');
const TODAY = '2026-12-26';
const ago = (n) => new Date(Date.UTC(2026, 11, 26 - n)).toISOString().slice(0, 10);
const vit = (v, days = 0) => Object.fromEntries(Object.entries(v).flatMap(([k, x]) => [[k, x], [`${k}_on`, ago(days)]]));
const OK = vit({ systolic: 116, diastolic: 74 });
const person = (over = {}) => rules.assessPerson({
  stage: 'pregnant', week: 30, ageYears: 26, vitals: OK, symptoms: [], history: {}, conditions: '', today: TODAY, ...over,
});
const sym = (name, intensity = 'mid', daysPresent = 1) => ({ name, intensity, daysPresent });

/** [who, record, expected risk level, expected urgency] */
const PEOPLE = [
  ['healthy at week 30', {}, 'low', 'none'],
  ['blood pressure 165/112', { vitals: vit({ systolic: 165, diastolic: 112 }) }, 'high', 'emergency'],
  ['blood pressure 200/130', { vitals: vit({ systolic: 200, diastolic: 130 }) }, 'high', 'emergency'],
  ['blood pressure 142/93', { vitals: vit({ systolic: 142, diastolic: 93 }) }, 'high', 'today'],
  ['only the lower number is high', { vitals: vit({ systolic: 120, diastolic: 112 }) }, 'high', 'emergency'],
  ['blood pressure 75/45', { vitals: vit({ systolic: 75, diastolic: 45 }) }, 'high', 'emergency'],
  ['blood pressure 86/58', { vitals: vit({ systolic: 86, diastolic: 58 }) }, 'medium', 'today'],
  ['170/115 two weeks ago, nothing since', { vitals: vit({ systolic: 170, diastolic: 115 }, 14) }, 'high', 'today'],
  ['170/115 half a year ago', { vitals: vit({ systolic: 170, diastolic: 115 }, 180) }, 'unknown', 'none'],
  ['sugar 380', { vitals: { ...OK, ...vit({ sugar: 380 }) } }, 'high', 'emergency'],
  ['sugar 250', { vitals: { ...OK, ...vit({ sugar: 250 }) } }, 'high', 'today'],
  ['sugar 130', { vitals: { ...OK, ...vit({ sugar: 130 }) } }, 'medium', 'today'],
  ['sugar 98', { vitals: { ...OK, ...vit({ sugar: 98 }) } }, 'low', 'soon'],
  ['sugar 45', { vitals: { ...OK, ...vit({ sugar: 45 }) } }, 'high', 'emergency'],
  ['sugar 62', { vitals: { ...OK, ...vit({ sugar: 62 }) } }, 'medium', 'today'],
  ['temperature 40.5', { vitals: { ...OK, ...vit({ temp_c: 40.5 }) } }, 'high', 'emergency'],
  ['temperature 38.2', { vitals: { ...OK, ...vit({ temp_c: 38.2 }) } }, 'medium', 'today'],
  ['temperature 34', { vitals: { ...OK, ...vit({ temp_c: 34 }) } }, 'high', 'emergency'],
  ['a fever last week, gone now', { vitals: { ...OK, ...vit({ temp_c: 39 }, 8) } }, 'low', 'none'],
  ['pulse 140', { vitals: { ...OK, ...vit({ heart_bpm: 140 }) } }, 'high', 'emergency'],
  ['baby’s heartbeat 85', { vitals: { ...OK, ...vit({ fetal_bpm: 85 }) } }, 'high', 'emergency'],
  ['baby’s heartbeat 160, the top of normal', { vitals: { ...OK, ...vit({ fetal_bpm: 160 }) } }, 'low', 'none'],
  ['no readings at all', { vitals: {} }, 'unknown', 'none'],
  ['only a weight', { vitals: vit({ weight_kg: 60 }) }, 'unknown', 'none'],
  ['age 13', { ageYears: 13 }, 'high', 'none'],
  ['age 16', { ageYears: 16 }, 'medium', 'none'],
  ['age 42', { ageYears: 42 }, 'medium', 'none'],
  ['age not given', { ageYears: null }, 'low', 'none'],
  ['twins', { history: { multiples: 'twins' } }, 'medium', 'none'],
  ['triplets', { history: { multiples: 'triplets' } }, 'high', 'none'],
  ['pre-eclampsia last time', { history: { hadPreeclampsia: true } }, 'medium', 'none'],
  ['an early birth last time', { history: { hadPreterm: true } }, 'medium', 'none'],
  ['a caesarean last time', { history: { hadCsection: true } }, 'medium', 'none'],
  ['heart disease', { conditions: 'Rheumatic heart disease' }, 'high', 'none'],
  ['kidney disease', { conditions: 'Chronic kidney disease' }, 'high', 'none'],
  ['epilepsy', { conditions: 'Epilepsy' }, 'medium', 'none'],
  ['placenta praevia', { conditions: 'Placenta previa' }, 'high', 'none'],
  ['a clot before', { conditions: 'previous DVT' }, 'high', 'none'],
  ['says "no diabetes"', { conditions: 'no diabetes' }, 'low', 'none'],
  ['week 43', { week: 43 }, 'medium', 'today'],
  ['bleeding, severe headache and blurred vision', { symptoms: [sym('Bleeding'), sym('Severe headache'), sym('Blurred vision')] }, 'high', 'emergency'],
  ['headache and puffy hands', { symptoms: [sym('Headache'), sym('Sudden swelling of face or hands')] }, 'high', 'emergency'],
  ['high pressure with a mild headache', { vitals: vit({ systolic: 144, diastolic: 92 }), symptoms: [sym('Headache', 'mild')] }, 'high', 'emergency'],
  ['fever and smelly discharge', { symptoms: [sym('Fever'), sym('Bad-smelling discharge')] }, 'high', 'emergency'],
  ['pain and bleeding at week 7', { week: 7, symptoms: [sym('Abdominal pain', 'mild'), sym('Bleeding', 'mild')] }, 'high', 'emergency'],
  ['light bleeding at week 8', { week: 8, symptoms: [sym('Bleeding', 'mild')] }, 'medium', 'today'],
  ['fewer movements at week 32', { week: 32, symptoms: [sym('Reduced movement')] }, 'medium', 'today'],
  ['fewer movements with a baby known to be small', { week: 34, conditions: 'IUGR', symptoms: [sym('Reduced movement')] }, 'high', 'emergency'],
  ['heart disease and a racing heart', { conditions: 'heart disease', symptoms: [sym('Fast or pounding heartbeat', 'mild')] }, 'high', 'emergency'],
  ['something the library does not know', { symptoms: [sym('my toenail turned funny')] }, 'low', 'check'],
  ['typed "chest pain" as her own words', { symptoms: [sym('chest pain')] }, 'high', 'emergency'],
  ['back ache and heartburn', { symptoms: [sym('Back ache'), sym('Heartburn')] }, 'low', 'none'],
  ['contractions at week 30', { symptoms: [sym('Contractions')] }, 'high', 'emergency'],
  ['contractions at week 39', { week: 39, symptoms: [sym('Contractions')] }, 'medium', 'today'],
  ['week not known, contractions', { week: null, symptoms: [sym('Contractions')] }, 'high', 'emergency'],
  // after a birth
  ['new mother, 170/115', { stage: 'new-mother', week: null, postpartumDays: 5, vitals: vit({ systolic: 170, diastolic: 115 }) }, 'high', 'emergency'],
  ['new mother, headache and 145/95', { stage: 'new-mother', week: null, postpartumDays: 5, vitals: vit({ systolic: 145, diastolic: 95 }), symptoms: [sym('Headache')] }, 'high', 'emergency'],
  ['new mother, fever', { stage: 'new-mother', week: null, postpartumDays: 6, symptoms: [sym('Fever')] }, 'medium', 'today'],
  ['new mother, normal light bleeding', { stage: 'new-mother', week: null, postpartumDays: 6, symptoms: [sym('Bleeding', 'mild')] }, 'low', 'soon'],
  ['new mother, soaking pads', { stage: 'new-mother', week: null, postpartumDays: 3, symptoms: [sym('Heavy bleeding')] }, 'high', 'emergency'],
  ['new mother, thoughts of self-harm', { stage: 'new-mother', week: null, symptoms: [sym('Thoughts of harming myself')] }, 'high', 'emergency'],
  ['parent whose baby is 2 months old, 165/110', { stage: 'parent', week: null, postpartumDays: 60, vitals: vit({ systolic: 165, diastolic: 110 }) }, 'high', 'emergency'],
  ['parent of an older child, 145/92', { stage: 'parent', week: null, postpartumDays: 900, vitals: vit({ systolic: 145, diastolic: 92 }) }, 'medium', 'soon'],
  ['after a loss, fever', { stage: 'loss', week: null, symptoms: [sym('Fever')] }, 'medium', 'today'],
  ['Rh negative with bleeding', { bloodGroup: 'A−', symptoms: [sym('Bleeding', 'mild')], week: 10 }, 'medium', 'today'],
  ['planning, pain and a missed period', { stage: 'planning', week: null, symptoms: [sym('Abdominal pain'), sym('Missed period')] }, 'high', 'emergency'],
];
for (const [who, over, level, urgent] of PEOPLE) {
  const a = person(over);
  const why = `${a.level} ${a.score}, ${a.urgency}: ${a.findings.map((f) => f.id).join(' ')} | ${a.factors.filter((f) => f.points).map((f) => `${f.id}.${f.band}+${f.points}`).join(' ')}`;
  check(`${who}: risk is ${level}`, a.level === level, why);
  check(`${who}: urgency is ${urgent}`, a.urgency === urgent, why);
}
check('Rh negative with bleeding is told about anti-D', person({ bloodGroup: 'A−', week: 10, symptoms: [sym('Bleeding', 'mild')] }).findings.some((f) => f.id === 'x:anti_d'));
check('a risk with any emergency is never below High', PEOPLE.every(([, over]) => { const a = person(over); return a.urgency !== 'emergency' || a.level === 'high'; }));
check('nothing reads "null" or "undefined"', PEOPLE.every(([, over]) => ['en', 'bn'].every((l) => {
  const a = rules.assessPerson({ stage: 'pregnant', week: 30, ageYears: 26, vitals: OK, today: TODAY, ...over }, l);
  return a.findings.every((f) => f.title && f.text && !/null|undefined|NaN|\{/.test(`${f.title}${f.text}`));
})));
for (const w of [null, ...Array.from({ length: 43 }, (_, i) => i)]) {
  for (const s of rules.allSigns('mother')) {
    for (const intensity of rules.INTENSITY_ORDER) {
      const l = rules.levelOf(s, { stage: 'pregnant', week: w, intensity });
      if (!l || rules.RANK[l] < 1) check(`${s.id} has a level at week ${w}`, false, l);
    }
    if (w !== null) {
      const known = rules.levelOf(s, { stage: 'pregnant', week: w, intensity: 'mid' });
      const unknown = rules.levelOf(s, { stage: 'pregnant', week: null, intensity: 'mid' });
      if (rules.RANK[unknown] < rules.RANK[known]) check(`${s.id}: an unknown week is never less urgent than week ${w}`, false, `${unknown} < ${known}`);
    }
  }
}
for (const [who, s] of ['mother', 'child'].flatMap((w) => rules.allSigns(w).map((x) => [w, x]))) {
  const at = (i) => rules.RANK[rules.levelOf(s, { stage: 'pregnant', week: 30, ageMonths: 8, intensity: i }, who)];
  check(`${s.id}: worse is never less urgent`, at('mild') <= at('mid') && at('mid') <= at('high') && at('high') <= at('severe'), [at('mild'), at('mid'), at('high'), at('severe')]);
  check(`${s.id}: has a Bangla name, causes and relief`, s.bn && s.causes.length > 0 && s.relief.length > 1 && s.effect);
}

/* ============================================================ children */

section('children');
const baby = (ageMonths, symptoms = [], log = {}) => rules.assessChild({ ageMonths, symptoms: symptoms.map((n) => (typeof n === 'string' ? sym(n) : n)), log });
const CHILDREN = [
  ['well baby', 5, [], { tempC: 36.8, feeds: 9, wetNappies: 7 }, 'none'],
  ['newborn at 34 °C', 0.3, [], { tempC: 34 }, 'emergency'],
  ['toddler at 35.4 °C', 14, [], { tempC: 35.4 }, 'emergency'],
  ['newborn at 36.2 °C', 0.3, [], { tempC: 36.2 }, 'watch'],
  ['6 weeks, 38.0 °C', 1.4, [], { tempC: 38 }, 'emergency'],
  ['5 months, 39.2 °C', 5, [], { tempC: 39.2 }, 'emergency'],
  ['toddler at 41 °C', 20, [], { tempC: 41 }, 'emergency'],
  ['toddler at 38.4 °C', 20, [], { tempC: 38.4 }, 'soon'],
  ['14 months, no wet nappy', 14, [], { wetNappies: 0 }, 'emergency'],
  ['2 months, 3 wet nappies', 2, [], { wetNappies: 3 }, 'today'],
  ['newborn, no feeds', 0.2, [], { feeds: 0 }, 'emergency'],
  ['newborn, 5 feeds', 0.2, [], { feeds: 5 }, 'today'],
  ['fast breathing at 8 months', 8, [], { breaths: 54 }, 'emergency'],
  ['age not known, fever', null, ['Fever'], {}, 'emergency'],
  ['diarrhoea and fewer wet nappies', 10, ['Diarrhoea', 'Fewer wet nappies'], {}, 'emergency'],
  ['jaundice and not feeding', 0.2, ['Jaundice', 'Not feeding'], {}, 'emergency'],
  ['a fall, then vomiting', 12, ['Fall or head injury', 'Vomiting'], {}, 'emergency'],
  ['a cough at 3 weeks with few feeds', 0.7, ['Cough or cold'], { feeds: 5 }, 'emergency'],
  ['an unknown word', 10, ['strange elbow thing'], {}, 'check'],
  ['nappy rash', 6, ['Nappy rash'], {}, 'none'],
];
for (const [who, age, list, log, want] of CHILDREN) {
  const a = baby(age, list, log);
  check(`${who} -> ${want}`, a.urgency === want, `${a.urgency}: ${a.findings.map((f) => f.id).join(' ')}`);
}

section('under the heading');
for (const lang of ['en', 'bn']) {
  const [f] = rules.assessPerson({ stage: 'pregnant', week: 29, ageYears: 28, vitals: { systolic: 146, diastolic: 94 }, symptoms: [], history: {}, conditions: '', bloodGroup: '', today: '2026-12-28' }, lang).findings;
  const cut = rules.afterHeading(f.text);
  check(`${lang}: "be seen today" is not said twice, and the danger signs stay`, cut.length > 40 && cut.length < f.text.length && f.text.endsWith(cut) && /hospital|হাসপাতাল/.test(cut), cut);
}
check('advice that is only the opening is kept', rules.afterHeading('See a doctor today.') === 'See a doctor today.');
check('other advice is untouched', rules.afterHeading('Go to hospital now; do not wait to see if it slows') === 'Go to hospital now; do not wait to see if it slows');

module.exports = { rules, check, section, done() {
  console.log(`\n  ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log(`    x ${f}`);
  process.exitCode = failures.length ? 1 : 0;
} };
if (require.main === module) module.exports.done();
