/**
 * The AI layer without a database or a network:
 *
 *   npm run insights:test
 *
 * which cases go to which model, what is in the file that is sent, that
 * nothing personal can be in it, and what happens to a bad answer. The limits,
 * consent and doctor's step need tables: db/test-ai-plans.js.
 */
process.env.DATABASE_URL ||= 'postgres://none:none@localhost:1/none';
process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
// a stray one must change nothing
process.env.ANTHROPIC_BASE_URL = 'https://somewhere-else.example';
process.env.ANTHROPIC_AUTH_TOKEN = 'stray-token';
const assert = require('node:assert/strict');
const clinical = require('../clinical/index.mjs');
const claude = require('../models/ai/claudeClient');
const everyday = require('../models/ai/everyday');
const infermedica = require('../models/ai/infermedicaClient');
const privacy = require('../models/ai/privacy');
const record = require('../models/ai/record');
const review = require('../models/ai/review');
const router = require('../models/ai/router');
const { isDuplicate } = require('../models/ai/dedupe');
const insights = require('../models/insightsAiModel');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const TODAY = '2026-12-27';
const ago = (n) => record.shift(TODAY, -n);
const who = privacy.asIdentity({ names: ['Ayesha Rahman', 'Zara'], exact: ['ayesha@example.com', '01712345678'], births: ['1998-03-04'] });

/** A mother as record.gather would return her. */
function mother(over = {}) {
  const stage = over.stage || 'pregnant';
  const week = stage === 'pregnant' ? 24 : undefined;
  const symptoms = (over.symptoms || []).map(([name, intensity = 'mid', daysPresent = 1]) => ({ name, intensity, daysPresent }));
  return {
    user: { id: 1 }, stage, today: TODAY, language: 'en', who, todayComplete: false, age: 28,
    pregnancy: week ? { week, trimester: 2 } : null, daysSinceBirth: null,
    conditions: over.conditions ? clinical.conditionsIn(over.conditions, { pregnant: true, stage }) : clinical.conditionsIn('', { pregnant: true, stage }),
    allergy: record.allergyFoods(over.allergies || ''), multiples: false, history: {},
    logs: over.logs || Array.from({ length: 10 }, (_, i) => ({ date: ago(i), mood: 'calm', waterLitres: 1.5, sleepHours: 6.5, kicks: 12 })),
    readings: over.readings || [], symptoms,
    symptomDays: (over.days || []).map(([d, name, intensity = 'mid', n = 1]) => ({ date: ago(d), name, intensity, day_number: n })),
    assessment: clinical.assessPerson({ stage, week, ageYears: 28, vitals: {}, symptoms, history: {}, conditions: over.conditions || '' }),
    child: null,
  };
}
const lane = (over) => router.routeAll(mother(over)).mother;

/** Stands in for the network: `answers` are Claude's replies, in turn. */
function network(...answers) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) });
    const a = answers[Math.min(calls.length, answers.length) - 1];
    if (a instanceof Error) throw a;
    const { status = 200, ...body } = a;
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return calls;
}
const says = (data, over = {}) => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn',
  content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data) }], usage: { input_tokens: 1000, output_tokens: 200 }, ...over,
});
const askHaiku = (input = { a: 1 }) => claude.ask('everyday', { system: 's', input, schema: everyday.SCHEMA, who, known: record.KNOWN });
const fails = (p, code) => assert.rejects(p, (e) => { assert.equal(claude.reason(e), code); return true; });

/* ------------------------------------------------------------- routing */

for (const [name, over, want, code] of [
  ['nothing logged', {}, 'clear'],
  ['a headache on day 1', { symptoms: [['Headache']] }, 'simple'],
  ['mild nausea for 8 days', { symptoms: [['Nausea', 'mild', 8]] }, 'simple'],
  ['heavy bleeding', { symptoms: [['Heavy bleeding', 'severe']] }, 'emergency'],
  ['I want to die', { symptoms: [['I want to die']] }, 'private'],
  ['Self harm', { symptoms: [['Self harm']] }, 'private'],
  ['a headache on day 4', { symptoms: [['Headache', 'mid', 4]] }, 'complex', 'continued'],
  ['nausea for 8 days', { symptoms: [['Nausea', 'mid', 8]] }, 'complex', 'continued'],
  ['words the rules do not know', { symptoms: [['my toes feel electric']] }, 'complex', 'unknown'],
  ['heartburn getting worse', { symptoms: [['Heartburn', 'high', 2]], days: [[1, 'Heartburn', 'mild']] }, 'complex', 'worsening'],
  ['three symptoms at once', { symptoms: [['Heartburn'], ['Back pain'], ['Constipation']] }, 'complex', 'several'],
  ['a headache with diabetes', { symptoms: [['Headache']], conditions: 'gestational diabetes' }, 'complex', 'with-condition'],
]) {
  test(`routing: ${name} → ${want}`, () => {
    const d = lane(over);
    assert.equal(d.lane, want);
    if (code) assert.ok(d.reasons.some((r) => r.code === code), JSON.stringify(d.reasons));
  });
}

test('routing: the same open case is not sent twice, a new reason is', () => {
  const d = lane({ symptoms: [['Headache', 'mid', 4]] });
  const last = { status: 'waiting', reasons: d.reasons, urgency: d.urgency, created_at: new Date().toISOString() };
  assert.equal(router.needsReview(d, last), false);
  assert.equal(router.needsReview(d, null), true);
  const more = lane({ symptoms: [['Headache', 'mid', 4], ['my toes feel electric']] });
  assert.equal(router.needsReview(more, last), true);
});

/* ------------------------------------------------------- the daily file */

test('everyday: urgent, private and after a loss → no file at all', () => {
  assert.equal(insights.prepare(mother({ symptoms: [['Heavy bleeding', 'severe']] })).why, 'urgent');
  assert.equal(insights.prepare(mother({ symptoms: [['Self harm']] })).why, 'quiet');
  assert.equal(insights.prepare(mother({ stage: 'loss' })).why, 'quiet');
  assert.equal(insights.prepare(mother({ logs: [{ date: TODAY, waterLitres: 1 }] })).why, 'few-days');
});

test('everyday: one entry for each of 14 days, in order, and gaps are said', () => {
  const { file } = insights.prepare(mother());
  assert.equal(file.her.days.length, 14);
  assert.deepEqual(file.her.days.map((d) => d.date), Array.from({ length: 14 }, (_, i) => ago(13 - i)));
  assert.equal(file.her.days[0].logged, false);
  assert.equal(file.her.days[13].complete, false);
  assert.equal(file.her.days[12].waterLitres, 1.5);
});

test('everyday: a symptom the rules handle, a reading, a condition and kicks are not in the file', () => {
  const { file } = insights.prepare(mother({
    symptoms: [['Headache']], days: [[0, 'Headache']], conditions: 'asthma', readings: [{ date: TODAY, systolic: 118, diastolic: 76 }],
  }));
  const text = JSON.stringify(file);
  assert.ok(!/headache|asthma|118|systolic|kick/i.test(text), text);
});

test('everyday: today’s next glass of water is not a new question, a finished day is', () => {
  const a = mother(); const b = mother(); const c = mother();
  b.logs[0] = { ...b.logs[0], waterLitres: 2.5 };
  c.logs[1] = { ...c.logs[1], waterLitres: 2.5 };
  const h = (f) => insights._hashOf(insights.prepare(f).file);
  assert.equal(h(a), h(b));
  assert.notEqual(h(a), h(c));
});

test('review: 30 days, her words without names, private entries left out', () => {
  const f = mother({
    symptoms: [['Headache', 'mid', 4], ['Zara says my toes feel electric'], ['Self harm']],
    days: [[1, 'Headache', 'mid', 3], [0, 'Zara says my toes feel electric'], [0, 'Self harm']],
    readings: [{ date: ago(2), systolic: 132, diastolic: 84 }],
  });
  const text = JSON.stringify(record.review(f, { who: 'mother', reasons: [{ code: 'continued', text: 'x' }], urgency: 'check' }));
  assert.ok(text.includes('132/84') && /headache/i.test(text) && text.includes('toes feel electric'));
  assert.ok(!/zara|self.?harm|ayesha/i.test(text));
  assert.deepEqual(privacy.leaks(JSON.parse(text), who, record.KNOWN), []);
});

/* ------------------------------------------------------ what is sent */

test('goes to api.anthropic.com only, with the right model for each job', async () => {
  let calls = network(says({ suggestions: [] }));
  await askHaiku(insights.prepare(mother()).file);
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).host, 'api.anthropic.com');
  // our key, not the stray token
  assert.equal(calls[0].headers.get('authorization'), 'Bearer test-key-not-real');
  assert.equal(calls[0].body.model, 'claude-haiku-5-5');
  assert.equal(calls[0].body.output_config.format.type, 'json_schema');
  for (const k of ['temperature', 'top_p', 'top_k']) assert.ok(!(k in calls[0].body));
  calls = network(says({ summary: 'x' }, { model: 'claude-sonnet-5-6' }));
  const r = await claude.ask('complex', { system: 's', input: { a: 1 }, schema: review.SCHEMA, who });
  assert.equal(calls[0].body.model, 'claude-sonnet-5-6');
  assert.equal(new URL(calls[0].url).host, 'api.anthropic.com');
  assert.ok(Math.abs(r.usage.cost - 0.004) < 1e-9);
});

for (const [what, text] of [['her name', 'Ayesha has a headache'], ['her child’s name', 'zara fell'], ['an email', 'write to someone@mail.com'], ['her phone', 'call 01712345678'], ['a phone in Bangla digits', 'ফোন ০১৭১২৩৪৫৬৭৮'], ['her birthday', 'born 1998-03-04']]) {
  test(`${what} in the file → nothing is sent`, async () => {
    const calls = network(says({ suggestions: [] }));
    await fails(askHaiku({ note: text }), 'private');
    assert.equal(calls.length, 0);
  });
}

test('four readings in a row are not a phone number', () => {
  assert.equal(privacy.scrub('BP 120 80 110 70', who), 'BP 120 80 110 70');
});

/* ------------------------------------------------------------ failures */

test('refusal, cut-off, bad JSON and a rejected key are errors, not answers', async () => {
  network(says({}, { stop_reason: 'refusal' })); await fails(askHaiku(), 'refused');
  network(says({}, { stop_reason: 'max_tokens' })); await fails(askHaiku(), 'cut-off');
  network(says('not json')); await fails(askHaiku(), 'unreadable');
  network({ status: 401, type: 'error', error: { type: 'authentication_error', message: 'x' } }); await fails(askHaiku(), 'key');
});

test('a schema failure is asked once more, and both are paid for', async () => {
  let calls = network(says({}, { stop_reason: 'schema_enforcement_failed' }), says({ suggestions: [] }));
  const r = await askHaiku();
  assert.equal(calls.length, 2);
  assert.equal(r.usage.input_tokens, 2000);
  calls = network(says({}, { stop_reason: 'schema_enforcement_failed' }));
  await fails(askHaiku(), 'unusable');
  assert.equal(calls.length, 2);
});

/* ------------------------------------------------------ checking answers */

const { file } = insights.prepare(mother());
const good = {
  panel: 'you', topic: 'water', kind: 'try-this', title: 'Keep water near you',
  detail: 'You drank about 1.5 litres a day. A full bottle beside you makes it easier.',
  evidence: [{ person: 'her', when: ago(1), field: 'waterLitres', value: '1.5' }],
};
const kept = (over) => everyday.validate({ suggestions: [{ ...good, ...over }] }, file).items.length;

test('a suggestion that matches the record is kept, and never a warning', () => {
  const [item] = everyday.validate({ suggestions: [good] }, file).items;
  assert.equal(item.source, 'ai');
  assert.equal(item.tone, 'info');
});
test('made-up numbers, evidence, subjects, medicine and links are dropped', () => {
  assert.equal(kept({ detail: 'You drank 3.7 litres a day.' }), 0, 'a number not in the record');
  assert.equal(kept({ evidence: [{ ...good.evidence[0], value: '2.9' }] }), 0, 'evidence that is wrong');
  assert.equal(kept({ topic: 'blood pressure' }), 0, 'a subject not allowed');
  assert.equal(kept({ detail: 'Take a paracetamol tablet before bed.' }), 0, 'medicine');
  assert.equal(kept({ detail: 'Read more at www.example.com today.' }), 0, 'a link');
  assert.deepEqual(everyday.validate(null, file).items, []);
});
test('a doctor’s draft: figures that are not in the record are marked', () => {
  const f = record.review(mother({ readings: [{ date: ago(2), systolic: 132, diastolic: 84 }] }), { who: 'mother', reasons: [], urgency: 'check' });
  const base = { timeline: [{ date: ago(2), what: 'BP 132/84' }, { date: '2020-01-01', what: 'made up' }], patterns: [], toConsider: [], questions: [], missing: [], mayNeedSeeingSooner: false, soonerBecause: '', messageToPatient: 'Please rest.' };
  const r = review.validate({ ...base, summary: 'Her pressure was 132/84, then 171/99.' }, f);
  assert.equal(r.timeline.length, 1);
  assert.ok(r.check.some((x) => x.includes('171')) && !r.check.some((x) => x.includes('132')), JSON.stringify(r.check));
  assert.equal(review.validate({ ...base, summary: '' }, f), null);
});

/* ------------------------------------------------------------- merging */

test('rules stay first and word for word; repeats are dropped', () => {
  const rules = insights._cleanRules({ you: [{ title: 'Hydration on track', detail: 'You are drinking enough water.', tone: 'good' }], other: [], goodToKnow: [] });
  const out = insights._merge(rules, [
    { panel: 'you', topic: 'water', title: 'Hydration on track', detail: 'You are drinking enough water.', tone: 'good', source: 'ai' },
    { panel: 'goodToKnow', topic: 'sleep', title: 'A calmer evening', detail: 'Dim the lights an hour before bed.', tone: 'info', source: 'ai' },
  ]);
  assert.deepEqual(out.you, rules.you);
  assert.equal(out.goodToKnow.length, 1);
  assert.ok(isDuplicate({ title: 'Drink water', detail: 'x' }, { title: 'Drink water', detail: 'y' }));
});
test('Infermedica’s “act soon” goes after the rules’ emergencies, before the rest', () => {
  const rules = insights._cleanRules({ you: [{ title: 'Call now', detail: 'a', tone: 'danger' }, { title: 'Fine', detail: 'b', tone: 'good' }] });
  const item = insights._triageItem({ level: 'consultation_24', tone: 'warn', title: 'See a clinician within 24 hours', detail: 'Soon.', serious: [] });
  assert.deepEqual(insights._merge(rules, [], item).you.map((x) => x.title), ['Call now', 'See a clinician within 24 hours', 'Fine']);
});
test('Infermedica skips minors and unknown ages, and is off without keys', async () => {
  assert.equal(infermedica.available(), false);
  process.env.INFERMEDICA_APP_ID = 'a'; process.env.INFERMEDICA_APP_KEY = 'b';
  const calls = network({});
  assert.equal(await infermedica.triage({ ageYears: 16, symptomNames: ['Fever'] }), null);
  assert.equal(await infermedica.triage({ ageYears: null, symptomNames: ['Fever'] }), null);
  assert.equal(calls.length, 0);
  delete process.env.INFERMEDICA_APP_ID; delete process.env.INFERMEDICA_APP_KEY;
});

(async () => {
  let failed = 0;
  console.log('\n  AI layer\n');
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`  ✓ ${name}`); } catch (err) { failed += 1; console.log(`  ✗ ${name}\n    ${err.message}`); }
  }
  console.log(`\n  ${tests.length - failed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
})();
