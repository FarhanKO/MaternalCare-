/**
 * Plans, consent, limits, the monthly budget and the doctor's step, against a
 * real database and a pretend Claude:
 *
 *   npm run ai:test        on a throwaway or local database, after db:seed
 *
 * It makes people of its own and deletes them afterwards. Nothing goes over
 * the network: fetch is replaced before anything can call it.
 */
const host = (() => { try { return new URL(process.env.DATABASE_URL).hostname; } catch { return ''; } })();
if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
  console.error('\n  This test writes to the database. Point DATABASE_URL at a local one.\n');
  process.exit(1);
}
process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
const assert = require('node:assert/strict');
const db = require('../config/db');
const plans = require('../models/aiPlanModel');
const reviews = require('../models/aiReviewModel');
const insights = require('../models/insightsAiModel');
const accountModel = require('../models/accountModel');
const dailyLogModel = require('../models/dailyLogModel');
const symptomModel = require('../models/symptomModel');
const userModel = require('../models/userModel');
const vaccineAdvice = require('../models/vaccineAdviceModel');
const { shift } = require('../models/ai/record');
const { CONSENT_VERSION } = require('../config/plans');

let sent = [];
let reply = null;
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  sent.push({ url: String(url), body });
  if (reply instanceof Error) throw reply;
  const data = reply ?? (body.model.includes('haiku') ? { suggestions: [] } : {
    summary: 'Headache on several days.', timeline: [], patterns: [], toConsider: [], questions: [], missing: [], mayNeedSeeingSooner: false, soonerBecause: '', messageToPatient: 'AI WORDS please rest and drink water.',
  });
  await new Promise((r) => { setTimeout(r, 30); });
  return new Response(JSON.stringify({
    id: 'm', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(data) }], usage: { input_tokens: 2000, output_tokens: 500 },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

const made = [];
const person = async (over = {}) => {
  const p = { name: 'Test Shapla Begum', role: 'mother', age: 28, stage: 'planning', ...over };
  const row = await db.one('INSERT INTO users (name, role, age, stage, email, phone) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
    [p.name, p.role, p.age, p.stage, `ai-test-${process.pid}-${made.length}@example.com`, '01798765432']);
  made.push(row.id);
  return userModel.find(row.id);
};
const today = dailyLogModel.todayISO();
const logDays = async (u, n = 5) => {
  for (let i = 0; i < n; i += 1) await db.run('INSERT INTO daily_logs (user_id, date, water_litres, sleep_hours) VALUES ($1,$2,1.5,6.5)', [u.id, shift(today, -i)]);
};
const subscribe = async (u, plan = 'care', admin = null) => {
  await plans.request(u.id, plan);
  const row = await db.one("SELECT id FROM subscriptions WHERE user_id = $1 AND status = 'requested'", [u.id]);
  assert.equal(await plans.activate(row.id, admin, { months: 1, note: 'test' }), true);
};
const ready = async (over, plan) => { const u = await person(over); await subscribe(u, plan); await plans.setConsent(u.id, true); await logDays(u); return u; };
const symptom = (u, name, daysPresent = 1) => symptomModel.create(u.id, { name, intensity: 'mid', daysPresent });
const doctorFor = async (u) => {
  const du = await person({ name: 'Dr Test Kamal', role: 'clinician', stage: 'general', age: null });
  const cols = await db.sql("SELECT column_name FROM information_schema.columns WHERE table_name = 'doctors' AND is_nullable = 'NO' AND column_default IS NULL AND is_identity = 'NO'");
  const names = cols.map((c) => c.column_name).filter((c) => c !== 'user_id');
  const d = await db.one(`INSERT INTO doctors (user_id${names.map((n) => `, ${n}`).join('')}) SELECT $1${names.map((n) => `, ${n}`).join('')} FROM doctors WHERE id = 1 RETURNING id`, [du.id]);
  doctors.push(d.id);
  if (u) await link(u, d.id);
  return { user: du, id: d.id };
};
const doctors = [];
const link = async (u, doctorId) => {
  const cols = await db.sql("SELECT column_name FROM information_schema.columns WHERE table_name = 'appointments' AND is_nullable = 'NO' AND column_default IS NULL AND is_identity = 'NO'");
  const names = cols.map((c) => c.column_name).filter((c) => !['user_id', 'doctor_id', 'status'].includes(c));
  await db.run(`INSERT INTO appointments (user_id, doctor_id, status${names.map((n) => `, ${n}`).join('')}) SELECT $1, $2, 'accepted'${names.map((n) => `, ${n}`).join('')} FROM appointments LIMIT 1`, [u.id, doctorId]);
};
const usage = (u) => db.sql('SELECT kind, outcome, error, cost_usd::float8 AS cost FROM ai_usage WHERE user_id = $1 ORDER BY id', [u.id]);
const status = async (u) => (await insights.forUser(u, {})).status;

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('free plan, no consent, under 18, unknown age, no key: each says why, nothing is sent', async () => {
  const free = await person(); await logDays(free);
  assert.equal(await status(free), 'plan');
  const no = await person(); await subscribe(no); await logDays(no);
  assert.equal(await status(no), 'consent');
  await db.run("INSERT INTO ai_settings (user_id, consent_at, consent_version) VALUES ($1, now(), 'an-older-notice')", [no.id]);
  assert.equal(await status(no), 'consent');
  assert.equal(await status(await ready({ age: 17 })), 'age');
  assert.equal(await status(await ready({ age: null })), 'age');
  const key = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  assert.equal(await status(free), 'off');
  process.env.ANTHROPIC_API_KEY = key;
  assert.equal(sent.length, 0);
});

test('Care + consent: Haiku is asked once, then the same answer is reused', async () => {
  const u = await ready();
  assert.equal(await status(u), 'ok');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.model, 'claude-haiku-5-5');
  assert.ok(!/Shapla|Begum|01798765432|@example/.test(JSON.stringify(sent[0].body)));
  assert.equal(await status(u), 'ok');
  assert.equal(sent.length, 1);
  const [row] = await usage(u);
  assert.equal(row.outcome, 'ok');
  assert.ok(row.cost > 0);
});

test('a simple symptom stays here: neither model hears of it', async () => {
  const u = await ready(); await doctorFor(u);
  await symptom(u, 'Headache');
  assert.deepEqual(await reviews.consider(u), []);
  await status(u);
  assert.equal(sent.length, 1);
  assert.ok(!/headache/i.test(JSON.stringify(sent[0].body.messages)));
});

test('two tabs at once make one call; the daily limit holds under a rush', async () => {
  const u = await ready();
  await Promise.all([status(u), status(u), status(u)]);
  assert.equal(sent.length, 1);
  const got = await Promise.all(Array.from({ length: 8 }, () => plans.reserve(u.id, 'everyday')));
  assert.equal(got.filter((g) => g.id).length, 2);
  assert.ok(got.filter((g) => !g.id).every((g) => g.why === 'limit'));
});

test('Claude down: rules stay, it does not count, and it is not asked again at once', async () => {
  const u = await ready();
  reply = Object.assign(new TypeError('fetch failed'));
  const out = await insights.forUser(u, { you: [{ title: 'Rule', detail: 'Stays.', tone: 'good' }] });
  assert.equal(out.status, 'unavailable');
  assert.equal(out.panels.you[0].title, 'Rule');
  reply = null;
  const calls = sent.length;
  assert.equal(await status(u), 'unavailable');
  assert.equal(sent.length, calls);
  assert.equal((await plans.overview(u)).used.everydayToday, 0);
});

test('the monthly budget stops every call', async () => {
  const u = await ready();
  const row = await db.one("INSERT INTO ai_usage (kind, outcome, cost_usd) VALUES ('check', 'ok', 5000) RETURNING id");
  assert.equal(await status(u), 'budget');
  assert.equal((await plans.start('call')).why, 'budget');
  await db.run('DELETE FROM ai_usage WHERE id = $1', [row.id]);
  assert.equal(sent.length, 0);
});

test('a symptom that continues → Sonnet → her doctor → only the doctor’s words reach her', async () => {
  const u = await ready(); const doc = await doctorFor(u); const other = await doctorFor(null);
  await symptom(u, 'Headache', 8);
  const [id] = await reviews.consider(u);
  assert.ok(id);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.model, 'claude-sonnet-5-6');
  assert.ok(!/Shapla|Begum|01798765432/.test(JSON.stringify(sent[0].body)));
  // not twice for the same thing
  assert.deepEqual(await reviews.consider(u), []);
  assert.equal(sent.length, 1);

  let hers = await reviews.forMother(u.id);
  assert.equal(hers[0].status, 'waiting');
  assert.ok(!JSON.stringify(hers).includes('AI WORDS'));
  assert.equal((await reviews.forDoctor(other.user.id)).length, 0);
  assert.equal(await reviews.decide(id, other.user.id, { action: 'share', message: 'Not my patient at all.' }), false);
  const [c] = await reviews.forDoctor(doc.user.id);
  assert.ok(c.draft.message.includes('AI WORDS') && c.reasons.length);
  await assert.rejects(reviews.decide(id, doc.user.id, { action: 'share', message: '' }));
  assert.equal(await reviews.decide(id, doc.user.id, { action: 'share', message: 'Come and see me on Sunday.' }), true);
  assert.equal(await reviews.decide(id, doc.user.id, { action: 'close' }), false);
  hers = await reviews.forMother(u.id);
  assert.equal(hers[0].message, 'Come and see me on Sunday.');
  assert.equal(hers[0].doctor, 'Dr Test Kamal');
  const file = JSON.stringify(await accountModel.exportFor(u.id));
  assert.ok(file.includes('Come and see me on Sunday.') && !file.includes('AI WORDS'));
});

test('Sonnet down: the case still reaches the doctor, without a draft', async () => {
  const u = await ready(); const doc = await doctorFor(u);
  await symptom(u, 'Headache', 8);
  reply = new TypeError('fetch failed');
  assert.equal((await reviews.consider(u)).length, 1);
  reply = null;
  const [c] = await reviews.forDoctor(doc.user.id);
  assert.equal(c.draft, null);
  assert.ok(c.reasons.length);
});

test('no doctor → Sonnet is not asked, and she is told', async () => {
  const u = await ready();
  await symptom(u, 'Headache', 8);
  assert.deepEqual(await reviews.consider(u), []);
  assert.equal(sent.length, 0);
  assert.equal((await insights.forUser(u, {})).noDoctor, true);
});

test('self-harm is never sent to either model', async () => {
  const u = await ready(); await doctorFor(u);
  await symptom(u, 'Self harm');
  assert.deepEqual(await reviews.consider(u), []);
  assert.equal(await status(u), 'quiet');
  assert.equal(sent.length, 0);
});

test('taking consent back stops the AI and deletes what it wrote', async () => {
  const u = await ready(); await doctorFor(u);
  await symptom(u, 'Headache', 8);
  await reviews.consider(u); await status(u);
  await plans.setConsent(u.id, false);
  assert.equal(await status(u), 'consent');
  assert.equal(await db.one('SELECT 1 FROM ai_suggestions WHERE user_id = $1', [u.id]), null);
  assert.equal(await db.one("SELECT 1 FROM ai_reviews WHERE user_id = $1 AND status = 'waiting'", [u.id]), null);
});

test('plans: a paid plan ends by itself; renewing early keeps the days left', async () => {
  const u = await person(); await subscribe(u, 'care');
  const first = (await plans.overview(u)).endsAt;
  await subscribe(u, 'care');
  const second = (await plans.overview(u)).endsAt;
  assert.ok(new Date(second) - new Date(first) > 27 * 86400000);
  await db.run("UPDATE subscriptions SET ends_at = now() - interval '1 minute' WHERE user_id = $1 AND status = 'active'", [u.id]);
  assert.equal((await plans.overview(u)).plan, 'free');
  await subscribe(u, 'care-plus');
  assert.equal((await plans.overview(u)).plan, 'care-plus');
  await assert.rejects(plans.request(u.id, 'free'));
});

test('the vaccine file has no name and no date in it', () => {
  const { evaluate } = require('../models/vaccinePlanModel');
  const { asIdentity } = require('../models/ai/privacy');
  const plan = evaluate({
    today, stage: 'parent', answers: {}, records: [], children: [{ id: 1, name: 'Tuntuni', dob: shift(today, -50), gender: 'girl' }],
  });
  const text = JSON.stringify(vaccineAdvice._brief(plan, 'en', asIdentity({ names: ['Shapla Begum', 'Tuntuni'] })));
  assert.ok(text.includes('opensInWeeks') && text.includes('Child 1'), text);
  assert.ok(!/Tuntuni|\d{4}-\d{2}-\d{2}|\d (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/.test(text), text.match(/.{40}(Tuntuni|\d{4}-\d{2}-\d{2}|\d (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)).{20}/)?.[0]);
});

(async () => {
  let failed = 0;
  console.log(`\n  AI plans, limits and reviews (consent ${CONSENT_VERSION})\n`);
  for (const [name, fn] of tests) {
    sent = []; reply = null;
    try { await fn(); console.log(`  ✓ ${name}`); } catch (err) { failed += 1; console.log(`  ✗ ${name}\n    ${err.stack.split('\n').slice(0, 4).join('\n    ')}`); }
  }
  await db.run('DELETE FROM ai_usage WHERE user_id = ANY($1)', [made]);
  await db.run('DELETE FROM appointments WHERE user_id = ANY($1)', [made]);
  await db.run('DELETE FROM doctors WHERE id = ANY($1)', [doctors]);
  await db.run('DELETE FROM users WHERE id = ANY($1)', [made]);
  console.log(`\n  ${tests.length - failed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
})();
