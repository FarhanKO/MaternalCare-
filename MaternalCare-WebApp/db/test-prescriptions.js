/**
 * Reading a prescription, from the photo to the reminders, with a real
 * database and a pretend Claude:
 *
 *   npm run prescriptions:test     on a throwaway or local database, after db:seed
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
const prescribed = require('../models/ai/prescribed');
const prescriptions = require('../models/prescriptionModel');
const reader = require('../models/ai/prescription');
const record = require('../models/ai/record');
const review = require('../models/ai/review');
const userModel = require('../models/userModel');

const today = dailyLogModel.todayISO();
const PHOTO = `data:image/jpeg;base64,${Buffer.from('not really a photo').toString('base64')}`;
const PDF = `data:application/pdf;base64,${Buffer.from('%PDF-1.4 not really').toString('base64')}`;

let sent = [];
let reply = null;
let pdfTokens = 3000;
globalThis.fetch = async (url, init) => {
  sent.push({ url: String(url), body: JSON.parse(init.body) });
  if (reply instanceof Error) throw reply;
  const counting = String(url).includes('count_tokens');
  return new Response(JSON.stringify(counting ? { input_tokens: pdfTokens } : {
    id: 'm', type: 'message', role: 'assistant', model: 'claude-sonnet-5-6', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reply) }], usage: { input_tokens: 5000, output_tokens: 900 },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

const line = (over) => ({
  kind: 'medicine', name: 'Tab. Feromax', strength: '200 mg', directions: 'after food', slots: ['morning', 'night'], everyDays: 1, days: 10, ongoing: false, asNeeded: false, date: '', inDays: 0, unclear: false, ...over,
});
const paper = (over = {}) => ({
  readable: true, writtenOn: today, items: [line()], conditions: [], complaints: [], readings: [], ...over,
});
/** An entry as her screen sends it back. */
const entry = (over) => ({
  kind: 'medicine', name: 'Tab. Feromax 200 mg', note: 'after food', times: ['08:00'], every: 1, days: 10, ongoing: false, asNeeded: false, date: null, remind: true, ...over,
});

const made = [];
const person = async ({ plan = 'care', yes = true, ...over } = {}) => {
  const p = { name: 'Test Shapla Begum', age: 28, stage: 'pregnant', conditions: null, ...over };
  const row = await db.one("INSERT INTO users (name, role, age, stage, email, phone, conditions) VALUES ($1,'mother',$2,$3,$4,$5,$6) RETURNING id",
    [p.name, p.age, p.stage, `rx-test-${process.pid}-${made.length}@example.com`, '01798765432', p.conditions]);
  made.push(row.id);
  if (plan) await db.run("INSERT INTO subscriptions (user_id, plan, status, starts_at, ends_at) VALUES ($1, $2, 'active', now(), now() + interval '30 days')", [row.id, plan]);
  if (yes) await plans.setPrescriptionConsent(row.id, true);
  sent = [];
  return userModel.find(row.id);
};
const remindersOf = (u) => db.sql('SELECT kind, title, note, repeat, due_at, series_id FROM reminders WHERE user_id = $1 ORDER BY due_at', [u.id]);
const save = (u, taken, over = {}) => prescriptions.save(u, { title: 'Dr visit', dataUrl: PHOTO, originalName: 'a.jpg', takenOn: today, tz: -360, taken, ...over });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/* ---------------------------------------------------- who may, and what goes */

test('no plan, no yes, under 18, after a loss, no key: each says why, and no photo leaves', async () => {
  const says = async (over) => { const u = await person(over); return [(await prescriptions.state(u)).status, (await prescriptions.read(u, { dataUrl: PHOTO })).status]; };
  assert.deepEqual(await says({ plan: null }), ['plan', 'plan']);
  assert.deepEqual(await says({ yes: false }), ['consent', 'consent']);
  assert.deepEqual(await says({ age: 17 }), ['age', 'age']);
  assert.deepEqual(await says({ stage: 'loss' }), ['quiet', 'quiet']);
  const u = await person();
  await plans.setConsent(u.id, true);
  await plans.setPrescriptionConsent(u.id, false);
  assert.equal((await prescriptions.read(u, { dataUrl: PHOTO })).status, 'consent', 'her yes to the log is not a yes to photos');
  const key = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  assert.deepEqual(await says(), ['off', 'off']);
  process.env.ANTHROPIC_API_KEY = key;
  assert.equal(sent.length, 0);
});

test('the photo goes to Sonnet at Anthropic, with today’s date and nothing about her', async () => {
  const u = await person();
  reply = paper();
  const out = await prescriptions.read(u, { dataUrl: PHOTO, takenOn: today });
  assert.equal(out.status, 'ok');
  assert.equal(out.left, 9);
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /^https:\/\/api\.anthropic\.com\//);
  assert.equal(sent[0].body.model, 'claude-sonnet-5-6');
  const [image, text] = sent[0].body.messages[0].content;
  assert.deepEqual([image.type, image.source.media_type, image.source.data], ['image', 'image/jpeg', PHOTO.split(',')[1]]);
  assert.deepEqual(JSON.parse(text.text), { today });
  assert.equal((await db.one('SELECT count(*)::int AS n FROM documents WHERE user_id = $1', [u.id])).n, 0, 'reading keeps nothing');
  assert.equal((await remindersOf(u)).length, 0);
});

test('a PDF goes as a document; one with too many pages is not read', async () => {
  const u = await person();
  reply = paper();
  assert.equal((await prescriptions.read(u, { dataUrl: PDF })).status, 'ok');
  assert.equal(sent.at(-1).body.messages[0].content[0].type, 'document');
  pdfTokens = 90_000; sent = [];
  assert.equal((await prescriptions.read(u, { dataUrl: PDF })).status, 'too-long');
  assert.equal(sent.length, 1);
  pdfTokens = 3000;
  await assert.rejects(prescriptions.read(u, { dataUrl: 'data:text/html;base64,AAAA' }), /photo/);
});

test('ten a month on Care; one that failed does not count', async () => {
  const u = await person();
  reply = new Error('down');
  assert.equal((await prescriptions.read(u, { dataUrl: PHOTO })).status, 'unavailable');
  reply = paper();
  const all = [];
  for (let i = 0; i < 11; i += 1) all.push((await prescriptions.read(u, { dataUrl: PHOTO })).status);
  assert.deepEqual(all, [...Array(10).fill('ok'), 'limit']);
});

/* ------------------------------------------------------- making the list */

const tidy = (answer, over = {}) => reader.tidy(answer, { who: { names: ['Shapla'], exact: [], births: [] }, today: '2026-12-28', takenOn: '2026-12-28', ...over });

test('1+0+1 for 10 days, written 4 days ago, is 6 more days', () => {
  const [i] = tidy(paper({ writtenOn: '2026-12-24' })).items;
  assert.deepEqual([i.name, i.times, i.days, i.ended], ['Tab. Feromax 200 mg', ['08:00', '21:00'], 6, false]);
});
test('a course that is over is marked so, and gets no days', () => {
  const [i] = tidy(paper({ writtenOn: '2026-12-01' })).items;
  assert.deepEqual([i.ended, i.days], [true, null]);
});
test('no number of days on the paper stays unknown; it is not made up', () => {
  const [i] = tidy(paper({ items: [line({ days: 0 })] })).items;
  assert.deepEqual([i.days, i.ongoing], [null, false]);
});
test('“after 2 weeks” counts from the date on the paper; a day that has passed is not proposed', () => {
  const visit = { kind: 'doctor', name: 'Follow-up visit', strength: '', slots: [] };
  assert.equal(tidy(paper({ writtenOn: '2026-12-24', items: [line({ ...visit, inDays: 14 })] })).items[0].date, '2027-01-07');
  const old = tidy(paper({ writtenOn: '2026-11-01', items: [line({ ...visit, inDays: 14 })] })).items[0];
  assert.deepEqual([old.date, old.ended], [null, true]);
});
test('a future or impossible date on the paper is not believed', () => {
  for (const d of ['2027-05-01', '2026-02-31', 'soon']) assert.equal(tidy(paper({ writtenOn: d })).writtenOn, null, d);
});
test('names and phone numbers that slip through are taken out; unclear stays unclear', () => {
  const [i] = tidy(paper({ items: [line({ directions: 'for Shapla, call 01712345678', unclear: true })] })).items;
  assert.doesNotMatch(i.note, /Shapla|0171/);
  assert.equal(i.unclear, true);
});
test('not a prescription: nothing', () => {
  assert.equal(tidy(paper({ readable: false })), null);
  assert.equal(tidy(paper({ items: [] })), null);
});
test('a diagnosis the rules know goes to her conditions, unless it is there or private', () => {
  const c = (names, have = []) => tidy(paper({ conditions: names }), { pregnant: true, stage: 'pregnant', have: new Set(have) }).conditions.map((x) => x.profile);
  assert.deepEqual(c(['Gestational diabetes', 'Sprained ankle']), [true, false]);
  assert.deepEqual(c(['Gestational diabetes'], ['gdm']), [false]);
});

/* ----------------------------------------------------------- the clock */

const NOON = Date.parse('2026-12-28T06:00:00Z'); // 12:00 in Dhaka
test('10 days, morning and night, at noon: the morning one starts tomorrow, each has 10', () => {
  const made2 = prescriptions.schedule(prescriptions.check({ items: [entry({ times: ['08:00', '21:00'] })] }).items[0], { now: NOON, tz: -360 });
  assert.deepEqual(made2.map((m) => [m.times.length, m.times[0]]), [[10, '2026-12-29T02:00:00.000Z'], [10, '2026-12-28T15:00:00.000Z']]);
  assert.equal(made2[1].times[9], '2027-01-06T15:00:00.000Z');
});
test('ongoing repeats daily or weekly; every other day is spelled out; 8 weeks weekly is 8', () => {
  const s = (over) => prescriptions.schedule(prescriptions.check({ items: [entry(over)] }).items[0], { now: NOON, tz: -360 })[0];
  assert.deepEqual([s({ ongoing: true, days: null }).repeat, s({ ongoing: true, days: null }).times.length], ['daily', 1]);
  assert.equal(s({ ongoing: true, days: null, every: 7 }).repeat, 'weekly');
  assert.equal(s({ ongoing: true, days: null, every: 2 }).times.length, 60);
  assert.equal(s({ every: 7, days: 56 }).times.length, 8);
});
test('a reminder with no time, days or date is refused in words she can act on', () => {
  for (const over of [{ times: [] }, { days: null }, { kind: 'test', date: null }, { kind: 'test', date: '2026-02-31' }]) {
    assert.throws(() => prescriptions.check({ items: [entry(over)] }), /Tab\. Feromax/);
  }
  assert.throws(() => prescriptions.check({ items: [entry({ name: ' ' })] }), /no name/);
});

/* -------------------------------------------------------------- keeping it */

test('“Add to record”: paper, reminders, condition, reading and notice, all together', async () => {
  const u = await person({ conditions: 'Asthma' });
  const { document, reminders } = await save(u, {
    items: [entry({ times: ['08:00', '21:00'] }), entry({ name: 'Napa', asNeeded: true, remind: false }), entry({ kind: 'test', name: 'CBC', times: ['09:00'], date: record.shift(today, 7) })],
    conditions: ['Gestational diabetes'], complaints: ['Weakness'], readings: [{ name: 'bloodPressure', value: '130/85 mmHg' }, { name: 'haemoglobin', value: '9.8 g/dL' }],
  });
  assert.equal(reminders, 2);
  const rows = await remindersOf(u);
  assert.equal(rows.filter((r) => r.title === 'Tab. Feromax 200 mg').length, 20);
  assert.equal(new Set(rows.filter((r) => r.kind === 'medicine').map((r) => r.series_id)).size, 2);
  assert.equal(rows.filter((r) => r.title === 'CBC').length, 1);
  assert.equal(rows.some((r) => r.title === 'Napa'), false, 'crossed-out reminders are not set');
  assert.equal((await userModel.find(u.id)).conditions, 'Asthma, Gestational diabetes');
  const v = await db.one('SELECT systolic, diastolic FROM vitals WHERE user_id = $1', [u.id]);
  assert.deepEqual([Number(v.systolic), Number(v.diastolic)], [130, 85]);
  const { waiting } = await prescriptions.state(u);
  assert.deepEqual(waiting.map((w) => [w.documentId, w.reminders]), [[document.id, 2]]);
  await prescriptions.seen(u.id);
  assert.equal((await prescriptions.state(u)).waiting.length, 0);
  assert.equal((await prescriptions.of(document.id, u.id)).taken.items.length, 3);
  assert.equal(await prescriptions.of(document.id, (await person()).id), null, 'nobody else can open it');
  assert.equal((await accountModel.exportFor(u.id)).takenFromPrescriptions.length, 1);
  // the same paper twice does not ring twice
  await save(u, { items: [entry({ times: ['08:00', '21:00'] })] });
  assert.equal((await remindersOf(u)).length, rows.length);
  // deleting the paper takes back the condition it added, and only that one
  await prescriptions.forget(document.id, u.id);
  assert.equal((await userModel.find(u.id)).conditions, 'Asthma');
  await documentModel.remove(document.id, u.id);
  assert.equal(await prescriptions.of(document.id, u.id), null);
  assert.equal((await remindersOf(u)).length, rows.length, 'her reminders stay');
});

test('without a list it is filed as before, on any plan', async () => {
  const u = await person({ plan: null, yes: false });
  const { document, reminders } = await save(u, undefined);
  assert.deepEqual([document.kind, reminders, (await prescriptions.state(u)).waiting.length], ['prescription', 0, 0]);
  await documentModel.remove(document.id, u.id);
});

test('something wrong in the list: no paper, no reminder, nothing half-done', async () => {
  const u = await person();
  await assert.rejects(save(u, { items: [entry(), entry({ name: 'B', times: [] })] }), /B/);
  await assert.rejects(save(u, { items: [entry()], readings: [{ name: 'bloodPressure', value: '80/120' }] }));
  assert.deepEqual([(await remindersOf(u)).length, (await documentModel.forUser(u.id)).length], [0, 0]);
});

/* ------------------------------------------------------ what the AI is told */

test('Haiku and Sonnet are told, private medicines are not, and a no ends it', async () => {
  const u = await person();
  await plans.setConsent(u.id, true);
  for (let i = 0; i < 5; i += 1) await db.run('INSERT INTO daily_logs (user_id, date, water_litres, sleep_hours) VALUES ($1,$2,1.5,6.5)', [u.id, record.shift(today, -i)]);
  const { document } = await save(u, {
    items: [entry({ remind: false }), entry({ name: 'Tenofovir 300 mg', remind: false }), entry({ kind: 'exercise', name: 'Walk with Shapla 20 min', remind: false })], conditions: ['HIV', 'Anaemia'],
  });
  const facts = await record.gather(u.id);
  const { file } = insights.prepare(facts);
  assert.deepEqual(file.fromHerDoctor, { medicines: ['Tab. Feromax 200 mg'], exercise: ['Walk with [name] 20 min'] });
  const sonnet = record.review(facts, { who: 'mother', reasons: [], urgency: 'none' });
  assert.deepEqual(sonnet.prescriptions.medicines.map((m) => m.name), ['Tab. Feromax 200 mg']);
  assert.deepEqual(sonnet.prescriptions.diagnosesWritten, ['Anaemia']);
  assert.doesNotMatch(JSON.stringify([file, sonnet]), /tenofovir|HIV|Shapla/i);
  assert.equal(JSON.stringify(record.companion(facts)).includes('Feromax'), false, 'GPT is not told');
  await plans.setPrescriptionConsent(u.id, false);
  assert.equal(insights.prepare(await record.gather(u.id)).file.fromHerDoctor, undefined);
  await documentModel.remove(document.id, u.id);
});

test('no advice about a medicine reaches her: to take, to leave, or “did you miss it?”', () => {
  const file = {
    topicsAllowed: ['daily routine', 'food'], answerLanguage: 'English', her: { days: [], summary: { last7Days: {}, previous7Days: {} } }, fromHerDoctor: { medicines: ['Tab. Feromax 200 mg', 'Iron tablet', 'ফেরোম্যাক্স'] },
  };
  const fault = (detail, title = 'A small idea') => everyday.faultIn({ panel: 'goodToKnow', topic: 'daily routine', kind: 'information', title, detail, evidence: [] }, file, new Set());
  for (const t of [
    'Keep Feromax next to your toothbrush.', 'Take your tablet after lunch.', 'You can leave the medicine for today.', 'Are you skipping your dose?', 'Did you miss your iron tablet yesterday?', 'Your prescription says to rest.', 'Take feromax\'s next one at night.',
  ]) assert.equal(fault(t), 'medicine', t);
  assert.equal(fault('Lentils and spinach are good sources of iron.'), null, 'food is still food');
  const bangla = { ...file, answerLanguage: 'Bangla' };
  for (const t of ['ফেরোম্যাক্স রাতে রাখুন।', 'ওষুধটা বাদ দিচ্ছেন কি?', 'প্রেসক্রিপশন মেনে চলুন।']) {
    assert.equal(everyday.faultIn({ panel: 'goodToKnow', topic: 'daily routine', kind: 'information', title: 'ছোট কথা', detail: t, evidence: [] }, bangla, new Set()), 'medicine', t);
  }
  const draft = (messageToPatient) => review.validate({ summary: 'x', messageToPatient }, { days: [], prescriptions: { medicines: [{ name: 'Tab. Feromax 200 mg' }] } }).message;
  assert.equal(draft('Please stop Feromax for now.'), '');
  assert.equal(draft('Your doctor has looked at your notes. Please keep writing.'), 'Your doctor has looked at your notes. Please keep writing.');
  assert.deepEqual(prescribed.names(['Iron tablet']).includes('iron'), false);
});

(async () => {
  let failed = 0;
  const quiet = console.warn; console.warn = () => {};
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`  ✓ ${name}`); } catch (err) { failed += 1; console.log(`  ✗ ${name}\n    ${err.stack.split('\n').slice(0, 14).join('\n    ')}`); }
  }
  console.warn = quiet;
  for (const id of made) {
    for (const d of await documentModel.forUser(id)) await documentModel.remove(d.id, id);
    await db.run('DELETE FROM users WHERE id = $1', [id]);
  }
  console.log(`\n  ${tests.length - failed} passed, ${failed} failed\n`);
  await db.pool.end();
  process.exit(failed ? 1 : 0);
})();
