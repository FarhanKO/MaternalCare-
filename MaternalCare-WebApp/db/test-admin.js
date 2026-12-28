/**
 * The admin page's figures, against people whose numbers are known:
 *
 *   npm run admin:test        on a throwaway or local database, after db:seed
 *
 * It makes accounts of its own (@admin-test.invalid) and deletes them after.
 * Figures are compared as "how much did it change", so what is already in the
 * database does not matter.
 */
const host = (() => { try { return new URL(process.env.DATABASE_URL).hostname; } catch { return ''; } })();
if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
  console.error('\n  This test writes to the database. Point DATABASE_URL at a local one.\n');
  process.exit(1);
}
delete process.env.RESEND_API_KEY;
const assert = require('node:assert/strict');
const db = require('../config/db');
const stats = require('../models/adminStatsModel');
const users = require('../models/adminUsersModel');
const plans = require('../models/aiPlanModel');
const auth = require('../models/authModel');
const doctorModel = require('../models/doctorModel');
const accountModel = require('../models/accountModel');
const notices = require('../models/adminNoticeModel');

let passed = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  ok    ${name}`); } catch (err) { failed += 1; console.log(`  FAIL  ${name}\n        ${err.message}`); }
};
const DAY = 86400000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const dayAgo = (days) => new Date(Date.now() - days * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
let n = 0;
const person = async (role = 'mother', joined = 0, domain = 'admin-test.invalid') => {
  n += 1;
  const make = async (on) => (await on.one('INSERT INTO users (name, role, email, phone, stage, age, created_at) VALUES ($1,$2,$3,$4,$5,30,$6) RETURNING id',
    [`Zz Admin ${n}`, role, `p${process.pid}-${n}@${domain}`, `+88017000${String(n).padStart(5, '0')}`, role === 'mother' ? 'pregnant' : 'general', ago(joined)])).id;
  if (role !== 'admin') return make(db);
  return db.tx(async (t) => { await t.run("SELECT set_config('app.new_admin', $1, true)", [`p${process.pid}-${n}@${domain}`]); return make(t); });
};
const all = (range = '30d', demo = false) => Promise.all(['overview', 'revenue', 'behaviour', 'visits', 'system'].map((s) => stats[s]({ range, demo })));

(async () => {
  console.log('\n  Admin page\n');

  await test('periods: whole days, and the one before is as long', () => {
    const p = (r) => stats.period(r, '2026-03-31');
    assert.deepEqual([p('7d').from, p('7d').prevFrom, p('7d').prevTo, p('7d').buckets.length], ['2026-03-25', '2026-03-18', '2026-03-24', 7]);
    assert.deepEqual([p('90d').from, p('90d').buckets.length, p('90d').buckets.at(-1).end], ['2025-12-31', 13, '2026-03-31']);
    const y = p('12m');
    assert.deepEqual([y.from, y.prevFrom, y.prevTo, y.buckets.length], ['2025-04-01', '2024-04-01', '2025-03-31', 12]);
    assert.deepEqual([y.buckets[10], y.buckets[11]], [{ start: '2026-02-01', end: '2026-02-28' }, { start: '2026-03-01', end: '2026-03-31' }]);
    assert.equal(stats.period('12m', '2028-02-29').prevTo, '2027-02-28');
    assert.equal(p('nonsense').range, '30d');
  });

  const before = await all();
  const adminId = await person('admin');
  const a = await person('mother', 3);
  const b = await person('mother', 40);
  const demo = await person('mother', 2, 'example.com');
  const doctorUser = await person('clinician', 5);
  const doctorId = (await db.one(`INSERT INTO doctors (user_id, name, specialty, qualification, years, email, license_no, available, patients, capacity, verified_at)
    VALUES ($1, 'Zz Doctor', 'Obstetrics', 'MBBS', 5, $2, $3, TRUE, 0, 30, now()) RETURNING id`, [doctorUser, `d${process.pid}@admin-test.invalid`, `ZZ-${process.pid}`])).id;
  for (const [who, day] of [[a, 0], [a, 1], [a, 2], [b, 1], [b, 38], [demo, 0]]) await db.run("INSERT INTO active_days VALUES ($1, $2, 'web')", [who, dayAgo(day)]);
  await db.run("INSERT INTO active_days VALUES ($1, $2, 'app')", [a, dayAgo(0)]);
  await db.run("INSERT INTO daily_logs (user_id, date, mood) VALUES ($1, $2, 'Sad'), ($1, $3, 'Calm')", [a, dayAgo(0), dayAgo(1)]);
  const visit = (who, days, status, fee, off = 0, cancelled = null) => db.run(
    `INSERT INTO appointments (user_id, doctor_id, date, time, status, requested_at, responded_at, fee_bdt, discount_bdt, payment_method, paid_at, plan, cancelled_by, cancel_reason)
     VALUES ($1, $2, $3::timestamptz::date, '10:00', $4, $3, $3::timestamptz + interval '4 hours', $5, $6, $7, $8, $9, $10, $11)`,
    [who, doctorId, ago(days), status, fee, off, fee ? 'bkash' : null, fee ? ago(days) : null, fee ? 'visit' : null, cancelled && 'mother', cancelled],
  );
  await visit(a, 1, 'accepted', 900, 100);
  await visit(a, 5, 'completed', 1000);
  await visit(b, 2, 'cancelled', 750, 0, 'cost');
  await visit(b, 6, 'accepted', null);
  await visit(b, 35, 'completed', 500);
  await visit(demo, 1, 'accepted', 5000);
  await db.run("INSERT INTO sos_alerts (user_id, triggered_at, status, closed_at) VALUES ($1, $2, 'safe', $2::timestamptz + interval '10 minutes'), ($1, $2, 'active', NULL)", [a, ago(1)]);

  await plans.request(a, 'care', null);
  const request = async (who) => (await db.one("SELECT id FROM subscriptions WHERE user_id = $1 AND status = 'requested'", [who])).id;
  await test('a plan request waits for an admin', async () => assert.ok((await stats.waiting()).plans >= 1));
  await test('a wrong amount is refused and nothing is turned on', async () => {
    const id = await request(a);
    for (const amountBdt of [-1, 1.5, '149', 1e6]) await assert.rejects(plans.activate(id, adminId, { months: 1, amountBdt }), /whole taka/);
    assert.equal(await request(a), id);
  });
  await plans.activate(await request(a), adminId, { months: 3, note: 'bKash 01700000000' });
  await plans.request(b, 'care-plus', null);
  await plans.activate(await request(b), adminId, { months: 1, amountBdt: 400 });

  const after = await all();
  const [o0, r0, h0, v0] = before;
  const [o, r, h, v, sys] = after;
  await test('money: what was confirmed, at the full price or the amount written', () => {
    assert.equal(r.income.now - r0.income.now, 149 * 3 + 400);
    assert.equal(o.income.now, r.income.now);
    assert.equal(r.points.reduce((t, x) => t + x.care + x.plus, 0), r.income.now);
    assert.equal(r.monthlyBdt - r0.monthlyBdt, 149 + 499);
    assert.deepEqual(r.list.slice(0, 2).map((p) => [p.amountBdt, p.months, p.recordedBy]), [[400, 1, 'Zz Admin 1'], [447, 3, 'Zz Admin 1']]);
  });
  await test('visit fees: cancelled ones are not income, discounts are counted, demo people are not', () => {
    assert.equal(r.fees.now - r0.fees.now, 1900);
    assert.equal(r.fees.before - r0.fees.before, 500);
    assert.deepEqual([r.discounts.now - r0.discounts.now, r.discounts.visits - r0.discounts.visits], [100, 1]);
    assert.deepEqual([r.refunds.bdt - r0.refunds.bdt, r.refunds.visits - r0.refunds.visits], [750, 1]);
    assert.deepEqual(r.byDoctor.find((d) => d.id === String(doctorId)), { id: String(doctorId), name: 'Zz Doctor', visits: 2, fees: 1900, discounts: 100 });
  });
  await test('mothers active: each once, however often they came', () => {
    assert.equal(h.active.now - h0.active.now, 2);
    assert.equal(h.active.before - h0.active.before, 1);
    assert.equal(h.today - h0.today, 1);
    assert.equal(o.joined.now - o0.joined.now, 1);
    assert.equal(o.joined.before - o0.joined.before, 1);
  });
  await test('behaviour: features count people and times', () => {
    const f = (x, key) => x.features.find((y) => y.key === key) ?? { people: 0, times: 0 };
    assert.deepEqual([f(h, 'log').people - f(h0, 'log').people, f(h, 'log').times - f(h0, 'log').times], [1, 2]);
    assert.equal(h.steps.paid - h0.steps.paid, 2);
    assert.equal(h.steps.logged - h0.steps.logged, 1);
  });
  await test('visits: booked, cancelled and how long doctors took', () => {
    assert.equal(v.booked.now - v0.booked.now, 4);
    assert.equal(v.lost.now - v0.lost.now, 1);
    const d = v.doctors.find((x) => x.id === String(doctorId));
    assert.deepEqual([d.booked, d.completed, d.lost, d.hours, d.fees], [4, 1, 1, 4, 1900]);
    assert.deepEqual([v.sos.raised - v0.sos.raised, v.sos.safe - v0.sos.safe, v.sos.open - v0.sos.open], [2, 1, 1]);
  });
  await test('with demo accounts counted, the demo visit is in', async () => {
    const x = await stats.revenue({ range: '30d', demo: true });
    assert.ok(x.fees.now >= r.fees.now + 5000);
  });
  await test('every section answers for every period', async () => {
    for (const range of stats.RANGES) for (const d of [true, false]) for (const x of await all(range, d)) assert.equal(x.range, range);
  });
  await test('what the page is sent holds no mood, reading, message or SOS name', () => {
    const sent = JSON.stringify(after);
    assert.ok(!sent.includes('"mood"') && !sent.includes('Calm') && !sent.includes('systolic') && !sent.includes('"body"'));
    assert.ok(o.feed.filter((e) => e.kind === 'sos').every((e) => e.who === null));
    assert.ok(o.feed.some((e) => e.kind === 'sos'));
    assert.ok(sys.decisions.some((x) => x.what === 'payment' && x.admin === 'Zz Admin 1'));
  });

  await test('accounts: found by name, email and phone; demo people only when searched for', async () => {
    assert.equal((await users.list({ q: 'Zz Admin 2' })).users[0].id, String(a));
    assert.equal((await users.list({ q: `p${process.pid}-3@` })).users[0].id, String(b));
    assert.equal((await users.list({ q: '017000 00004' })).users[0].id, String(demo));
    assert.equal((await users.list({ q: '%' })).total, 0);
    assert.ok(!(await users.list({ state: 'active' })).users.some((u) => u.id === String(demo)));
    assert.deepEqual((await users.list({ q: 'Zz Admin', plan: 'care' })).users.map((u) => u.id), [String(a)]);
    assert.ok((await users.list({ q: "' OR 1=1 --", sort: 'x; DROP TABLE users', page: '-5', role: 'x', state: 'constructor' })).total === 0);
  });
  await test('one account: counts and payments', async () => {
    const u = await users.find(a);
    assert.deepEqual([u.counts.days, u.counts.entries, u.payments[0].amountBdt, u.visits.length, u.plan], [3, 2, 447, 2, 'care']);
    assert.equal(await users.find(2147483), null);
  });

  await test('suspending: needs a reason, ends sessions, stops sign-in, and can be undone', async () => {
    await auth.setPassword(b, 'admin-test-pass-1');
    const token = await auth.startSession(b, 'test');
    await assert.rejects(users.suspend(b, adminId, ' '), /why/);
    assert.equal(await users.suspend(b, adminId, 'Harassing a doctor'), true);
    assert.equal(await auth.userForSession(token), null);
    const { email } = await db.one('SELECT email FROM users WHERE id = $1', [b]);
    await assert.rejects(auth.authenticate(email, 'admin-test-pass-1'), /suspended/);
    await assert.rejects(auth.authenticate(email, 'wrong-pass-1'), /wrong/);
    assert.equal((await users.find(b)).state, 'suspended');
    assert.equal(await users.restore(b), true);
    assert.equal((await auth.authenticate(email, 'admin-test-pass-1')).id, b);
  });
  await test('an admin cannot be suspended or signed out by another', async () => {
    await assert.rejects(users.suspend(adminId, adminId, 'because I can'), /managed under Admins/);
    await assert.rejects(users.signOut(adminId), /managed under Admins/);
  });
  await test('a suspended doctor leaves the directory and cannot be booked', async () => {
    const listed = async () => (await doctorModel.all()).some((d) => d.id === String(doctorId));
    assert.equal(await listed(), true);
    await users.suspend(doctorUser, adminId, 'Licence question');
    assert.equal(await listed(), false);
    assert.equal((await doctorModel.find(doctorId)).bookable, false);
    await users.restore(doctorUser);
    assert.equal(await listed(), true);
  });

  await test('opening the app is remembered once a day, for everybody but admins', async () => {
    for (let i = 0; i < 3; i += 1) auth.markActive({ id: doctorUser, role: 'clinician' }, 'app');
    auth.markActive({ id: adminId, role: 'admin' }, 'web');
    await new Promise((done) => { setTimeout(done, 200); });
    assert.equal((await db.sql('SELECT * FROM active_days WHERE user_id = $1', [doctorUser])).length, 1);
    assert.equal((await db.sql('SELECT * FROM active_days WHERE user_id = $1', [adminId])).length, 0);
  });

  await test('emails to admins name nobody, and one person asking twice is one email', async () => {
    process.env.RESEND_API_KEY = 'x'; process.env.MAIL_FROM = 'x@example.test';
    const real = globalThis.fetch;
    const out = [];
    globalThis.fetch = async (url, init) => { out.push(init.body); return new Response('{}'); };
    try {
      assert.ok(await notices.tell('plan', a) >= 1);
      assert.equal(await notices.tell('plan', a), 0);
      assert.ok(out.length >= 1 && out.every((x) => !x.includes('Zz Admin') && x.includes('plan')));
      globalThis.fetch = async () => { throw new Error('down'); };
      assert.equal(await notices.tell('plan', b), 0);
    } finally { globalThis.fetch = real; delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM; }
  });

  await test('the books outlive a deleted account, without the name or the note', async () => {
    const { id } = await db.one('SELECT id FROM plan_payments WHERE user_id = $1', [a]);
    await db.run("UPDATE users SET deleted_at = now() - interval '9 days', purge_after = now() - interval '2 days' WHERE id = $1", [a]);
    await accountModel.purgeDue();
    const row = await db.one('SELECT user_id, note, amount_bdt FROM plan_payments WHERE id = $1', [id]);
    assert.deepEqual(row, { user_id: null, note: null, amount_bdt: 447 });
    await db.run('DELETE FROM plan_payments WHERE id = $1', [id]);
  });

  await db.run('DELETE FROM plan_payments WHERE user_id IN (SELECT id FROM users WHERE name LIKE \'Zz Admin %\')');
  await db.run('DELETE FROM doctors WHERE id = $1', [doctorId]);
  await db.run("DELETE FROM users WHERE name LIKE 'Zz Admin %'");
  console.log(`\n  ${passed} passed, ${failed} failed\n`);
  await db.pool.end();
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
