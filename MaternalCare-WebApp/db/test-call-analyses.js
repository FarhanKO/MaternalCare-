/**
 * Call summaries by plan (models/aiPlanModel.callAnalysis): none on Free, also
 * for a visit she paid for; 2 calls a month on Care; 8 on Care Plus. The AI is
 * a stand-in, so what would be sent can be counted.
 *
 *   npm run calls:test       needs a database; adds a few people and removes them
 */
const assert = require('node:assert/strict');

const host = (() => { try { return new URL(process.env.DATABASE_URL).hostname; } catch { return ''; } })();
if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error('\n  This test writes to the database. Point DATABASE_URL at a local one.\n');
  process.exit(1);
}
for (const k of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GEMINI_TESTERS']) delete process.env[k];
Object.assign(process.env, {
  SUMMARY_API_URL: 'https://summary.test/v1', SUMMARY_API_KEY: 'k', SUMMARY_MODEL: 'm', SARVAM_API_KEY: 'k', LIVEKIT_URL: 'wss://x.test', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's',
});

const db = require('../config/db');
const calls = require('../models/videoCallModel');
const plans = require('../models/aiPlanModel');
const { PLANS } = require('../config/plans');

let sent = 0;
globalThis.fetch = async (url) => {
  assert.equal(new URL(url).hostname, 'summary.test', `asked ${url}`);
  sent += 1;
  return new Response(JSON.stringify({ choices: [{ message: { content: `What the doctor said\n• Summary number ${sent}` } }] }));
};

const people = [];
let doctorRow;
const doctor = () => ({ id: doctorRow.user_id, role: 'clinician' });
const mother = async (plan = null, began = "now() - interval '90 days'") => {
  const u = await db.one("INSERT INTO users (name, role, age, stage, email) VALUES ('Test Shapla Begum', 'mother', 28, 'pregnant', $1) RETURNING id", [`call-test-${process.pid}-${people.length}@example.com`]);
  people.push(u.id);
  if (plan) await db.run(`INSERT INTO subscriptions (user_id, plan, status, starts_at, ends_at) VALUES ($1, $2, 'active', ${began}, now() + interval '30 days')`, [u.id, plan]);
  sent = 0;
  return { id: u.id, role: 'mother' };
};
/** A call that has ended, with a line in her notes. */
const talked = async (her, at = 'now()', over = {}) => {
  const c = await db.one(
    `INSERT INTO video_calls (room, doctor_id, mother_id, appointment_id, status, created_at, answered_at, ended_at, ended_by)
     VALUES ('test-' || gen_random_uuid(), $1, $2, $3, 'ended', ${at}, ${at}, ${at}, 'doctor') RETURNING id`,
    [doctorRow.id, her.id, over.appointment ?? null],
  );
  await calls.saveNotes(c.id, her, { notes: 'The doctor said to take iron once a day' });
  return c.id;
};
const why = async (promise) => { try { await promise; return null; } catch (err) { return err.code || err.message; } };
const listed = async (who, id) => (await calls.history(who, { limit: 100 })).calls.find((c) => c.id === String(id));
const settled = async (who, id) => {
  for (let i = 0; i < 60; i += 1) { const c = await listed(who, id); if (!c.summaryComing) return c; await new Promise((r) => { setTimeout(r, 40); }); }
  return assert.fail('still being written');
};
const hangUp = async (id) => {
  calls.summariseSoon(await db.one('SELECT c.*, d.user_id AS doctor_user_id, d.name AS doctor_name, u.name AS mother_name FROM video_calls c JOIN doctors d ON d.id = c.doctor_id JOIN users u ON u.id = c.mother_id WHERE c.id = $1', [id]), 5);
  await new Promise((r) => { setTimeout(r, 300); });
};
const written = async (id) => (await db.one("SELECT count(*)::int AS n FROM video_call_notes WHERE call_id = $1 AND summary <> ''", [id])).n;

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the plans: none, 2 and 8', async () => {
  assert.deepEqual(Object.values(PLANS).map((p) => p.callsPerMonth), [0, 2, 8]);
});

test('on Free, a visit she paid for is not analysed: not for her, not for the doctor, whoever asks', async () => {
  const her = await mother();
  const visit = await db.one(
    "INSERT INTO appointments (user_id, doctor_id, date, time, status, fee_bdt, paid_at) VALUES ($1, $2, CURRENT_DATE, '10:00', 'accepted', 800, now()) RETURNING id",
    [her.id, doctorRow.id],
  );
  const id = await talked(her, 'now()', { appointment: visit.id });
  await hangUp(id);
  for (const who of [her, doctor()]) {
    const c = await listed(who, id);
    assert.deepEqual([c.analysis.state, c.summaryComing, c.hasSummary], ['plan', false, false]);
    assert.equal(await why(calls.draftSummary(id, who, { save: true })), 'NOT_IN_PLAN');
    assert.equal(await why(calls.draftSummary(id, who, { save: true, missing: true })), 'NOT_IN_PLAN');
    assert.equal((await calls.notes(id, who)).call.analysis.state, 'plan');
  }
  assert.equal(await written(id), 0);
  assert.equal(sent, 0, 'something was sent to the AI');
  assert.equal(await plans.nextCall(her.id), 'plan');
});

test('on Free nothing said becomes text; notes and a summary by hand still work', async () => {
  const her = await mother();
  const open = await db.one("INSERT INTO video_calls (room, doctor_id, mother_id, status, answered_at) VALUES ('test-' || gen_random_uuid(), $1, $2, 'active', now()) RETURNING id", [doctorRow.id, her.id]);
  for (const who of [her, doctor()]) {
    const { join } = await calls.rejoin(open.id, who);
    assert.deepEqual([join.analysis, join.speech, join.speechTest], [false, false, false]);
    assert.equal(await why(calls.addSpeechText(open.id, who, { text: 'I have a headache' })), 'NOT_IN_PLAN');
    assert.equal(await why(calls.addSpeechAudio(open.id, who, { audio: 'data:audio/webm;base64,AAAA' })), 'NOT_IN_PLAN');
  }
  assert.equal((await calls.notes(open.id, her)).transcript.length, 0);
  assert.equal((await calls.saveNotes(open.id, doctor(), { summary: 'Seen for headache.', summarySource: 'own' })).summary, 'Seen for headache.');
  assert.equal(sent, 0);
  await db.run("UPDATE video_calls SET status = 'ended', ended_at = now() WHERE id = $1", [open.id]);
});

test('on a paid plan it is: words become text, and both get a summary', async () => {
  const her = await mother('care');
  const open = await db.one("INSERT INTO video_calls (room, doctor_id, mother_id, status, answered_at) VALUES ('test-' || gen_random_uuid(), $1, $2, 'active', now()) RETURNING id", [doctorRow.id, her.id]);
  const { join } = await calls.rejoin(open.id, her);
  assert.deepEqual([join.analysis, join.speech], [true, true]);
  await calls.addSpeechText(open.id, her, { text: 'I have a headache' });
  await db.run("UPDATE video_calls SET status = 'ended', ended_at = now() WHERE id = $1", [open.id]);
  await hangUp(open.id);
  assert.equal(await written(open.id), 2);
  assert.equal(sent, 2);
});

for (const [plan, most] of [['care', 2], ['care-plus', 8]]) {
  test(`${PLANS[plan].name}: ${most} calls a month, and the next one is not`, async () => {
    const her = await mother(plan);
    for (let i = 0; i < most; i += 1) {
      assert.equal(await plans.nextCall(her.id), 'ok', `before call ${i + 1}`);
      const id = await talked(her);
      await hangUp(id);
      assert.equal(await written(id), 2, `call ${i + 1}`);
      // written again, in another language or by the doctor: still one
      await calls.draftSummary(id, her, { save: true, lang: 'bn' });
      await calls.draftSummary(id, doctor(), { save: true });
      assert.equal((await plans.overview({ id: her.id, age: 28 })).used.callsThisMonth, i + 1);
    }
    const over = await talked(her);
    const before = sent;
    await hangUp(over);
    assert.equal(await why(calls.draftSummary(over, her, { save: true })), 'CALL_LIMIT');
    assert.equal(await why(calls.draftSummary(over, doctor(), { save: true })), 'CALL_LIMIT');
    const c = await listed(her, over);
    assert.deepEqual([c.analysis, c.summaryComing], [{ state: 'limit', auto: false, perMonth: most }, false]);
    assert.equal(await written(over), 0);
    assert.equal(sent, before);
    assert.equal(await plans.nextCall(her.id), 'limit');
  });
}

test('two calls at once with one left: one of them', async () => {
  const her = await mother('care');
  await calls.draftSummary(await talked(her), her, { save: true });
  const [a, b] = [await talked(her), await talked(her)];
  const results = await Promise.all([a, b].map((id) => why(calls.draftSummary(id, her, { save: true }))));
  assert.deepEqual(results.sort(), ['CALL_LIMIT', null]);
});

test('the month is the call\'s own: last month\'s do not use up this month', async () => {
  const her = await mother('care');
  const last = "(date_trunc('month', now()) - interval '3 days')";
  for (let i = 0; i < 2; i += 1) await calls.draftSummary(await talked(her, last), her, { save: true });
  assert.equal(await why(calls.draftSummary(await talked(her, last), her, { save: true })), 'CALL_LIMIT');
  assert.equal(await plans.nextCall(her.id), 'ok');
  assert.equal(await why(calls.draftSummary(await talked(her), her, { save: true })), null);
});

test('a call from before her plan waits until she asks, and the doctor cannot spend it for her', async () => {
  const her = await mother('care', 'now()');
  const id = await talked(her, "now() - interval '2 hours'");
  await hangUp(id);
  const c = await settled(her, id);
  assert.deepEqual([c.hasSummary, c.analysis.state, c.analysis.auto], [false, 'ok', false]);
  assert.equal((await listed(doctor(), id)).analysis.state, 'plan');
  assert.equal(await why(calls.draftSummary(id, doctor(), { save: true })), 'NOT_IN_PLAN');
  assert.equal(await why(calls.draftSummary(id, her, { save: true, missing: true })), 'NOT_IN_PLAN');
  // not `sent`: the doctor's list may be writing summaries of other calls
  assert.equal(await written(id), 0);
  await calls.draftSummary(id, her, { save: true });
  assert.equal(await written(id), 1);
  assert.equal((await settled(doctor(), id)).analysis.state, 'ok');
});

test('an empty call uses nothing', async () => {
  const her = await mother('care');
  const id = await talked(her);
  await calls.saveNotes(id, her, { notes: '' });
  assert.equal(await why(calls.draftSummary(id, her, { save: true })), 'NO_NOTES');
  assert.equal((await db.one('SELECT analysed_at FROM video_calls WHERE id = $1', [id])).analysed_at, null);
});

test('when her plan ends, the summaries she has stay, and nothing new is written', async () => {
  const her = await mother('care');
  const id = await talked(her);
  const { summary } = await calls.draftSummary(id, her, { save: true });
  await db.run("UPDATE subscriptions SET ends_at = now() - interval '1 minute' WHERE user_id = $1", [her.id]);
  assert.equal(await why(calls.draftSummary(id, her, { save: true })), 'NOT_IN_PLAN');
  assert.equal((await calls.draftSummary(id, her, { save: true, missing: true })).summary, summary);
  const c = await listed(her, id);
  assert.deepEqual([c.hasSummary, c.analysis.state], [true, 'plan']);
});

(async () => {
  let failed = 0;
  doctorRow = await db.one("SELECT d.id, d.user_id FROM doctors d WHERE d.user_id IS NOT NULL ORDER BY d.id LIMIT 1");
  try {
    for (const [name, fn] of tests) {
      try { await fn(); console.log(`  ok   ${name}`); } catch (err) { failed += 1; console.log(`  FAIL ${name}\n       ${err.message}`); }
    }
  } finally {
    await db.run('DELETE FROM users WHERE id = ANY($1::int[])', [people]);
    await db.pool.end();
  }
  console.log(`\n  ${tests.length - failed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
})();
