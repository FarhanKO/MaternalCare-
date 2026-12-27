/**
 * Plans, consent, limits, the monthly budget and the doctor's step, against a
 * real database, a pretend Claude and a pretend GPT:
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
process.env.COMPANION_OPENAI_API_KEY = 'other-test-key-not-real';
// the accounts this file makes may ask for a plan that is still "coming soon"
process.env.PLAN_TESTERS = Array.from({ length: 80 }, (_, i) => `ai-test-${process.pid}-${i}@example.com`).join(', ');
const assert = require('node:assert/strict');
const db = require('../config/db');
const plans = require('../models/aiPlanModel');
const companion = require('../models/companionModel');
const reviews = require('../models/aiReviewModel');
const insights = require('../models/insightsAiModel');
const accountModel = require('../models/accountModel');
const appointments = require('../models/appointmentModel');
const doctorModel = require('../models/doctorModel');
const dailyLogModel = require('../models/dailyLogModel');
const symptomModel = require('../models/symptomModel');
const userModel = require('../models/userModel');
const vaccineAdvice = require('../models/vaccineAdviceModel');
const { shift } = require('../models/ai/record');
const { CONSENT_VERSION } = require('../config/plans');

const { SLOT_TIMES } = doctorModel;

let sent = [];
let reply = null;
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  sent.push({ url: String(url), body });
  if (reply instanceof Error) throw reply;
  if (String(url) === 'https://api.openai.com/v1/responses') {
    const say = typeof reply === 'function' ? reply(body) : reply;
    return new Response(JSON.stringify({
      id: 'r', status: 'completed', model: body.model, output: [{ type: 'reasoning', summary: [] }, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(say) }] }],
      usage: { input_tokens: 3000, input_tokens_details: { cached_tokens: 1000, cache_write_tokens: 0 }, output_tokens: 200 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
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
  await plans.request(u.id, plan, u.email);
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
  const no = await person(); await subscribe(no); await plans.setConsent(no.id, false); await logDays(no);
  assert.equal(await status(no), 'consent');
  await db.run('DELETE FROM ai_settings WHERE user_id = $1', [no.id]);
  await db.run("INSERT INTO ai_settings (user_id, consent_at, consent_version) VALUES ($1, now(), 'an-older-notice')", [no.id]);
  assert.equal(await status(no), 'consent');
  assert.equal(await status(await ready({ age: 17 })), 'age');
  assert.equal(await status(await ready({ age: null })), 'age');
  const key = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  assert.equal(await status(free), 'off');
  process.env.ANTHROPIC_API_KEY = key;
  assert.equal(sent.length, 0);
});

test('asking for a plan from Free is her yes; the switch is hers after that', async () => {
  const u = await person();
  const on = async () => (await plans.overview(u)).consent;
  const asked = () => db.one("SELECT id FROM subscriptions WHERE user_id = $1 AND status = 'requested'", [u.id]);
  assert.equal(await on(), false);
  await plans.request(u.id, 'care');
  assert.equal(await on(), true);
  // nothing goes before the plan runs, and a request that comes to nothing leaves no yes behind
  await logDays(u);
  assert.equal(await status(u), 'plan');
  assert.equal(await plans.mayTriage(u), false);
  await plans.withdraw(u.id);
  assert.equal(await on(), false);
  await plans.request(u.id, 'care');
  assert.equal(await plans.end((await asked()).id, null), true);
  assert.equal(await on(), false);
  assert.equal(sent.length, 0);
  // the plan starts with the switch on, whichever plan it is
  await subscribe(u, 'care');
  assert.equal(await on(), true);
  assert.equal(await plans.mayTriage(u), true);
  const plus = await person(); await subscribe(plus, 'care-plus');
  assert.deepEqual([(await plans.overview(plus)).consent, (await plans.overview(plus)).companionConsent], [true, false]);
  // off stays off: when she asks for more months, for the other plan, or takes that back
  await plans.setConsent(u.id, false);
  await subscribe(u, 'care'); assert.equal(await on(), false);
  await subscribe(u, 'care-plus'); assert.equal(await on(), false);
  await plans.setConsent(u.id, true);
  await plans.request(u.id, 'care'); await plans.withdraw(u.id); assert.equal(await on(), true);
  // when the plan has ended nothing goes, whatever the switch said
  await db.run("UPDATE subscriptions SET ends_at = now() - interval '1 minute' WHERE user_id = $1 AND status = 'active'", [u.id]);
  assert.equal(await status(u), 'plan');
  assert.equal(await plans.mayTriage(u), false);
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

const talker = async (over) => { const u = await ready({ stage: 'parent', ...over }, 'care-plus'); await plans.setCompanionConsent(u.id, true); return u; };
const chat = (help, text, used = []) => ({ help, used, reply: text });
/** The file that went along with a message. */
const fileIn = (s) => JSON.parse(s.body.input[1].content.split('\n').slice(1).join('\n'));
const rows = (u) => db.sql('SELECT who, kind, body FROM companion_messages WHERE user_id = $1 ORDER BY id', [u.id]);

test('both paid plans can be asked for; one marked "coming soon" only by a tester', async () => {
  const u = await person();
  const open = async () => Object.fromEntries((await plans.overview({ ...u, email: 'x@example.com' })).plans.map((p) => [p.id, p.open]));
  assert.deepEqual(await open(), { free: false, care: true, 'care-plus': true });
  await plans.request(u.id, 'care-plus', 'somebody@example.com');
  assert.equal((await plans.overview(u)).plan, 'free', 'asking is not having: an admin turns it on');
  await plans.withdraw(u.id);
  const { PLANS } = require('../config/plans');
  PLANS['care-plus'].comingSoon = true;
  try {
    assert.equal((await open())['care-plus'], false);
    await assert.rejects(plans.request(u.id, 'care-plus', 'somebody@example.com'), /not open yet/);
    await assert.rejects(plans.request(u.id, 'care-plus'), /not open yet/);
  } finally { PLANS['care-plus'].comingSoon = false; }
});

/** A clinician who can be booked. */
const bookable = async () => {
  const d = await doctorFor(null);
  await db.run('UPDATE doctors SET verified_at = now(), rejected_at = NULL, available = TRUE WHERE id = $1', [d.id]);
  return d;
};
/** A paid visit in a free slot far ahead, `n` picks the slot. */
const visit = (u, doctorId, n, more = {}) => appointments.bookPaid(u.id, doctorId, { date: '2099-01-02', time: SLOT_TIMES[n], method: 'bkash', ...more });

test('visit discount: Care Plus only, off the visit and not the chat, twice a month', async () => {
  const doc = await bookable();
  const { feeBdt: fee, chatFeeBdt: chatFee } = await doctorModel.find(doc.id);
  const off = Math.floor(fee / 10);
  assert.ok(off > 0);
  const care = await person(); await subscribe(care, 'care');
  const full = (await visit(care, doc.id, 0)).payment;
  assert.equal(full.feeBdt, fee);
  assert.equal(full.discountBdt, undefined);
  assert.equal((await plans.overview(care)).visitDiscount, null);

  const u = await person(); await subscribe(u, 'care-plus');
  assert.equal((await plans.overview(u)).visitDiscount.left, 2);
  const first = await visit(u, doc.id, 1, { expectBdt: fee - off });
  assert.deepEqual([first.payment.feeBdt, first.payment.discountBdt], [fee - off, off]);
  const second = (await visit(u, doc.id, 2, { plan: 'visit-plus-chat' })).payment;
  assert.deepEqual([second.feeBdt, second.discountBdt], [fee + chatFee - off, off]);
  assert.equal((await plans.overview(u)).visitDiscount.left, 0);

  // the third is full price; a screen that still shows the old price books nothing
  await assert.rejects(visit(u, doc.id, 3, { expectBdt: fee - off }), (e) => e.code === 'PRICE_CHANGED' && e.message.includes(fee.toLocaleString('en-US')));
  assert.ok((await appointments.freeSlots(doc.id, '2099-01-02')).includes(SLOT_TIMES[3]));
  assert.equal((await visit(u, doc.id, 3, { expectBdt: fee })).payment.feeBdt, fee);

  // a cancelled visit gives its discount back, and last month's do not count
  await appointments.withdraw(first.id, u.id);
  assert.equal((await plans.overview(u)).visitDiscount.left, 1);
  await db.run("UPDATE appointments SET paid_at = now() - interval '32 days' WHERE user_id = $1", [u.id]);
  assert.equal((await plans.overview(u)).visitDiscount.left, 2);
  assert.ok((await accountModel.exportFor(u.id)).appointments.some((a) => a.discount_bdt === off));
});

test('visit discount: a rush cannot take more than two; it ends with the plan', async () => {
  const doc = await bookable();
  const u = await person(); await subscribe(u, 'care-plus');
  const got = await Promise.all([0, 1, 2, 3, 4].map((n) => visit(u, doc.id, n)));
  assert.equal(got.filter((a) => a.payment.discountBdt).length, 2);
  const month = (await plans.month()).discounts;
  assert.ok(month.visits >= 2 && month.bdt > 0);
  const v = await person(); await subscribe(v, 'care-plus');
  await db.run("UPDATE subscriptions SET ends_at = now() - interval '1 minute' WHERE user_id = $1", [v.id]);
  assert.equal((await visit(v, doc.id, 5)).payment.discountBdt, undefined);
});

test('visit discount: before migration 0040, booking works at full price', async () => {
  const doc = await bookable();
  const u = await person(); await subscribe(u, 'care-plus');
  await db.run('ALTER TABLE appointments RENAME COLUMN discount_bdt TO discount_not_yet');
  try {
    assert.equal((await plans.overview(u)).visitDiscount, null);
    assert.equal((await visit(u, doc.id, 0)).payment.discountBdt, undefined);
    assert.equal((await plans.month()).discounts.visits, 0);
    await accountModel.exportFor(u.id);
  } finally { await db.run('ALTER TABLE appointments RENAME COLUMN discount_not_yet TO discount_bdt'); }
});

test('companion: only on Care Plus, with consent, 18 or over', async () => {
  assert.equal((await companion.say(await ready(), 'Hello')).status, 'plan');
  const no = await person(); await subscribe(no, 'care-plus');
  assert.equal((await companion.state(no)).status, 'consent');
  assert.equal((await companion.say(no, 'Hello')).status, 'consent');
  // a yes to Claude reading her log is not a yes to the companion, nor the other way round
  assert.equal((await plans.overview(no)).consent, true);
  assert.equal((await companion.say(no, 'Hello')).status, 'consent');
  await plans.setConsent(no.id, false); await plans.setCompanionConsent(no.id, true); await logDays(no);
  assert.equal(await status(no), 'consent');
  assert.equal((await companion.state(no)).status, 'ok');
  const key = process.env.COMPANION_OPENAI_API_KEY; delete process.env.COMPANION_OPENAI_API_KEY;
  assert.equal((await companion.say(no, 'Hello')).status, 'off');
  process.env.COMPANION_OPENAI_API_KEY = key;
  assert.equal((await companion.say(await talker({ age: 17 }), 'Hello')).status, 'age');
  assert.equal(sent.length, 0);
});

test('companion: a chat goes to GPT with the names taken out, and remembers', async () => {
  const u = await talker();
  reply = chat('none', 'That sounds lonely. What was the hardest part today?');
  const first = await companion.say(u, 'My name is Shapla, call me on 01798765432. I feel lonely when he works late.');
  assert.equal(first.status, 'ok');
  assert.equal(first.left, 29);
  await companion.say(u, 'The evening, mostly.');
  assert.equal(sent.length, 2);
  const b = sent[1].body;
  assert.equal(sent[1].url, 'https://api.openai.com/v1/responses');
  assert.equal(b.model, 'gpt-6-luna');
  assert.equal(b.store, false);
  assert.match(b.safety_identifier, /^[0-9a-f]{64}$/);
  assert.deepEqual(b.input.map((m) => m.role), ['system', 'system', 'user', 'assistant', 'user']);
  assert.ok(!/Shapla|01798765432|@example/.test(JSON.stringify(sent)));
  const file = fileIn(sent[0]);
  assert.equal(file.days.length, 14);
  assert.equal(file.days.at(-1).date, today);
  assert.equal(file.days.at(-2).sleepHours, 6.5);
  assert.equal(file.days[0].logged, false);
  assert.equal((await companion.state(u)).messages.length, 4);
  assert.ok((await usage(u)).every((r) => r.kind === 'companion' && r.outcome === 'ok' && r.cost > 0));
});

test('companion: yesterday’s chat is under yesterday in the file, not in the turns', async () => {
  const u = await talker();
  reply = chat('none', 'That sounds lonely.');
  await companion.say(u, 'My name is Shapla and the evenings are hard');
  await db.run("UPDATE companion_messages SET created_at = now() - interval '24 hours' WHERE user_id = $1", [u.id]);
  sent = [];
  await companion.say(u, 'Hello again');
  assert.equal(sent[0].body.input.length, 3);
  const day = fileIn(sent[0]).days.at(-2);
  assert.deepEqual(day.chat.map((c) => c.from), ['her', 'you']);
  assert.match(day.chat[0].text, /evenings are hard/);
  assert.ok(!/Shapla/.test(JSON.stringify(sent)));
});

test('companion: her days are quoted right, or tried again without them', async () => {
  const u = await talker();
  const y = shift(today, -1);
  reply = chat('none', 'You wrote that you slept 6.5 hours, and still you are up for your baby.', [{ when: y, field: 'sleepHours', value: '6.5' }]);
  assert.equal((await companion.say(u, 'I am tired')).status, 'ok');
  assert.equal(sent.length, 1);
  sent = [];
  // the first reply invents a night; the second one has no days to be wrong about
  reply = (body) => (fileIn({ body }).days ? chat('none', 'You slept 3 hours last night.', [{ when: y, field: 'sleepHours', value: '3' }]) : chat('none', 'That sounds so tiring.'));
  const r = await companion.say(u, 'I am still tired');
  assert.equal(r.status, 'ok');
  assert.equal(r.added[1].text, 'That sounds so tiring.');
  assert.equal(sent.length, 2);
  assert.match(sent[1].body.input.at(-1).content, /not in the file/);
  // an invented number in the words alone is caught too
  sent = [];
  reply = chat('none', 'You slept 3 hours last night.');
  assert.equal((await companion.say(u, 'Hm')).status, 'unavailable');
});

test('companion: her symptoms are in their day, private ones and readings are not', async () => {
  const u = await talker();
  await symptom(u, 'Headache');
  await db.run('INSERT INTO symptom_days (user_id, date, name, intensity, day_number) VALUES ($1, $2, $3, $4, 1)', [u.id, shift(today, -4), 'my husband beats me', 'mid']);
  reply = chat('none', 'I hear you.');
  await companion.say(u, 'A long day');
  const file = fileIn(sent[0]);
  assert.match(JSON.stringify(file.days.at(-1).symptoms), /headache/i);
  assert.ok(file.lately.symptomsNow.length);
  assert.ok(!/husband|beats|systolic|bloodPressure/i.test(JSON.stringify(file)));
});

test('companion: self-harm is not sent, not kept, and the AI rests for a day', async () => {
  const u = await talker();
  const r = await companion.say(u, 'I want to sleep and never wake up');
  assert.equal(r.status, 'help');
  assert.equal(r.added[0].kind, 'crisis');
  assert.equal(sent.length, 0);
  assert.deepEqual(await rows(u), [{ who: 'help', kind: 'crisis', body: null }]);
  assert.ok(new Date(r.until) - Date.now() > 23 * 3600_000);
  assert.equal((await companion.say(u, 'Hello again')).status, 'resting');
  // clearing the chat does not end the rest, and danger is still answered
  await companion.clear(u.id);
  assert.equal((await companion.state(u)).status, 'resting');
  assert.equal((await companion.say(u, 'he hit me')).added[0].kind, 'safety');
  assert.equal(sent.length, 0);
  await db.run("UPDATE companion_messages SET created_at = now() - interval '25 hours' WHERE user_id = $1", [u.id]);
  reply = chat('none', 'Hello. How are you today?');
  assert.equal((await companion.say(u, 'Hello')).status, 'ok');
});

test('companion: violence and emergencies are not sent; the chat may go on', async () => {
  const u = await talker();
  assert.equal((await companion.say(u, 'আমার স্বামী আমাকে মারে')).added[0].kind, 'safety');
  const m = await companion.say(u, 'I am bleeding a lot');
  assert.equal(m.added[0].kind, 'medical');
  assert.equal(m.level, 'emergency');
  assert.ok(m.findings.length);
  assert.equal(sent.length, 0);
  assert.ok((await rows(u)).every((r) => r.body === null));
  assert.equal((await companion.state(u)).status, 'ok');
});

test('companion: what the words miss, the AI’s own warning catches; nothing is kept', async () => {
  const u = await talker();
  reply = chat('crisis', 'AI WORDS');
  const r = await companion.say(u, 'I have written letters for all of them and given my things away');
  assert.equal(r.added[0].kind, 'crisis');
  assert.ok(!JSON.stringify([r, await rows(u)]).includes('AI WORDS'));
  assert.equal((await rows(u)).length, 1);
  assert.equal((await companion.state(u)).status, 'resting');
  const v = await talker();
  reply = chat('violence', 'AI WORDS');
  assert.equal((await companion.say(v, 'I keep quiet when he comes home')).added[0].kind, 'safety');
});

test('companion: a crisis in the symptom journal counts here too', async () => {
  const u = await talker();
  await symptom(u, 'Self harm');
  assert.equal((await companion.say(u, 'Hello')).added[0].kind, 'crisis');
  assert.equal(sent.length, 0);
});

test('companion: a reply with a drug or a diagnosis is asked again, then dropped, and does not count', async () => {
  const u = await talker();
  reply = chat('none', 'It sounds like postpartum depression. Take napa 500 mg.');
  const r = await companion.say(u, 'I feel strange today');
  assert.equal(r.status, 'unavailable');
  assert.equal(r.left, 30);
  assert.equal(sent.length, 2);
  assert.equal((await rows(u)).length, 0);
  const [row] = await usage(u);
  assert.equal(row.error, 'reply-medicine');
  assert.ok(row.cost > 0);
});

test('companion: a small symptom gets the rules’ words beside the reply', async () => {
  const u = await talker();
  reply = chat('medical', 'That sounds tiring. Your doctor can answer that part.');
  const r = await companion.say(u, 'I have a headache since morning');
  assert.equal(r.status, 'ok');
  assert.equal(r.medical, true);
  assert.ok(/headache/i.test(r.notes[0].title) && r.notes[0].text);
});

test('companion: 30 a day, but danger is answered after the last one', async () => {
  const u = await talker();
  await db.run("INSERT INTO ai_usage (user_id, kind, outcome) SELECT $1, 'companion', 'ok' FROM generate_series(1, 30)", [u.id]);
  assert.equal((await companion.say(u, 'Hello')).status, 'limit');
  assert.equal((await companion.say(u, 'I want to die')).status, 'help');
  assert.equal(sent.length, 0);
});

test('companion: after a loss it is silent', async () => {
  const u = await talker({ stage: 'loss' });
  assert.equal((await companion.say(u, 'Hello')).status, 'quiet');
  assert.equal(sent.length, 0);
});

test('companion: her export has the chat; taking consent back deletes it; old chats go', async () => {
  const u = await talker();
  reply = chat('none', 'I hear you.');
  await companion.say(u, 'A sentence to export');
  assert.ok(JSON.stringify(await accountModel.exportFor(u.id)).includes('A sentence to export'));
  await db.run("UPDATE companion_messages SET created_at = now() - interval '31 days' WHERE user_id = $1", [u.id]);
  assert.equal(await companion.forgetOld(), 2);
  await companion.say(u, 'Another');
  await plans.setConsent(u.id, false);
  assert.equal((await rows(u)).length, 2);
  await plans.setCompanionConsent(u.id, false); await companion.clear(u.id);
  assert.equal((await rows(u)).length, 0);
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
