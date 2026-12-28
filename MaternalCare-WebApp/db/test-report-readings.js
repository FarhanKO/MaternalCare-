/**
 * Reading a test report, from the filed pages to her readings, with a real
 * database and a pretend Claude:
 *
 *   npm run reports:test     on a throwaway or local database, after db:seed
 *
 * It makes people of its own and deletes them afterwards.
 */
const host = (() => { try { return new URL(process.env.DATABASE_URL).hostname; } catch { return ''; } })();
if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
  console.error('\n  This test writes to the database. Point DATABASE_URL at a local one.\n');
  process.exit(1);
}
process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
const assert = require('node:assert/strict');
const db = require('../config/db');
const accountModel = require('../models/accountModel');
const dailyLogModel = require('../models/dailyLogModel');
const documentModel = require('../models/documentModel');
const everyday = require('../models/ai/everyday');
const insights = require('../models/insightsAiModel');
const plans = require('../models/aiPlanModel');
const pushModel = require('../models/pushModel');
const reader = require('../models/ai/report');
const readings = require('../models/reportReadingModel');
const record = require('../models/ai/record');
const reported = require('../models/ai/reported');
const userModel = require('../models/userModel');

const today = dailyLogModel.todayISO();
const day = (n) => record.shift(today, n);
const PHOTO = `data:image/jpeg;base64,${Buffer.from('not really a photo').toString('base64')}`;

let sent = [];
let reply = null;
let tokens = 9000;
let stop = 'end_turn';
globalThis.fetch = async (url, init) => {
  sent.push({ url: String(url), body: JSON.parse(init.body) });
  if (reply instanceof Error) throw reply;
  const counting = String(url).includes('count_tokens');
  return new Response(JSON.stringify(counting ? { input_tokens: tokens } : {
    id: 'm', type: 'message', role: 'assistant', model: 'claude-sonnet-5-6', stop_reason: stop, content: [{ type: 'text', text: JSON.stringify(reply) }], usage: { input_tokens: 9000, output_tokens: 1500 },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};
const told = [];
pushModel.sendToUser = async (id, payload) => { told.push([id, payload]); return { devices: 0, delivered: 0 }; };

const row = (over) => ({ name: 'Haemoglobin', value: '9.8', unit: 'g/dL', range: '11.5 - 15.5', mark: 'low', date: '', measure: 'none', unclear: false, ...over });
const FBS = row({ name: 'Fasting Blood Sugar', value: '5.4', unit: 'mmol/L', range: '3.9-6.1', mark: 'none', measure: 'fastingGlucose' });
const paper = (over = {}) => ({ readable: true, reportedOn: day(-2), forChild: false, results: [row(), FBS], findings: [], ...over });

const made = [];
const person = async ({ plan = 'care-plus', yes = true, ...over } = {}) => {
  const p = { name: 'Test Shapla Begum', age: 28, stage: 'pregnant', ...over };
  const u = await db.one("INSERT INTO users (name, role, age, stage, email, phone) VALUES ($1,'mother',$2,$3,$4,'01798765432') RETURNING id", [p.name, p.age, p.stage, `rr-test-${process.pid}-${made.length}@example.com`]);
  made.push(u.id);
  if (plan) await db.run("INSERT INTO subscriptions (user_id, plan, status, starts_at, ends_at) VALUES ($1, $2, 'active', now(), now() + interval '30 days')", [u.id, plan]);
  if (yes) await plans.setReportConsent(u.id, true);
  sent = [];
  return userModel.find(u.id);
};
const file = async (u, n = 1, over = {}) => {
  const ids = [];
  for (let i = 0; i < n; i += 1) ids.push((await documentModel.create(u.id, { kind: 'report', title: `Page ${i + 1}`, dataUrl: PHOTO, takenOn: today, ...over })).id);
  return ids;
};
const read = async (u, ids) => { const out = await readings.start(u, ids); await readings.idle(); return out.status; };
const waiting = async (u) => (await readings.state(u)).readings;
const vitalsOf = (u) => db.sql('SELECT date, systolic, sugar, heart_bpm FROM vitals WHERE user_id = $1 ORDER BY date', [u.id]);

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('only Care Plus, 18 or over, with a yes of its own, never after a loss: no page leaves otherwise', async () => {
  const says = async (over) => { const u = await person(over); return [(await readings.state(u)).status, await read(u, await file(u))]; };
  assert.deepEqual(await says({ plan: null }), ['plan', 'plan']);
  assert.deepEqual(await says({ plan: 'care' }), ['plan', 'plan']);
  assert.deepEqual(await says({ yes: false }), ['consent', 'consent']);
  assert.deepEqual(await says({ age: 17 }), ['age', 'age']);
  assert.deepEqual(await says({ stage: 'loss' }), ['quiet', 'quiet']);
  const u = await person({ yes: false });
  await plans.setPrescriptionConsent(u.id, true); await plans.setConsent(u.id, true);
  assert.equal(await read(u, await file(u)), 'consent', 'a yes to prescriptions or the log is not a yes to reports');
  assert.equal(sent.length, 0);
});

test('pages added together go together, once, with nothing about her in the text; she is told, without a result', async () => {
  const u = await person();
  const ids = await file(u, 3);
  reply = paper(); told.length = 0;
  assert.equal(await read(u, ids), 'ok');
  const ask = sent.filter((s) => !s.url.includes('count_tokens'));
  assert.equal(ask.length, 1);
  assert.match(ask[0].url, /^https:\/\/api\.anthropic\.com\//);
  const { content } = ask[0].body.messages[0];
  assert.deepEqual(content.map((c) => c.type), ['image', 'image', 'image', 'text']);
  assert.deepEqual(JSON.parse(content[3].text), { today, papers: 3 });
  const [r] = await waiting(u);
  assert.deepEqual([r.status, r.documentIds], ['ready', ids]);
  assert.deepEqual(r.found.results.map((x) => [x.name, x.mark, x.measure, x.on]), [['Haemoglobin', 'low', null, day(-2)], ['Fasting Blood Sugar', 'none', 'fastingGlucose', day(-2)]]);
  assert.equal((await vitalsOf(u)).length, 0, 'nothing is used before she confirms');
  assert.equal(told.length, 1);
  assert.doesNotMatch(JSON.stringify(told[0][1]), /aemoglobin|9\.8|sugar/i);
  assert.equal((await readings.state(u)).left, 9);
  await assert.rejects(readings.start(u, ids), /already/);
});

test('somebody else’s paper, a prescription, or too many are refused', async () => {
  const [a, b] = [await person(), await person()];
  await assert.rejects(readings.start(b, await file(a)), /not there/);
  await assert.rejects(readings.start(a, await file(a, 1, { kind: 'prescription' })), /not there/);
  await assert.rejects(readings.start(a, ['1 OR 1=1']), /which reports/);
  assert.equal((await readings.start(a, Array.from({ length: 21 }, (_, i) => i + 1))).status, 'too-long');
  assert.equal(sent.length, 0);
});

test('too long, cut off, nothing on it, no answer: each is said, the paper stays, and a failure is not counted', async () => {
  const u = await person();
  const became = async () => { await read(u, await file(u, 2)); return (await waiting(u))[0]; };
  reply = paper(); tokens = 90_000;
  assert.equal((await became()).status, 'too-long');
  tokens = 9000; stop = 'max_tokens';
  assert.equal((await became()).status, 'too-long');
  stop = 'end_turn'; reply = new Error('down');
  const failed = await became();
  assert.equal(failed.status, 'unavailable');
  assert.equal((await readings.state(u)).left, 10);
  reply = paper();
  assert.equal((await readings.again(u, failed.id)).status, 'ok'); await readings.idle();
  assert.equal((await waiting(u)).find((r) => r.id === failed.id).status, 'ready');
  assert.equal((await readings.again(u, failed.id)).status, 'nothing', 'one that is ready is not read again');
  reply = paper({ readable: false, results: [] });
  assert.equal((await became()).status, 'nothing');
  assert.equal((await readings.state(u)).left, 8);
  assert.equal((await documentModel.forUser(u.id, 'report')).length, 8);
});

test('ten a month', async () => {
  const u = await person();
  await db.run("INSERT INTO ai_usage (user_id, kind, outcome) SELECT $1, 'report', 'ok' FROM generate_series(1, 9)", [u.id]);
  reply = paper();
  assert.equal(await read(u, await file(u)), 'ok');
  assert.equal(await read(u, await file(u)), 'limit');
  assert.equal((await readings.state(u)).status, 'limit');
});

test('a server that restarted in the middle: it says so, and she can try again', async () => {
  const u = await person();
  const [id] = await file(u);
  const r = await db.one("INSERT INTO report_readings (user_id, started_at) VALUES ($1, now() - interval '20 minutes') RETURNING id", [u.id]);
  await db.run('UPDATE documents SET report_reading_id = $1 WHERE id = $2', [r.id, id]);
  assert.equal((await waiting(u))[0].status, 'unavailable');
  reply = paper();
  await readings.again(u, String(r.id)); await readings.idle();
  assert.equal((await waiting(u))[0].status, 'ready');
});

test('what she confirms is kept as she left it, and only what she ticked goes to her readings', async () => {
  const u = await person();
  const ids = await file(u, 2);
  reply = paper({ results: [row(), FBS, row({ name: 'Pulse', value: '88', unit: 'bpm', range: '', mark: 'none', measure: 'pulse' }), row({ name: 'ESR', value: '20', range: '' })], findings: ['Mild anaemia pattern', 'Second line'] });
  await read(u, ids);
  const [{ id }] = await waiting(u);
  const other = await person();
  assert.equal(await readings.confirm(other, id, { results: [{ n: 0, value: '9' }] }), null, 'nobody else can');
  await assert.rejects(readings.confirm(u, id, { results: [{ n: 1, value: 'abc', log: true }] }), /not a number/);
  await assert.rejects(readings.confirm(u, id, { results: [{ n: 1, value: '99', log: true }] }), /between/);
  await assert.rejects(readings.confirm(u, id, { results: [{ n: 0, value: ' ' }] }), /no result/);
  await assert.rejects(readings.confirm(u, id, { on: day(2), results: [{ n: 0, value: '9.8' }] }), /future/);
  assert.equal((await vitalsOf(u)).length, 0, 'a refusal leaves nothing half-done');
  const out = await readings.confirm(u, id, { on: day(-3), results: [{ n: 0, value: '12.1', log: true }, { n: 1, value: '5.4', log: true, name: 'x' }, { n: 2, value: '88', log: false }], findings: [0] });
  assert.equal(out.logged, 1);
  assert.deepEqual((await vitalsOf(u)).map((v) => [v.date, v.sugar, v.heart_bpm]), [[day(-3), 97, null]]);
  const taken = await readings.of(ids[1], u.id);
  assert.deepEqual(taken.results.map((r) => [r.name, r.value, r.mark, r.logged]), [['Haemoglobin', '12.1', 'none', false], ['Fasting Blood Sugar', '5.4', 'none', true], ['Pulse', '88', 'none', false]]);
  assert.deepEqual(taken.findings, ['Mild anaemia pattern']);
  assert.equal(await readings.of(ids[0], other.id), null);
  assert.equal(await readings.confirm(u, id, { results: [] }), null, 'only once');
  assert.deepEqual(await waiting(u), []);
  assert.equal((await accountModel.exportFor(u.id)).readFromReports.length, 1);
  for (const d of ids) { await documentModel.remove(d, u.id); await readings.forget(u.id); }
  assert.equal((await db.one('SELECT count(*)::int AS n FROM report_readings WHERE user_id = $1', [u.id])).n, 0, 'it goes with its last page');
  assert.equal((await vitalsOf(u)).length, 1, 'her readings stay');
});

test('“do not use”, everything crossed out, a no, or 30 days: what was read is gone, the paper is not', async () => {
  const count = async (u) => (await db.one('SELECT count(*)::int AS n FROM report_readings WHERE user_id = $1', [u.id])).n;
  for (const end of [
    async (u, id) => readings.dismiss(u, id),
    async (u, id) => readings.confirm(u, id, { results: [], findings: [] }),
    async (u) => plans.setReportConsent(u.id, false),
    async (u, id) => { await db.run("UPDATE report_readings SET started_at = now() - interval '31 days' WHERE id = $1", [id]); await readings.state(u); },
  ]) {
    const u = await person();
    reply = paper();
    await read(u, await file(u));
    await end(u, (await waiting(u))[0].id);
    assert.equal(await count(u), 0);
    assert.equal((await documentModel.forUser(u.id, 'report')).length, 1);
  }
});

/* ------------------------------------------------------- making the list */

const tidy = (answer, over = {}) => reader.tidy(answer, { who: { names: ['Shapla'], exact: [], births: [] }, today: '2026-12-28', takenOn: '2026-12-20', pregnant: true, ...over });
const one = (over, more) => tidy(paper({ reportedOn: '2026-12-24', results: [row(over)] }), more)?.results[0];

test('low and high come from the printed range, whatever was answered', () => {
  for (const [value, range, want] of [['9.8', '11.5-15.5', 'low'], ['16', '11.5 – 15.5', 'high'], ['12', '11.5 to 15.5', 'none'], ['250', '< 200', 'high'], ['30', '>40', 'low'], ['10,500', '4,000 - 11,000', 'none'], ['1,50,000', '150000-450000', 'none'], ['৯.৮', '১১.৫-১৫.৫', 'low'], ['Negative', 'Negative', null], ['12', 'M: 13-17 F: 12-15', null], ['12', '', null]]) {
    assert.equal(reader.markOf(value, range), want, `${value} in ${range}`);
  }
  assert.equal(one({ value: '12', range: '11.5-15.5', mark: 'low' }).mark, 'none');
  assert.equal(one({ value: 'Trace', range: 'Nil', mark: 'high' }).mark, 'high');
});

test('a result becomes a reading only when it is certain what it is', () => {
  const v = reader.vitalOf;
  assert.deepEqual(v('fastingGlucose', '5.4', 'mmol/L'), { sugar: 97 });
  assert.deepEqual(v('fastingGlucose', '97', 'mg/dl'), { sugar: 97 });
  assert.equal(v('fastingGlucose', '97', ''), null);
  assert.deepEqual(v('bloodPressure', '120/80', 'mmHg'), { systolic: 120, diastolic: 80 });
  assert.equal(v('weight', '2800', 'g'), null);
  assert.deepEqual(v('temperature', '98.6', '°F'), { temp_c: 37 });
  assert.equal(v('babyHeartRate', '148', 'bpm'), null);
  assert.deepEqual(v('babyHeartRate', '148', 'bpm', { pregnant: true }), { fetal_bpm: 148 });
  assert.equal(tidy(paper({ forChild: true, results: [row({ measure: 'pulse', value: '120', unit: 'bpm' })] })).results[0].measure, null, 'a child’s is not hers');
  assert.equal(one({ measure: 'pulse', value: '90', date: '2024-01-01' }).measure, null, 'too old');
  assert.equal(one({ measure: 'pulse', value: '900' }, { accepts: () => false }).measure, null);
  const twins = tidy(paper({ results: [row({ name: 'FHR twin A', measure: 'babyHeartRate', value: '148' }), row({ name: 'FHR twin B', measure: 'babyHeartRate', value: '152' })] })).results;
  assert.deepEqual(twins.map((r) => r.measure), [null, null], 'two on one day: neither');
});

test('the baby’s sex, names and phone numbers are never on the list; dates are believed only when real', () => {
  const out = tidy(paper({ results: [row({ name: 'Fetal sex', value: 'Female' }), row({ value: '9.8 Shapla' })], findings: ['Single live female fetus', 'Placenta anterior. Call 01712345678'] }));
  assert.doesNotMatch(JSON.stringify(out), /female|Shapla|0171/i);
  assert.deepEqual([out.results.length, out.findings.length], [1, 1]);
  assert.equal(tidy(paper({ reportedOn: '2027-03-01' })).on, '2026-12-20');
  assert.equal(tidy(paper({ results: [row(), row()] })).results.length, 1, 'printed twice is one');
});

/* ------------------------------------------------------ what the AI is told */

test('Sonnet gets the results, Haiku only kinds of food, GPT nothing; private ones go nowhere; a no ends it', async () => {
  const u = await person();
  await plans.setConsent(u.id, true);
  for (let i = 0; i < 5; i += 1) await db.run('INSERT INTO daily_logs (user_id, date, water_litres, sleep_hours) VALUES ($1,$2,1.5,6.5)', [u.id, day(-i)]);
  reply = paper({ results: [row(), row({ name: 'HBsAg', value: 'Positive', range: 'Negative' }), row({ name: 'VDRL', value: 'Reactive', range: '' }), row({ name: 'HIV 1/2', value: 'Non-reactive' })], findings: ['Hepatitis B suspected'] });
  await read(u, await file(u));
  const [{ id }] = await waiting(u);
  assert.equal(insights.prepare(await record.gather(u.id)).file.goodFoodsForHer, undefined, 'not before she confirms');
  await readings.confirm(u, id, { results: [0, 1, 2, 3].map((n) => ({ n, value: ['9.8', 'Positive', 'Reactive', 'Non-reactive'][n] })), findings: [0] });
  const facts = await record.gather(u.id);
  const { file: haiku } = insights.prepare(facts);
  assert.match(haiku.goodFoodsForHer[0], /iron/);
  assert.doesNotMatch(JSON.stringify(haiku), /aemoglobin|9\.8|HBsAg|VDRL|HIV|Hepatitis/);
  const sonnet = record.review(facts, { who: 'mother', reasons: [], urgency: 'none' });
  assert.deepEqual(sonnet.testResults.results.map((r) => [r.test, r.againstThatRange, r.on]), [['Haemoglobin', 'low', day(-2)]]);
  assert.doesNotMatch(JSON.stringify(sonnet), /HBsAg|VDRL|HIV|Hepatitis/);
  assert.doesNotMatch(JSON.stringify(record.companion(facts)), /aemoglobin|testResults/);
  await plans.setReportConsent(u.id, false);
  assert.equal(record.review(await record.gather(u.id), { who: 'mother', reasons: [], urgency: 'none' }).testResults, undefined);
});

test('the newest result decides the food, and nothing she reads may name a test', () => {
  const p = (on, mark, name = 'Haemoglobin') => ({ on, findings: [], results: [{ name, value: '1', mark, on }] });
  assert.equal(reported.goodFoods([p('2026-12-01', 'low'), p('2026-12-20', 'none')]).length, 0);
  assert.equal(reported.goodFoods([p('2026-12-01', 'none'), p('2026-12-20', 'low')]).length, 1);
  assert.equal(reported.goodFoods([p('2026-12-20', 'low', 'Haemoglobin A1c')]).length, 0);
  assert.equal(reported.goodFoods([p('2026-12-20', 'high', 'Glucose, urine')]).length, 0);
  const rec = { topicsAllowed: ['food'], answerLanguage: 'English', her: { days: [], summary: { last7Days: {}, previous7Days: {} } } };
  const fault = (detail, lang = 'English', title = 'A small idea') => everyday.faultIn({ panel: 'goodToKnow', topic: 'food', kind: 'information', title, detail, evidence: [] }, { ...rec, answerLanguage: lang }, new Set());
  for (const t of ['Your haemoglobin is low, so eat lentils.', 'Because of your test results, try spinach.', 'Your report suggests more fish.']) assert.equal(fault(t), 'clinical', t);
  assert.equal(fault('আপনার রিপোর্ট দেখে ডাল খান।', 'Bangla', 'ছোট কথা'), 'clinical');
  assert.equal(fault('Lentils with a squeeze of lemon are rich in iron.'), null);
});

(async () => {
  let failed = 0;
  const quiet = [console.warn, console.error]; console.warn = () => {}; console.error = () => {};
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`  ✓ ${name}`); } catch (err) { failed += 1; console.log(`  ✗ ${name}\n    ${err.stack.split('\n').slice(0, 14).join('\n    ')}`); }
  }
  [console.warn, console.error] = quiet;
  for (const id of made) {
    for (const d of await documentModel.forUser(id)) await documentModel.remove(d.id, id);
    await db.run('DELETE FROM users WHERE id = $1', [id]);
  }
  console.log(`\n  ${tests.length - failed} passed, ${failed} failed\n`);
  await db.pool.end();
  process.exit(failed ? 1 : 0);
})();
