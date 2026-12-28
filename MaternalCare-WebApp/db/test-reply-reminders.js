/**
 * A doctor is told when a patient writes, and reminded while nobody answers.
 * Nothing is sent: the push and the email are written down here instead.
 *
 *   npm run replies:test        (needs a migrated and seeded database)
 */
const assert = require('node:assert/strict');
const db = require('../config/db');
const mail = require('../config/mail');
const push = require('../models/pushModel');
const messages = require('../models/messageModel');
const replies = require('../models/replyReminderModel');

let passed = 0; let failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  ok    ${name}`); } catch (err) { failed += 1; console.log(`  FAIL  ${name}\n        ${err.message}`); }
};

const pushed = []; const mailed = [];
let devices = 1;
push.sendToUser = async (userId, payload) => { pushed.push({ userId, ...payload }); return { devices, delivered: devices }; };
mail.send = async (m) => { mailed.push(m); return true; };
const cleared = () => { pushed.length = 0; mailed.length = 0; };

const NOON = new Date('2026-12-28T06:00:00Z');       // 12:00 in Dhaka
const NIGHT = new Date('2026-12-28T20:00:00Z');      // 02:00 in Dhaka

(async () => {
  console.log('\n  Messages waiting for a doctor\n');
  await db.run("DELETE FROM users WHERE email LIKE '%@reply-test.invalid'");
  const person = async (role, tag) => (await db.one("INSERT INTO users (name, role, email, stage) VALUES ('Zz Person', $1, $2, 'general') RETURNING id", [role, `${tag}@reply-test.invalid`])).id;
  const doctorUser = await person('clinician', 'doctor');
  const doctor = (await db.one("INSERT INTO doctors (user_id, name, specialty, qualification, years, capacity, email, verified_at) VALUES ($1, 'Dr. Zz', 'Zz', 'MBBS', 5, 10, 'doctor@reply-test.invalid', now()) RETURNING id", [doctorUser])).id;
  const patient = async (tag) => {
    const id = await person('mother', tag);
    await db.run("INSERT INTO appointments (user_id, doctor_id, date, time, reason, status, requested_at) VALUES ($1, $2, CURRENT_DATE, '09:00', 't', 'accepted', now())", [id, doctor]);
    return id;
  };
  const a = await patient('a'); const b = await patient('b');
  const say = async (who, from, hoursAgo = 0) => {
    const m = await messages.send(who, doctor, from, 'hello there');
    await db.run('UPDATE messages SET sent_at = now() - make_interval(mins => $2) WHERE id = $1', [m.id, Math.round(hoursAgo * 60)]);
    return m.id;
  };

  await test('told at once, once for several lines, and again after she has been read', async () => {
    await replies.wrote(a, doctor, await say(a, 'mother'));
    await replies.wrote(a, doctor, await say(a, 'mother'));
    assert.equal(pushed.length, 1);
    assert.equal(pushed[0].userId, doctorUser); assert.equal(pushed[0].url, '/doctor?tab=requests');
    assert.doesNotMatch(JSON.stringify(pushed[0]), /Zz Person|hello/, 'a lock screen names nobody');
    await messages.markRead(a, doctor, 'doctor');
    await replies.wrote(a, doctor, await say(a, 'mother'));
    assert.equal(pushed.length, 2);
  });
  await test('she is told when her doctor answers, once for several lines', async () => {
    cleared();
    await replies.answered(a, doctor, await say(a, 'doctor'));
    await replies.answered(a, doctor, await say(a, 'doctor'));
    assert.equal(pushed.length, 1); assert.equal(pushed[0].userId, a);
  });
  await test('no reminder before three hours, nor at night', async () => {
    cleared(); await db.run('DELETE FROM messages WHERE doctor_id = $1', [doctor]);
    await say(a, 'mother', 2); assert.equal(await replies.remind(NOON), 0);
    await say(a, 'mother', 4); assert.equal(await replies.remind(NIGHT), 0);
    assert.equal(pushed.length, 0);
  });
  await test('one reminder for everybody waiting, then none for the rest of the day', async () => {
    await say(b, 'mother', 5);
    assert.equal(await replies.remind(NOON), 1);
    assert.equal(pushed.length, 1); assert.match(pushed[0].title, /^2 patients are waiting/); assert.equal(mailed.length, 0);
    assert.equal(await replies.remind(NOON), 0);
  });
  await test('the next day only those still unanswered; an email when no device can be reached', async () => {
    cleared(); devices = 0;
    await say(b, 'doctor', 1);
    await db.run("UPDATE reply_reminders SET reminded_at = now() - interval '21 hours'");
    assert.equal(await replies.remind(NOON), 1);
    assert.match(pushed[0].title, /^A patient is waiting/);
    assert.equal(mailed.length, 1); assert.equal(mailed[0].to, 'doctor@reply-test.invalid');
    assert.doesNotMatch(JSON.stringify(mailed[0]), /Zz Person|hello/);
  });
  await test('two days after her last line it stops, and so it does when care has ended', async () => {
    cleared(); await db.run('DELETE FROM reply_reminders');
    await db.run("UPDATE messages SET sent_at = now() - interval '50 hours' WHERE user_id = $1", [a]);
    assert.equal(await replies.remind(NOON), 0);
    await say(a, 'mother', 4);
    await db.run("UPDATE appointments SET status = 'cancelled' WHERE user_id = $1", [a]);
    assert.equal(await replies.remind(NOON), 0);
  });

  await db.run('DELETE FROM doctors WHERE id = $1', [doctor]);
  await db.run("DELETE FROM users WHERE email LIKE '%@reply-test.invalid'");
  console.log(`\n  ${passed} passed${failed ? `, ${failed} FAILED` : ''}\n`);
  await db.pool.end();
  process.exit(failed ? 1 : 0);
})();
