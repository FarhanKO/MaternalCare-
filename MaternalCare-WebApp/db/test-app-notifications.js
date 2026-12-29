/**
 * What the Android app's notifications rest on: which phone hears what, a
 * glass of water or a mood from one press, and "Taken". Firebase is not
 * called; what would be sent to it is written down here.
 *
 *   npm run panels:test        (needs a migrated and seeded database)
 */
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const db = require('../config/db');
const fcm = require('../config/fcm');
const push = require('../models/pushModel');
const auth = require('../models/authModel');
const log = require('../models/dailyLogModel');
const reminders = require('../models/reminderModel');

let passed = 0; let failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  ok    ${name}`); } catch (err) { failed += 1; console.log(`  FAIL  ${name}\n        ${err.message}`); }
};
const sent = []; const gone = new Set(); let logins = 0;
global.fetch = async (url, init) => {
  if (String(url).includes('oauth2')) { logins += 1; return new Response(JSON.stringify({ access_token: 'ya29.test', expires_in: 3600 })); }
  const { message } = JSON.parse(init.body);
  if (gone.has(message.token)) return new Response('{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}', { status: 404 });
  sent.push(message);
  return new Response('{}');
};
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const T1 = 'phone-one-aaaaaaaaaaaaaaaa'; const T2 = 'phone-two-bbbbbbbbbbbbbbbb';

(async () => {
  console.log('\n  Notifications in the app\n');
  const clean = () => db.run("DELETE FROM users WHERE email LIKE '%@panel-test.invalid'");
  await clean();
  const person = async (tag, role) => (await db.one("INSERT INTO users (name, role, email, stage) VALUES ('Zz', $1, $2, 'general') RETURNING id", [role, `${tag}@panel-test.invalid`])).id;
  const her = await person('her', 'mother'); const other = await person('other', 'mother');
  const phones = async (id) => (await db.sql('SELECT token FROM app_devices WHERE user_id = $1 ORDER BY token', [id])).map((r) => r.token);
  const signIn = async (id) => { return auth.startSession(id, 'test'); };

  fcm.use(null);
  const s1 = await signIn(her); const s2 = await signIn(her);
  await push.addPhone(her, auth.sessionKey(s1), T1);
  await test('without a Firebase key nothing is sent and nothing breaks', async () => {
    assert.deepEqual(await push.sendToUser(her, { title: 'x' }), { devices: 0, delivered: 0 });
  });
  fcm.use({ project_id: 'p', client_email: 'a@b', private_key: privateKey });
  await test('a phone gets the message as text values, and one Google sign-in serves many', async () => {
    assert.equal((await push.sendToUser(her, { title: 'Hi', kind: 'message', doctorId: 7, nothing: undefined })).delivered, 1);
    await push.sendToUser(her, { title: 'Call', kind: 'call' });
    assert.deepEqual(sent[0].data, { title: 'Hi', kind: 'message', doctorId: '7' });
    assert.equal(sent[1].android.ttl, '45s'); assert.equal(sent[0].notification, undefined); assert.equal(logins, 1);
  });
  await test('her own reminders are not sent to the app, which sets its own alarms', async () => {
    assert.equal((await push.sendToUser(her, { title: 'Iron' }, { app: false })).devices, 0);
  });
  await test('signing out silences that phone; a session gone stale does not', async () => {
    await push.addPhone(her, auth.sessionKey(s2), T2);
    await auth.endSession(s1); assert.deepEqual(await phones(her), [T2]);
    await db.run("UPDATE sessions SET last_seen_at = now() - interval '30 days' WHERE id = $1", [auth.sessionKey(s2)]);
    await auth.purgeExpired(); assert.deepEqual(await phones(her), [T2]);
    await auth.endAllSessions(her); assert.deepEqual(await phones(her), []);
  });
  await test('a phone belongs to whoever signed in on it last, and an uninstalled app is forgotten', async () => {
    const a = await signIn(her); const b = await signIn(other);
    await push.addPhone(her, auth.sessionKey(a), T1); await push.addPhone(other, auth.sessionKey(b), T1);
    assert.deepEqual([await phones(her), await phones(other)], [[], [T1]]);
    gone.add(T1); assert.equal((await push.sendToUser(other, { title: 'x' })).delivered, 0);
    assert.deepEqual(await phones(other), []);
    await assert.rejects(() => push.addPhone(her, auth.sessionKey(a), 'no'), /device token/);
  });
  await test('glasses add up, never below none, and leave the mood alone', async () => {
    const date = log.todayISO();
    assert.equal((await log.quick(her, { date, glasses: -1 })).waterLitres, 0);
    await log.quick(her, { date, mood: 'Angry' });
    await Promise.all([1, 1, 1].map((glasses) => log.quick(her, { date, glasses })));
    const day = await log.quick(her, { date, glasses: -1 });
    assert.equal(day.waterLitres, 0.5); assert.equal(day.mood, 'Angry');
    await assert.rejects(() => log.quick(her, { date: '2020-01-01', glasses: 1 }), /cannot be changed/);
    await assert.rejects(() => log.quick(her, { date, glasses: 50 }), /One glass/);
  });
  await test('"Taken" is kept once, can be undone, and only on her own reminder', async () => {
    const at = new Date(Date.now() + 60_000).toISOString();
    const r = await reminders.create(her, { kind: 'medicine', title: 'Iron', at, repeat: 'daily' });
    assert.equal(await reminders.done(r.id, other, at), false);
    await reminders.done(r.id, her, at); await reminders.done(r.id, her, at);
    assert.ok((await reminders.lastDone(her)).get(r.id));
    await reminders.done(r.id, her, at, true); assert.equal((await reminders.lastDone(her)).size, 0);
  });

  /* what is due, on the website, in the evening */
  const reading = require('../models/readingReminderModel');
  const web = []; push.sendToSubscription = async (row, payload) => { web.push({ user: row.user_id, ...payload }); return true; };
  const hers = () => web.splice(0).filter((x) => [her, other].includes(x.user));
  const evening = new Date(`${log.todayISO()}T13:30:00Z`); const noon = new Date(`${log.todayISO()}T06:00:00Z`);   // 19:30 and 12:00 in Dhaka
  const nights = (n) => new Date(evening.getTime() + n * 86_400_000);
  const day = (at) => at.toISOString().slice(0, 10);
  for (const id of [her, other]) {
    await db.run("INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, 'k', 'a')", [id, `https://push.invalid/${id}`]);
    await db.run("UPDATE users SET stage = 'planning' WHERE id = $1", [id]);
  }
  await db.run("UPDATE users SET stage = 'loss' WHERE id = $1", [other]);
  await test('nothing at noon, one message in the evening, none after a loss', async () => {
    await db.run('DELETE FROM daily_logs WHERE user_id = $1', [her]);
    await db.run('INSERT INTO vitals (user_id, date, weight_kg) VALUES ($1, $2, 60)', [her, day(nights(-14))]);
    await reading.remind(noon); assert.equal(hers().length, 0);
    await Promise.all([reading.remind(evening), reading.remind(evening)]); await reading.remind(evening);
    const got = hers(); assert.equal(got.length, 1); assert.equal(got[0].user, her);
    assert.match(got[0].title + got[0].body, /weight/); assert.match(got[0].body, /water, sleep and mood/);
    assert.equal(got[0].url, '/mother?log=today'); assert.equal(got[0].at, undefined);
  });
  await test('what she logs is not asked for again until it is due', async () => {
    const date = day(nights(1));
    await db.run('INSERT INTO vitals (user_id, date, weight_kg, systolic, diastolic) VALUES ($1, $2, 60, 110, 70)', [her, date]);
    await db.run("INSERT INTO daily_logs (user_id, date, mood, water_litres, sleep_hours) VALUES ($1, $2, 'Calm', 2, 8)", [her, date]);
    await reading.remind(nights(1)); assert.equal(hers().length, 0);
    await reading.remind(nights(2)); const next = hers(); assert.equal(next.length, 1); assert.doesNotMatch(next[0].title + next[0].body, /weight|pressure/);
  });
  await test('in Bangla for a mother who reads Bangla', async () => {
    await db.run("UPDATE users SET language = 'bn' WHERE id = $1", [her]);
    await reading.remind(nights(3)); const [got] = hers(); assert.doesNotMatch(got.title + got.body, /[A-Za-z]/);
  });

  await clean();
  console.log(`\n  ${passed} passed${failed ? `, ${failed} FAILED` : ''}\n`);
  await db.pool.end();
  process.exit(failed ? 1 : 0);
})();
