/**
 * When a mother is in a doctor's care, and what closes with it.
 *
 * Care is open while a visit is today or ahead, or message days are left. It
 * closes by itself after that, and at once when either side ends it.
 *
 *   npm run care:test        (needs a migrated and seeded database)
 */
const assert = require('node:assert/strict');
const db = require('../config/db');
const push = require('../models/pushModel');

push.sendToUser = async () => ({ devices: 0, delivered: 0 });

const analytics = require('../models/analyticsModel');
const appointments = require('../models/appointmentModel');
const careAlert = require('../models/careAlertModel');
const endings = require('../models/careEndingModel');
const doctors = require('../models/doctorModel');
const messages = require('../models/messageModel');
const patients = require('../models/patientModel');
const sos = require('../models/sosModel');

let passed = 0; let failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  ok    ${name}`); } catch (err) { failed += 1; console.log(`  FAIL  ${name}\n        ${err.message}`); }
};

(async () => {
  console.log('\n  Care that is open, and care that is over\n');
  await db.run("DELETE FROM users WHERE email LIKE '%@care-test.invalid'");
  const person = async (role, tag) => (await db.one("INSERT INTO users (name, role, email, stage) VALUES ($1, $2, $3, 'pregnant') RETURNING id", [`Zz ${tag}`, role, `${tag}@care-test.invalid`])).id;
  const doctorUser = await person('clinician', 'doctor');
  const doctor = (await db.one("INSERT INTO doctors (user_id, name, specialty, qualification, years, capacity, email, verified_at) VALUES ($1, 'Dr. Zz Care', 'Zz', 'MBBS', 5, 10, 'doctor@care-test.invalid', now()) RETURNING id", [doctorUser])).id;
  const mother = await person('mother', 'mother');
  await db.run("INSERT INTO pregnancies (user_id, lmp) VALUES ($1, CURRENT_DATE - 140)", [mother]);

  /** Her only booking with this doctor: days from today in Dhaka, and the last message day if there is one. */
  const only = async (status, date, chat = null) => {
    await db.run('DELETE FROM appointments WHERE user_id = $1', [mother]);
    await db.run('DELETE FROM care_terminations WHERE user_id = $1', [mother]);
    await db.run(`INSERT INTO appointments (user_id, doctor_id, date, time, reason, status, requested_at, plan, chat_until)
      VALUES ($1, $2, ${endings.TODAY} + $3::int, '10:00', 't', $4, now(), $5, ${endings.TODAY} + $6::int)`,
    [mother, doctor, date, status, chat === null ? 'visit' : 'visit-plus-chat', chat]);
  };
  const canOpen = () => patients.existsForDoctor(mother, doctor);

  await messages.send(mother, doctor, 'mother', 'hello there');

  await test('open: a visit ahead, a visit today, a request to decide on', async () => {
    await only('accepted', 5); assert.equal(await canOpen(), true);
    await only('accepted', 0); assert.equal(await canOpen(), true);
    await only('completed', 0); assert.equal(await canOpen(), true);
    await only('requested', 2); assert.equal(await canOpen(), true);
  });
  await test('closed: the day after a visit with no message days', async () => {
    await only('accepted', -1); assert.equal(await canOpen(), false);
    await only('completed', -1); assert.equal(await canOpen(), false);
  });
  await test('message days keep it open to the last of them, and no longer', async () => {
    await only('accepted', -7, 0); assert.equal(await canOpen(), true);
    await only('accepted', -8, -1); assert.equal(await canOpen(), false);
  });
  await test('closed: a request nobody answered in time, a refusal, a cancelled visit', async () => {
    await only('requested', -1); assert.equal(await canOpen(), false);
    await only('requested', -1, 5); assert.equal(await canOpen(), false);
    await only('declined', 5); assert.equal(await canOpen(), false);
    await only('cancelled', 5, 12); assert.equal(await canOpen(), false);
  });
  await test('a call may run past midnight', async () => {
    await only('accepted', -1);
    const call = (await db.one("INSERT INTO video_calls (room, doctor_id, mother_id, status, created_at, answered_at) VALUES ('zz-care-test', $1, $2, 'active', now(), now()) RETURNING id", [doctor, mother])).id;
    assert.equal(await canOpen(), true);
    await db.run("UPDATE video_calls SET status = 'ended', ended_at = now() WHERE id = $1", [call]);
    assert.equal(await canOpen(), false);
  });

  for (const by of ['mother', 'doctor']) {
    await test(`the ${by} ends it: closed at once, also with message days left, and booking again opens it`, async () => {
      await only('accepted', -2, 20); assert.equal(await canOpen(), true);
      await endings.end({ userId: mother, doctorId: doctor, endedBy: by, reason: 'other', note: 'a reason long enough' });
      assert.equal(await canOpen(), false);
      // what remains of the old booking must not let anyone back in
      await db.run(`UPDATE appointments SET chat_until = ${endings.TODAY} + 9 WHERE user_id = $1`, [mother]);
      assert.equal(await canOpen(), false);
      await db.run(`INSERT INTO appointments (user_id, doctor_id, date, time, status) VALUES ($1, $2, ${endings.TODAY} + 3, '11:00', 'accepted')`, [mother, doctor]);
      await endings.resume(mother, doctor);
      assert.equal(await canOpen(), true);
    });
  }

  /** Everywhere a doctor meets her. */
  const everywhere = async () => ({
    list: (await patients.allForDoctor(doctor)).length,
    record: Boolean(await patients.findForDoctor(mother, doctor)),
    threads: (await messages.threadsForDoctor(doctor)).length,
    unread: Number(await messages.unreadForDoctor(doctor)),
    warned: (await careAlert.cliniciansOf(mother)).length,
    counted: (await analytics.trimesterSplit(doctor)).total,
    places: (await doctors.find(doctor)).panel,
    assign: (await patients.assignability(mother, doctor)).ok,
  });
  await test('everything opens and closes together', async () => {
    await only('accepted', -3, 4);
    assert.deepEqual(await everywhere(), { list: 1, record: true, threads: 1, unread: 1, warned: 1, counted: 1, places: 1, assign: true });
    await only('accepted', -9, -2);
    assert.deepEqual(await everywhere(), { list: 0, record: false, threads: 0, unread: 0, warned: 0, counted: 0, places: 0, assign: false });
    assert.match((await patients.assignability(mother, doctor)).reason, /has ended/);
  });
  await test('an old visit does not answer for a new request', async () => {
    await only('completed', -30);
    await db.run(`INSERT INTO appointments (user_id, doctor_id, date, time, status) VALUES ($1, $2, ${endings.TODAY} + 3, '11:00', 'requested')`, [mother, doctor]);
    assert.equal(await canOpen(), true);
    assert.deepEqual(await patients.assignability(mother, doctor), { ok: false, reason: 'Accept her appointment request before assigning care' });
    assert.equal((await careAlert.cliniciansOf(mother)).length, 0);
  });
  await test('SOS reaches the doctor she is with, and not one she was with', async () => {
    await only('accepted', -9, -2);
    const alert = await sos.trigger(mother, { lat: 23.8, lng: 90.4 });
    assert.equal((await sos.openForDoctor(doctor)).length, 0);
    assert.equal((await messages.thread(mother, doctor)).length, 1, 'no location in a closed conversation');
    await sos.close(alert.id, mother, 'safe', 'mother');
    await only('accepted', 1);
    const again = await sos.trigger(mother, { lat: 23.8, lng: 90.4 });
    assert.equal((await sos.openForDoctor(doctor)).length, 1);
    await sos.close(again.id, mother, 'safe', 'mother');
  });
  await test('she keeps the conversation, marked as over; one she ended with is not listed', async () => {
    await only('accepted', -1);
    assert.deepEqual((await doctors.careTeamFor(mother)).map((d) => d.care_open), [false]);
    assert.ok((await messages.thread(mother, doctor)).length >= 1);
    assert.equal((await appointments.chatOpen(mother, doctor)).open, false);
    await only('accepted', 1);
    assert.deepEqual((await doctors.careTeamFor(mother)).map((d) => d.care_open), [true]);
    await endings.end({ userId: mother, doctorId: doctor, endedBy: 'mother', reason: 'other', note: '' });
    assert.equal((await doctors.careTeamFor(mother)).length, 0);
  });

  await db.run('DELETE FROM doctors WHERE id = $1', [doctor]);
  await db.run("DELETE FROM users WHERE email LIKE '%@care-test.invalid'");
  console.log(`\n  ${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
