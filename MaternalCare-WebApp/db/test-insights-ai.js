/**
 * Tests for the dashboard's suggestion pipeline — no database, no network.
 *
 *   npm run insights:test
 *
 * rules → MedGemma → validate → merge → answer. The models' database reads
 * and `fetch` are replaced with fakes, so this checks what is sent out,
 * what is kept from the answers, that nothing is said twice, and when the
 * services are called at all.
 */
// db.js refuses to load without a URL; nothing here ever connects
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test@127.0.0.1:1/none';
process.env.MEDGEMMA_API_URL = 'http://medgemma.test/v1/chat/completions';
process.env.MEDGEMMA_API_KEY = 'test-key';
process.env.MEDGEMMA_MODEL = 'medgemma-test';
process.env.INSIGHTS_AI_MIN_INTERVAL_MS = '60000';
// Infermedica starts switched off: MedGemma has to do everything on its own
delete process.env.INFERMEDICA_APP_ID;
delete process.env.INFERMEDICA_APP_KEY;

const assert = require('node:assert/strict');
const userModel = require('../models/userModel');
const dailyLogModel = require('../models/dailyLogModel');
const symptomModel = require('../models/symptomModel');
const vitalModel = require('../models/vitalModel');
const pregnancyModel = require('../models/pregnancyModel');
const childModel = require('../models/childModel');
const childLogModel = require('../models/childLogModel');
const infermedica = require('../models/ai/infermedicaClient');
const { isDuplicate } = require('../models/ai/dedupe');

/** A fresh copy of the model, so caches and the call interval start clean. */
const fresh = () => {
  delete require.cache[require.resolve('../models/insightsAiModel')];
  return require('../models/insightsAiModel');
};
let insights = fresh();

/* ------------------------------------------------------------ fakes */

const USER = {
  id: 7, name: 'Ayesha Rahman', email: 'ayesha@example.com', phone: '01700000000',
  stage: 'pregnant', age: 29, dob: '1997-03-02', conditions: 'Hypothyroidism', allergies: 'Penicillin',
  intake: { first: 'Yes', complications: ['Pre-eclampsia'] },
};
let user = { ...USER };
let water = 1.2;

userModel.find = async () => user;
userModel.language = async () => 'en';
dailyLogModel.forDate = async () => ({ waterLitres: water, kicks: 12, mood: 'Anxiety', sleepHours: 6.2 });
dailyLogModel.summary = async () => ({ days: 5, avgWaterLitres: 1.4, avgSleepHours: 6.4, commonMood: 'Anxiety' });
symptomModel.all = async () => [{ name: 'Severe headache', intensity: 'high', daysPresent: 2 }];
vitalModel.current = async () => ({ systolic: 150, diastolic: 95, sugar: null, temp_c: null, fetal_bpm: 140 });
vitalModel.alerts = async () => [{ level: 'critical', metric: 'Systolic BP', value: '150 mmHg' }];
pregnancyModel.forUser = async () => ({ week: 31, trimester: 3 });
pregnancyModel.weightGain = async () => null;
childModel.forUser = async () => ({ id: 3, ageMonths: 4, gender: 'female', feeding: 'breastfeeding' });
childLogModel.forDate = async () => ({ feeds: 5, wetNappies: 4, sleepHours: 13 });
childLogModel.summary = async () => ({ days: 3, avgFeeds: 6, avgNappies: 5, avgSleepHours: 13 });
symptomModel.forChild = async () => [];

/** What the client rendered from its rules. */
const RULES = {
  you: [
    { title: 'Blood pressure 150/95 mmHg needs attention today', detail: 'A reading this high in pregnancy can be an early sign of pre-eclampsia. Call your care team today.', tone: 'danger' },
    { title: 'Hydration on track', detail: 'Good fluid intake supports your blood volume, digestion and energy.', tone: 'good' },
  ],
  other: [
    { title: 'Movements logged today', detail: '12 movements. Keep noticing your baby’s usual pattern.', tone: 'good' },
  ],
  goodToKnow: [
    { title: 'Go to sleep on your side', detail: 'From 28 weeks, falling asleep on your side (either side) is linked to a lower stillbirth risk.', tone: 'info' },
  ],
};

let calls = [];
const REPLY = {
  you: [
    { title: 'Your history makes this reading matter', detail: 'With pre-eclampsia in a past pregnancy, your team will want to know about a raised reading early.', tone: 'danger' },
    { title: 'Keep your fluids up', detail: 'Good fluid intake supports your blood volume and energy.', tone: 'info' },
  ],
  other: [{ title: 'Movements', detail: 'See https://example.com for more.', tone: 'info' }],
  goodToKnow: [
    { title: 'Sleep on your side at night', detail: 'From 28 weeks, falling asleep on your side lowers stillbirth risk.', tone: 'info' },
    { title: 'Ask about your thyroid', detail: 'With hypothyroidism, a thyroid level check each trimester is common. Ask if yours is due.', tone: 'info' },
  ],
  symptomCheck: { title: 'Have your headache checked today', detail: 'A severe headache with a raised blood pressure late in pregnancy should be seen the same day.', tone: 'danger' },
};
let reply = () => JSON.stringify(REPLY);
let medgemmaStatus = 200;

global.fetch = async (url, init = {}) => {
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ url: String(url), headers: init.headers || {}, body });
  const ok = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
  if (String(url).startsWith('http://medgemma.test')) {
    return ok({ choices: [{ message: { content: reply() } }] }, medgemmaStatus);
  }
  if (String(url).endsWith('/parse')) {
    return ok({ mentions: [{ id: 's_1535', name: 'Headache, severe', common_name: 'Severe headache', choice_id: 'present' }] });
  }
  if (String(url).endsWith('/triage')) {
    return ok({ triage_level: 'emergency', serious: [{ id: 's_1535', common_name: 'Severe headache', is_emergency: true }] });
  }
  throw new Error(`unexpected fetch ${url}`);
};
const medgemmaCalls = () => calls.filter((c) => c.url.startsWith('http://medgemma.test'));
const titles = (list) => list.map((x) => x.title);

/* ------------------------------------------------------------ tests */

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

let first;
test('MedGemma never sees her name, email, phone or date of birth', async () => {
  calls = [];
  first = await insights.forUser(7, RULES);
  const sent = medgemmaCalls()[0];
  assert.ok(sent, 'MedGemma was called');
  const text = sent.body.messages[0].content;
  for (const secret of [USER.name, USER.email, USER.phone, USER.dob]) assert.ok(!text.includes(secret), `leaked ${secret}`);
  assert.ok(text.includes('Pre-eclampsia') && text.includes('Hypothyroidism'), 'her history is in the prompt');
  assert.ok(text.includes('"week":31'), 'her week is in the prompt');
  assert.equal(sent.headers.authorization, 'Bearer test-key');
  assert.equal(sent.body.messages.length, 1, 'one user turn, no system turn');
});

test('the rules go into the prompt as "already shown"', () => {
  const prompt = calls.find((c) => c.url.startsWith('http://medgemma.test')).body.messages[0].content;
  assert.ok(prompt.includes('Already shown to her'));
  assert.ok(prompt.includes('- Go to sleep on your side: From 28 weeks'));
  assert.ok(prompt.includes('"symptomCheck": one item'), 'without Infermedica, MedGemma is asked about her symptoms');
});

test('Infermedica off: no calls to it, status says so', () => {
  assert.equal(calls.filter((c) => /parse|triage/.test(c.url)).length, 0);
  assert.equal(first.status.infermedica, 'off');
  assert.equal(first.status.medgemma, 'ok');
});

test('rules come first and unchanged', () => {
  assert.deepEqual(first.panels.you[0], { ...RULES.you[0], source: 'rules' });
  assert.equal(first.panels.other[0].title, 'Movements logged today');
  assert.equal(first.panels.goodToKnow[0].title, 'Go to sleep on your side');
});

test('MedGemma’s symptom check sits right after the rules’ emergency, as warn', () => {
  const check = first.panels.you[1];
  assert.equal(check.title, 'Have your headache checked today');
  assert.equal(check.tone, 'warn', 'danger from the model is kept urgent as warn, not softened');
  assert.equal(check.source, 'medgemma');
});

test('repeats of the rules are dropped, new suggestions kept', () => {
  assert.ok(!titles(first.panels.you).includes('Keep your fluids up'), 'restates "Hydration on track"');
  assert.ok(!titles(first.panels.goodToKnow).includes('Sleep on your side at night'), 'restates the side-sleeping rule');
  assert.ok(titles(first.panels.you).includes('Your history makes this reading matter'));
  assert.ok(titles(first.panels.goodToKnow).includes('Ask about your thyroid'));
});

test('no item appears twice anywhere in the answer', () => {
  const all = [...first.panels.you, ...first.panels.other, ...first.panels.goodToKnow];
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      if (all[i].source === 'rules' && all[j].source === 'rules') continue; // the rules are the client's to word
      assert.ok(!isDuplicate(all[i], all[j]), `"${all[i].title}" and "${all[j].title}"`);
    }
  }
});

test('validation: links dropped, two per panel, tone never danger', () => {
  assert.equal(first.panels.other.length, 1, 'the item with a link was dropped');
  const ai = [...first.panels.you, ...first.panels.goodToKnow].filter((x) => x.source === 'medgemma');
  assert.ok(ai.every((x) => x.tone !== 'danger'));
  const v = insights._validate(JSON.stringify({ you: [1, 2, 3].map((n) => ({ title: `T${n}`, detail: 'd', tone: 'info' })) }), { stage: 'pregnant', symptoms: [] });
  assert.equal(v.you.length, 2);
});

test('unchanged facts and rules are served from cache', async () => {
  calls = [];
  const r = await insights.forUser(7, RULES);
  assert.equal(calls.length, 0);
  assert.equal(r.stale, false);
});

test('a different kick count in the rules’ text is the same question', async () => {
  calls = [];
  const rules = { ...RULES, other: [{ ...RULES.other[0], detail: '13 movements. Keep noticing your baby’s usual pattern.' }] };
  await insights.forUser(7, rules);
  assert.equal(calls.length, 0);
});

test('changed facts inside the interval: last AI items, merged with today’s rules', async () => {
  water = 2.4;
  calls = [];
  const rules = { ...RULES, you: [RULES.you[0], { title: 'Well hydrated', detail: 'Goal reached today.', tone: 'good' }] };
  const r = await insights.forUser(7, rules);
  assert.equal(medgemmaCalls().length, 0);
  assert.equal(r.stale, true);
  assert.ok(r.retryAfterSec > 0);
  assert.ok(titles(r.panels.you).includes('Well hydrated'), 'today’s rules');
  assert.ok(titles(r.panels.you).includes('Your history makes this reading matter'), 'last AI items');
  water = 1.2;
});

test('MedGemma down: rules still answered, status unavailable', async () => {
  insights = fresh();
  medgemmaStatus = 503;
  water = 0.2;
  const r = await insights.forUser(7, RULES);
  assert.equal(r.status.medgemma, 'unavailable');
  assert.deepEqual(titles(r.panels.you), titles(RULES.you));
  medgemmaStatus = 200;
  water = 1.2;
});

test('unreadable MedGemma answer: rules still answered', async () => {
  insights = fresh();
  reply = () => 'Sorry, I cannot help with that.';
  const r = await insights.forUser(7, RULES);
  assert.equal(r.status.medgemma, 'unavailable');
  assert.equal(r.panels.goodToKnow.length, 1);
  reply = () => JSON.stringify(REPLY);
});

test('Infermedica on: its triage replaces MedGemma’s symptom check', async () => {
  process.env.INFERMEDICA_APP_ID = 'app-id';
  process.env.INFERMEDICA_APP_KEY = 'app-key';
  insights = fresh();
  calls = [];
  const r = await insights.forUser(7, RULES);
  const parse = calls.find((c) => c.url.endsWith('/parse'));
  assert.deepEqual(parse.body, { text: 'I have Severe headache.', age: { value: 29 }, sex: 'female' });
  assert.equal(parse.headers['App-Id'], 'app-id');
  const prompt = medgemmaCalls()[0].body.messages[0].content;
  assert.ok(prompt.includes('"symptomCheck": null'), 'MedGemma is not asked to triage');
  assert.equal(r.panels.you[1].source, 'infermedica');
  assert.equal(r.panels.you[1].tone, 'danger');
  assert.ok(!titles(r.panels.you).includes('Have your headache checked today'));
  delete process.env.INFERMEDICA_APP_ID;
  delete process.env.INFERMEDICA_APP_KEY;
});

test('general stage: no "other" items, no kicks sent', async () => {
  insights = fresh();
  user = { ...USER, stage: 'general' };
  calls = [];
  const r = await insights.forUser(7, { you: RULES.you, goodToKnow: RULES.goodToKnow });
  assert.equal(r.panels.other.length, 0);
  assert.ok(!medgemmaCalls()[0].body.messages[0].content.includes('kicks'));
  user = { ...USER };
});

test('new mother: the baby’s logs are sent, by age not name', async () => {
  insights = fresh();
  user = { ...USER, stage: 'new-mother' };
  calls = [];
  await insights.forUser(7, RULES);
  const text = medgemmaCalls()[0].body.messages[0].content;
  assert.ok(text.includes('"ageMonths":4'));
  assert.ok(text.includes('"feeds":5'));
  user = { ...USER };
});

test('rules from the client are checked for shape', () => {
  const r = insights._cleanRules({
    you: [{ title: 'Ok', detail: 'Fine', tone: 'nonsense' }, { title: 5, detail: 'x' }, 'junk'],
    other: 'not a list',
    extra: [{ title: 'ignored', detail: 'x' }],
  });
  assert.deepEqual(r.you, [{ title: 'Ok', detail: 'Fine', tone: 'info', source: 'rules' }]);
  assert.deepEqual(r.other, []);
  assert.equal(r.extra, undefined);
});

test('duplicate check: same advice in other words, and different advice', () => {
  const a = { title: 'Hydration on track', detail: 'Good fluid intake supports your blood volume, digestion and energy.' };
  assert.ok(isDuplicate(a, { title: 'Keep your fluids up', detail: 'Good fluid intake supports your blood volume and energy.' }));
  assert.ok(isDuplicate({ title: 'Start folic acid now', detail: 'x' }, { title: 'Folic acid: start now', detail: 'y' }));
  assert.ok(!isDuplicate(a, { title: 'Ask about your thyroid', detail: 'A thyroid check each trimester is common.' }));
  assert.ok(!isDuplicate({ title: 'Iron demand is at its peak', detail: 'Ask for a haemoglobin check.' },
    { title: 'Iron-rich foods', detail: 'Lentils, leafy greens and eggs, with vitamin C.' }));
});

test('Infermedica skips minors and unknown ages', async () => {
  process.env.INFERMEDICA_APP_ID = 'app-id';
  process.env.INFERMEDICA_APP_KEY = 'app-key';
  assert.equal(await infermedica.triage({ ageYears: 16, symptomNames: ['Fever'] }), null);
  assert.equal(await infermedica.triage({ ageYears: null, symptomNames: ['Fever'] }), null);
  delete process.env.INFERMEDICA_APP_ID;
  delete process.env.INFERMEDICA_APP_KEY;
});

test('thinking text and code fences are stripped before parsing', () => {
  const raw = '<think>{not json}</think>```json\n{"you":[{"title":"A","detail":"B","tone":"good"}]}\n```';
  const v = insights._validate(raw, { stage: 'pregnant', symptoms: [] });
  assert.equal(v.you[0].title, 'A');
});

(async () => {
  console.log('\n  Suggestion pipeline: rules → MedGemma → validate → merge\n');
  for (const [name, fn] of tests) {
    try { await fn(); passed += 1; console.log(`  ✓ ${name}`); } catch (err) {
      console.error(`  ✗ ${name}\n    ${err.message}`); process.exitCode = 1;
    }
  }
  console.log(`\n  ${passed} passed${process.exitCode ? ', some FAILED' : ''}\n`);
  process.exit(process.exitCode || 0);
})();
