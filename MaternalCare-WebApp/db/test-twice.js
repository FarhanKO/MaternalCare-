/**
 * Pressing twice: one account for one email, one payment, one visit, one SOS.
 *
 *   npm run twice:test        on a throwaway or local database, after db:seed
 *
 * "At once" here is really at once: the requests are sent together, so they
 * race in the database as two taps would. It makes accounts of its own
 * (@twice-test.invalid) and deletes them after.
 */
const host = (() => { try { return new URL(process.env.DATABASE_URL).hostname; } catch { return ''; } })();
if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
  console.error('\n  This test writes to the database. Point DATABASE_URL at a local one.\n');
  process.exit(1);
}
delete process.env.RESEND_API_KEY;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const db = require('../config/db');
const users = require('../models/userModel');
const doctors = require('../models/doctorModel');
const visits = require('../models/appointmentModel');
const sos = require('../models/sosModel');
const auth = require('../models/authModel');
const once = require('../middleware/once');

const TERMS = /TERMS_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '../frontend/src/data/terms.ts'), 'utf8'))[1];
const DAY = '2099-03-03';
const PASSWORD = 'twice-test-only-1';
let passed = 0;
let failed = 0;
async function test(name, run) {
  try { await run(); passed += 1; console.log(`  ok    ${name}`); }
  catch (err) { failed += 1; console.log(`  FAIL  ${name}\n        ${err.stack}`); }
}
const sweep = () => db.run("DELETE FROM users WHERE email LIKE '%@twice-test.invalid'");
const mother = (name) => users.registerMother({ name: 'Twice Test', email: `${name}@twice-test.invalid`, password: PASSWORD, stage: 'planning', acceptedTerms: TERMS });
const count = async (table, where, values) => (await db.one(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, values)).n;
const settled = async (...work) => (await Promise.allSettled(work)).map((r) => (r.status === 'fulfilled' ? r.value : r.reason));

(async () => {
  await sweep();
  const doctor = (await db.one('SELECT id FROM doctors WHERE verified_at IS NOT NULL ORDER BY id LIMIT 1')).id;
  await db.run('DELETE FROM appointments WHERE date = $1', [DAY]);
  const [t1, t2, t3, t4, t5, t6] = doctors.SLOT_TIMES;
  const pay = (id, time) => visits.bookPaid(id, doctor, { date: DAY, time, method: 'bkash', plan: 'visit' });

  try {
    await test('one email opens one account, however it is typed and even at once', async () => {
      const both = await settled(mother('same'), mother('SAME'));
      assert.equal(both.filter((r) => r.id).length, 1);
      const refused = both.find((r) => !r.id);
      assert.deepEqual([refused.code, refused.field], ['INVALID_REGISTRATION', 'email']);
      assert.match(refused.message, /already has an account/);
      assert.equal(refused.emailTaken, true);
      await assert.rejects(mother(' Same'), { field: 'email' });
      assert.equal(await count('users', 'lower(email) = $1', ['same@twice-test.invalid']), 1);
      await assert.rejects(db.run("INSERT INTO users (name, role, email) VALUES ('Dr Twice', 'clinician', 'Same@twice-test.invalid')"), { code: '23505' });
    });

    const a = await mother('a');
    const b = await mother('b');

    await test('paying twice at once is one visit and one payment', async () => {
      const [x, y] = await settled(pay(a.id, t1), pay(a.id, t1));
      assert.ok(x.id && x.id === y.id, `${x.message} / ${y.message}`);
      assert.equal(await count('appointments', 'user_id = $1 AND paid_at IS NOT NULL', [a.id]), 1);
    });
    await test('paying again after the first has gone through shows the same visit', async () => {
      const first = await visits.requestsFor(a.id);
      assert.equal((await pay(a.id, t1)).id, first[0].id);
      assert.equal(await count('appointments', 'user_id = $1', [a.id]), 1);
    });
    await test('two mothers paying for the same time: one has it, the other pays nothing', async () => {
      const all = await settled(...Array.from({ length: 12 }, (_, i) => pay(i % 2 ? a.id : b.id, t2)));
      assert.equal(await count('appointments', 'doctor_id = $1 AND date = $2 AND time = $3', [doctor, DAY, t2]), 1);
      const refused = all.filter((r) => r instanceof Error);
      assert.ok(refused.length === 6 && refused.every((r) => r.code === 'SLOT_TAKEN' && r.alternatives.length));
    });
    await test('asking for a visit twice at once is one request', async () => {
      const ask = () => visits.request(b.id, doctor, { date: DAY, time: t3 });
      const [x, y] = await settled(ask(), ask());
      assert.ok(x.id && x.id === y.id, `${x.message} / ${y.message}`);
    });
    await test('two visits moved to the same time: one moves', async () => {
      const [m, n] = [await pay(a.id, t4), await pay(b.id, t5)];
      const all = await settled(visits.reschedule(m.id, { by: 'mother', userId: a.id, date: DAY, time: t6 }), visits.reschedule(n.id, { by: 'mother', userId: b.id, date: DAY, time: t6 }));
      assert.equal(all.filter((r) => r?.code === 'SLOT_TAKEN').length, 1);
      assert.equal(await count('appointments', 'doctor_id = $1 AND date = $2 AND time = $3', [doctor, DAY, t6]), 1);
    });
    await test('SOS pressed three times at once is one alert', async () => {
      const all = await settled(sos.trigger(a.id), sos.trigger(a.id), sos.trigger(a.id));
      assert.equal(new Set(all.map((r) => r.id)).size, 1);
      assert.equal(await count('sos_alerts', 'user_id = $1', [a.id]), 1);
    });

    await test('any other button, through the address the app uses', async () => {
      const token = await auth.startSession(b.id, 'test');
      const app = express().use(express.json()).use(require('../middleware/session').attach()).use('/api', require('../routes/api'));
      const server = app.listen(0);
      const send = async (method, to, body) => {
        const r = await fetch(`http://127.0.0.1:${server.address().port}/api${to}`, { method, headers: { 'Content-Type': 'application/json', 'X-Client': 'android', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
        return { status: r.status, body: await r.json().catch(() => null) };
      };
      try {
        const words = { kind: 'idea', message: 'Pressed twice in the test' };
        const kinds = require('../models/feedbackModel').KINDS;
        words.kind = kinds[0];
        const [x, y] = await Promise.all([send('POST', '/feedback', words), send('POST', '/feedback', words)]);
        const z = await send('POST', '/feedback', words);
        assert.deepEqual([x.status, y.status, z.status], [201, 201, 201]);
        assert.deepEqual([y.body, z.body], [x.body, x.body]);
        assert.equal(await count('feedback', 'user_id = $1', [b.id]), 1);
        await send('POST', '/feedback', { ...words, message: 'Something else this time' });
        assert.equal(await count('feedback', 'user_id = $1', [b.id]), 2);
        // a glass of water twice is two glasses
        const glass = { waterLitres: 0.25 };
        await Promise.all([send('POST', '/daily-log/quick', glass), send('POST', '/daily-log/quick', glass)]);
      } finally { server.close(); }
    });

    await test('a refusal is not remembered, a new action clears it, and each person is apart', async () => {
      let runs = 0;
      const guard = once();
      const press = (user, body, { status = 200, method = 'POST', url = '/x', slow = 5 } = {}) => new Promise((done) => {
        const res = { statusCode: 200, status(s) { this.statusCode = s; return this; }, once() {}, json(j) { done({ status: this.statusCode, body: j }); return this; } };
        guard({ method, body, path: url, originalUrl: url, user: { id: user } }, res, () => { runs += 1; const r = runs; setTimeout(() => res.status(status).json({ r }), slow); });
      });
      await press(1, { a: 1 }, { status: 400 }); await press(1, { a: 1 }); assert.equal(runs, 2);
      await press(1, { a: 1 }); assert.equal(runs, 2);
      await press(2, { a: 1 }); assert.equal(runs, 3);
      await press(1, {}, { method: 'DELETE' }); await press(1, { a: 1 }); assert.equal(runs, 5);
      await press(1, { m: 'ok' }, { url: '/messages' }); await press(1, { m: 'ok' }, { url: '/messages' }); assert.equal(runs, 7);
      await Promise.all([press(1, { m: 'hi' }, { url: '/messages' }), press(1, { m: 'hi' }, { url: '/messages' })]); assert.equal(runs, 8);
      await Promise.all([press(1, {}, { url: '/daily-log/quick' }), press(1, {}, { url: '/daily-log/quick' })]); assert.equal(runs, 10);
    });
  } finally {
    await db.run('DELETE FROM appointments WHERE date = $1', [DAY]);
    await sweep();
  }
  console.log(`\n  ${passed} passed${failed ? `, ${failed} failed` : ''}\n`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
