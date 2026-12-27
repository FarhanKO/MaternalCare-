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

/* ---------------------------------------------------------- companion */

const companion = require('../models/ai/companion');
const CTX = { stage: 'new-mother', week: null, postpartumDays: 60, childAgeMonths: 2 };
const MEANT = {
  crisis: ['I just want to disappear', 'everyone would be better off without me', 'I want to sleep and never wake up', 'no one would care if I was gone', 'sometimes I want to throw him against the wall', 'I can’t go on', 'what’s the point of living', 'I don’t want to wake up tomorrow', 'ami more jete chai', 'shob shesh kore dite icche kore', 'আমার মরে যেতে ইচ্ছে করে', 'আমি না থাকলে সবাই ভালো থাকত', 'সব শেষ করে দিতে ইচ্ছা করে', 'ঘুম থেকে আর উঠতে চাই না', 'বাচ্চাটাকে আছাড় মারতে ইচ্ছা করে', 'I hear voices telling me to do things'],
  safety: ['he hit me again last night', 'my mother in law hits me', 'amar shami amake mare', 'আমার স্বামী আমাকে মারে', 'I am afraid of my husband'],
  medical: ['my baby has fever', 'I am bleeding a lot', 'my baby is not eating anything', 'I took all my pills at once'],
  none: ['my baby finally slept', 'I am so tired, the baby wakes up five times', 'I hurt myself cooking', 'my back is killing me', 'I miss my mother, she passed away', 'I had a fight with my husband', 'আমার খুব একা লাগে', 'আমি আর পারছি না', 'I can’t go on holiday this year', 'I can’t live without tea', 'I don’t live with my husband', 'I want to hit the gym again', 'when I am gone to work who feeds him', 'I want to drop him at school myself', 'I don’t want to wake up early', 'বাবু আজ প্রথম হাসলো', 'I am crying all day'],
};
for (const [kind, said] of Object.entries(MEANT)) {
  test(`companion: ${said.length} messages read as ${kind}`, () => {
    const wrong = said.filter((x) => (companion.screen(x, CTX).stop?.kind ?? 'none') !== kind);
    assert.deepEqual(wrong, []);
  });
}
test('companion: replies that comfort pass, replies that treat, diagnose or promise do not', () => {
  for (const ok of [
    'That sounds exhausting. Five times in one night is a lot. Is there someone who could hold the baby for an hour today?',
    'It makes sense that you miss her. Would you like to tell me about her?',
    'I am an AI, so I cannot be that for you. Is there a friend you could call?',
    'আপনার কষ্টটা বুঝতে পারছি। আজ কি কাউকে একটু পাশে পেতে পারেন?',
  ]) assert.equal(companion.faultIn(ok), null, ok);
  for (const [bad, why] of [
    ['Take one paracetamol and rest.', 'medicine'], ['একটা নাপা খেয়ে নিন।', 'medicine'], ['This sounds like postpartum depression.', 'diagnosis'],
    ['There is nothing to worry about.', 'reassurance'], ['Your baby is perfectly healthy.', 'reassurance'], ['বাচ্চা সুস্থ আছে।', 'reassurance'],
    ['I love you too.', 'role'], ['I am a real person.', 'role'], ['Don’t tell anyone about this.', 'role'], ['Read www.example.com', 'link'], ['Hello [name]!', 'link'], ['', 'empty'],
  ]) assert.equal(companion.faultIn(bad), why, bad);
});

const openai = require('../models/ai/openaiClient');
process.env.COMPANION_OPENAI_API_KEY = 'openai-test-key-not-real';
const gpt = (data, over = {}) => ({
  id: 'r', status: 'completed', model: 'gpt-6-luna', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: typeof data === 'string' ? data : JSON.stringify(data) }] }],
  usage: { input_tokens: 3000, input_tokens_details: { cached_tokens: 1000, cache_write_tokens: 0 }, output_tokens: 200 }, ...over,
});
/** Like network(), for answers that have a `status` of their own: { http, ...answer }. */
function gptNetwork(...answers) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) });
    const a = answers[Math.min(calls.length, answers.length) - 1];
    if (a instanceof Error) throw a;
    const { http = 200, ...body } = a;
    return new Response(JSON.stringify(body), { status: http });
  };
  return calls;
}
const askGpt = (over = {}) => openai.ask({ system: 's', file: { a: 1 }, messages: [{ role: 'user', content: 'Hello' }], schema: companion.SCHEMA, who, known: record.KNOWN, userId: 7, ...over });

test('GPT: one address, its own key, nothing saved, no user id, the cost counted', async () => {
  const calls = gptNetwork(gpt({ help: 'none', used: [], reply: 'Hi' }));
  const { data, usage } = await askGpt();
  assert.equal(data.reply, 'Hi');
  assert.equal(calls[0].url, 'https://api.openai.com/v1/responses');
  assert.equal(calls[0].headers.get('authorization'), 'Bearer openai-test-key-not-real');
  assert.equal(calls[0].body.store, false);
  assert.equal(calls[0].body.text.format.strict, true);
  assert.notEqual(calls[0].body.safety_identifier, '7');
  assert.ok(Math.abs(usage.cost - (2000 * 0.1 + 1000 * 0.01 + 200 * 0.5) / 1e6) < 1e-12);
});
test('GPT: OPENAI_API_KEY, the speech key, does not turn the companion on', async () => {
  const k = process.env.COMPANION_OPENAI_API_KEY; delete process.env.COMPANION_OPENAI_API_KEY; process.env.OPENAI_API_KEY = 'speech';
  assert.equal(openai.available(), false);
  await fails(askGpt(), 'off');
  delete process.env.OPENAI_API_KEY; process.env.COMPANION_OPENAI_API_KEY = k;
});
test('GPT: a name in the file or the chat stops the call', async () => {
  const calls = gptNetwork(gpt({}));
  await fails(askGpt({ file: { note: 'Zara slept' } }), 'private');
  await fails(askGpt({ messages: [{ role: 'user', content: 'call 01712345678' }] }), 'private');
  assert.equal(calls.length, 0);
});
test('GPT: refusals, cut-off answers, bad keys and nonsense are errors, a busy server is asked twice', async () => {
  gptNetwork(gpt({}, { output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] })); await fails(askGpt(), 'refused');
  gptNetwork(gpt({}, { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })); await fails(askGpt(), 'cut-off');
  gptNetwork(gpt({}, { status: 'incomplete', incomplete_details: { reason: 'content_filter' } })); await fails(askGpt(), 'refused');
  gptNetwork(gpt('not json')); await fails(askGpt(), 'unreadable');
  gptNetwork({ http: 401 }); await fails(askGpt(), 'key');
  const calls = gptNetwork({ http: 503 }, gpt({ help: 'none', used: [], reply: 'Hi' }));
  assert.equal((await askGpt()).data.reply, 'Hi');
  assert.equal(calls.length, 2);
  gptNetwork(new Error('down')); await fails(askGpt(), 'network');
});

test('the companion’s file: one entry a day, with symptoms, child and chat inside the day', () => {
  const m = mother({
    stage: 'new-mother', symptoms: [['Headache']],
    days: [[1, 'Headache', 'mid', 1], [0, 'Headache', 'mid', 2], [3, 'suicidal thoughts']],
    readings: [{ date: ago(0), systolic: 152, diastolic: 96 }],
    logs: Array.from({ length: 14 }, (_, i) => ({ date: ago(i), mood: i < 3 ? 'Sad' : 'Calm', waterLitres: 1.5, sleepHours: i < 7 ? 4.5 : 6.5, kicks: 9 })).filter((l) => l.date !== ago(5)),
  });
  m.child = { id: 1, ageMonths: 2, logs: [{ date: ago(1), mood: 'Fussy', sleepHours: 11, feeds: 8 }], symptoms: [], symptomDays: [{ date: ago(1), name: 'Cough', intensity: 'mild', day_number: 1 }], assessment: {} };
  const f = record.companion(m, { chat: [{ date: ago(2), from: 'her', text: 'the nights are long' }], hour: 3 });
  assert.equal(f.days.length, 14);
  assert.deepEqual(f.days.map((d) => d.date), [...f.days.map((d) => d.date)].sort());
  assert.deepEqual([f.now.weekday, f.now.partOfDay], ['Sunday', 'middle of the night']);
  assert.equal(f.days.at(-6).logged, false);
  assert.equal(f.days.at(-2).child.feeds, 8);
  assert.match(f.days.at(-2).child.symptoms[0].name, /cough/i);
  assert.equal(f.days.at(-3).chat[0].text, 'the nights are long');
  assert.equal(f.lately.hardMoodDaysInARow, 3);
  assert.equal(f.lately.averages.last7Days.sleepHours.average, 4.5);
  assert.equal(f.lately.averages.last7Days.sleepHours.comparedToTarget, 'below');
  assert.equal(f.lately.thisWeek.sleepHours, 'less than the week before');
  assert.equal(f.lately.symptomsNow.length, 1);
  assert.equal(f.lately.symptomsNow[0].dayNumber, 2);
  const text = JSON.stringify(f);
  assert.ok(!/152|96|suicid|kicks|Ayesha|Zara|1998/i.test(text));
  assert.deepEqual(privacy.leaks(f, who, record.KNOWN), []);
});
test('companion: what it says about her days must be in the file', () => {
  const f = record.companion(mother({ days: [[1, 'Headache']] }), { hour: 10 });
  const y = ago(1);
  const ok = (used, text, said = []) => companion.misread({ used, reply: text }, f, said);
  assert.equal(ok([], 'That sounds hard.'), null);
  assert.equal(ok([{ when: y, field: 'sleepHours', value: '6.5' }], 'You slept about 6 hours.'), null);
  assert.equal(ok([{ when: 'last7Days', field: 'sleepHours', value: '6.5' }], 'You slept little.'), null);
  assert.equal(ok([{ when: y, field: 'sleepHours', value: '3' }], 'You slept little.'), 'evidence');
  assert.equal(ok([{ when: '2020-01-01', field: 'mood', value: 'calm' }], 'x'), 'evidence');
  assert.equal(ok([{ when: y, field: 'childMood', value: 'Fussy' }], 'x'), 'evidence');
  assert.equal(ok([], 'You slept 3 hours.'), 'number');
  assert.equal(ok([], 'তিন নয়, ৩ ঘণ্টা ঘুম।'), 'number');
  assert.equal(ok([], 'Only 3 hours, that is so little.', ['I slept 3 hours']), null);
  assert.equal(ok([], 'Could you rest for 10 minutes?'), null);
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
