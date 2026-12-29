/**
 * One account through every stage: what is kept, what is closed, what is asked
 * and when, and that a wrong press can be taken back.
 *
 *   npm run stages:test        (needs a migrated and seeded database)
 */
const assert = require('node:assert/strict');
const db = require('../config/db');
const clinical = require('../clinical/index.mjs');
const push = require('../models/pushModel');
const stage = require('../models/stageModel');
const userModel = require('../models/userModel');
const childModel = require('../models/childModel');
const pregnancyModel = require('../models/pregnancyModel');
const exercisePlanModel = require('../models/exercisePlanModel');
const guidanceModel = require('../models/guidanceModel');
const timelineModel = require('../models/timelineModel');
const accountModel = require('../models/accountModel');
const profileApi = require('../controllers/api/profileApiController');

let passed = 0; let failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  ok    ${name}`); } catch (err) { failed += 1; console.log(`  FAIL  ${name}\n        ${err.message}`); }
};
const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const pushed = [];
push.sendToUser = async (userId, payload) => { pushed.push({ userId, ...payload }); return { devices: 1, delivered: 1 }; };
const NOON = new Date(`${day(0)}T06:00:00Z`); const NIGHT = new Date(`${day(0)}T18:30:00Z`);

let n = 0;
const person = async ({ at = 'pregnant', weeks, born, intake = {}, joined = 0, language = 'en' } = {}) => {
  n += 1;
  const u = await db.one("INSERT INTO users (name, role, email, stage, intake, height_cm, created_at, language) VALUES ('Zz', 'mother', $1, $2, $3, 160, now() - make_interval(days => $4), $5) RETURNING id",
    [`p${n}@stage-test.invalid`, at, JSON.stringify(intake), joined, language]);
  if (weeks !== undefined) await db.run('INSERT INTO pregnancies (user_id, lmp, height_cm, pre_weight_kg) VALUES ($1, $2, 160, 55)', [u.id, day(-Math.round(weeks * 7))]);
  if (born !== undefined) await db.run("INSERT INTO children (user_id, name, dob) VALUES ($1, 'Zzold', $2)", [u.id, day(-born)]);
  return u.id;
};
const her = (id) => userModel.find(id);
const kids = (id) => db.sql('SELECT id, name, dob::text AS dob, lost_at FROM children WHERE user_id = $1 ORDER BY dob', [id]);
const call = async (handler, id, body) => {
  userModel.current = async () => her(id);
  const out = { status: 200 };
  const res = { status(s) { out.status = s; return this; }, json(b) { out.body = b; return this; } };
  await handler({ user: { id }, body, query: {}, params: {} }, res, (err) => { out.error = err; });
  return out;
};

(async () => {
  console.log('\n  From stage to stage\n');
  await db.run("DELETE FROM users WHERE email LIKE '%@stage-test.invalid'");

  /* ------------------------------------------------------ the whole way round */
  const a = await person({ at: 'planning', intake: { trying: 'Just starting' } });
  await db.run('UPDATE users SET weight_kg = 58 WHERE id = $1', [a]);
  await db.run('INSERT INTO vitals (user_id, date, systolic, diastolic) VALUES ($1, $2, 118, 76)', [a, day(-400)]);

  await test('planning → pregnant by due date: her week, her weight from planning', async () => {
    const r = await stage.change(a, { from: 'planning', to: 'pregnant', dates: 'due', date: day(200) });
    assert.equal(r.to, 'pregnant'); assert.equal(r.carried.readings, 1);
    const p = await pregnancyModel.forUser(a);
    assert.equal(p.edd, day(200)); assert.equal(p.pre_weight_kg, 58); assert.equal(p.height_cm, 160);
  });
  await test('pregnant → new mother: a named baby, a closed pregnancy, nothing lost', async () => {
    await db.run('UPDATE pregnancies SET lmp = $2 WHERE user_id = $1', [a, day(-277)]);
    await db.run("UPDATE users SET intake = intake || '{\"multiples\":\"Twins\",\"first\":\"Yes\",\"prev\":\"0\"}' WHERE id = $1", [a]);
    await stage.change(a, { from: 'pregnant', to: 'new-mother', birthDate: day(-2), name: 'Zzone', sex: 'female', delivery: 'c-section' });
    const p = await db.one('SELECT outcome, ended_on, closed_at FROM pregnancies WHERE user_id = $1', [a]);
    assert.equal(p.outcome, 'birth'); assert.equal(p.ended_on, day(-2)); assert.ok(p.closed_at);
    const c = await childModel.forUser(a);
    assert.equal(c.name, 'Zzone'); assert.equal(c.gender, 'female'); assert.equal(c.delivery, 'c-section');
    assert.equal((await her(a)).intake.ex_delivery, 'csection');
    assert.equal((await db.one('SELECT count(*)::int AS n FROM vitals WHERE user_id = $1', [a])).n, 1);
  });
  await test('new mother → parent on the birthday needs no form; before it, it is refused', async () => {
    await assert.rejects(stage.change(a, { to: 'parent' }), /date of birth/);
    await assert.rejects(stage.change(a, { to: 'parent', birthDate: day(-2) }), /not one year old yet/);
    await db.run('UPDATE children SET dob = $2 WHERE user_id = $1', [a, day(-370)]);
    await db.run("UPDATE pregnancies SET lmp = $2, ended_on = $3, closed_at = now() - interval '360 days' WHERE user_id = $1", [a, day(-645), day(-370)]);
    assert.equal((await stage.change(a, { from: 'new-mother', to: 'parent' })).to, 'parent');
  });
  await test('the next pregnancy keeps the first one, and starts with clean answers', async () => {
    const shown = (await call(profileApi.onboarding, a)).body.data;
    assert.equal(shown.lmp, undefined); assert.equal(shown.multiples, undefined);
    await stage.change(a, { from: 'parent', to: 'pregnant', dates: 'lmp', date: day(-50) });
    const past = await db.sql('SELECT lmp, outcome, multiples, ended_on FROM past_pregnancies WHERE user_id = $1', [a]);
    assert.deepEqual(past, [{ lmp: day(-645), outcome: 'birth', multiples: 'Twins', ended_on: day(-370) }]);
    const u = await her(a);
    assert.equal(u.intake.multiples, undefined); assert.equal(u.intake.first, 'No'); assert.equal(u.intake.prev, '1'); assert.equal(u.intake.trying, 'Just starting');
    const p = await pregnancyModel.forUser(a);
    assert.equal(p.week, 7); assert.equal(p.pre_weight_kg, null, 'not her weight from before the first baby');
  });
  await test('her doctor still sees the week an old day was', async () => {
    const { days } = await timelineModel.forPatient(a, { id: 1, userId: 1 }, {});
    assert.equal(days.find((d) => d.date === day(-400)).week, 35);
  });
  await test('a second birth is a second child', async () => {
    await db.run('UPDATE pregnancies SET lmp = $2 WHERE user_id = $1', [a, day(-270)]);
    await stage.change(a, { to: 'new-mother', birthDate: day(0) });
    assert.equal((await kids(a)).length, 2); assert.equal((await childModel.forUser(a)).dob, day(0));
  });
  await test('her data export has every pregnancy and every change', async () => {
    const e = await accountModel.exportFor(a);
    assert.equal(e.pastPregnancies.length, 1); assert.equal(e.stageChanges.length, 5);
  });

  /* ------------------------------------------------------------ dates and refusals */
  await test('dates that cannot be are refused in words, and change nothing', async () => {
    const b = await person({ at: 'planning' });
    for (const [body, words] of [
      [{ to: 'pregnant', dates: 'lmp', date: day(3) }, /future/], [{ to: 'pregnant', dates: 'lmp', date: day(-400) }, /44 weeks/],
      [{ to: 'pregnant', dates: 'due', date: day(300) }, /40 weeks/], [{ to: 'pregnant', dates: 'due', date: '2026-02-30' }, /Choose a date/],
      [{ to: 'new-mother' }, /date of birth/], [{ to: 'new-mother', birthDate: day(1) }, /future/], [{ to: 'nowhere' }, /stage/],
      [{ from: 'pregnant', to: 'loss' }, /already changed/],
    ]) await assert.rejects(stage.change(b, body), (err) => err.name === 'Error' && words.test(err.message));
    assert.equal((await her(b)).stage, 'planning');
    assert.equal((await db.one('SELECT count(*)::int AS n FROM stage_changes WHERE user_id = $1', [b])).n, 0);
  });
  await test('a birthday with a wrong year does not end the pregnancy', async () => {
    const b = await person({ weeks: 39 });
    await assert.rejects(stage.change(b, { to: 'new-mother', birthDate: day(-367) }), /too early for this pregnancy/);
    assert.equal((await her(b)).stage, 'pregnant');
  });
  await test('pregnant without knowing the dates', async () => {
    const b = await person({ at: 'parent', born: 800 });
    await stage.change(b, { to: 'pregnant', dates: 'unknown' });
    assert.equal((await her(b)).stage, 'pregnant'); assert.equal(await pregnancyModel.forUser(b), null);
  });
  await test('a birth after a pregnancy with no dates does not write over the older child', async () => {
    const b = await person({ born: 900 });
    await stage.change(b, { to: 'new-mother', birthDate: day(-1) });
    const list = await kids(b);
    assert.deepEqual(list.map((c) => c.dob), [day(-900), day(-1)]); assert.equal(list[0].name, 'Zzold');
  });
  await test('two phones at once make one change', async () => {
    const b = await person({ weeks: 40 });
    const both = await Promise.allSettled([1, 2].map(() => stage.change(b, { from: 'pregnant', to: 'new-mother', birthDate: day(0) })));
    assert.deepEqual(both.map((r) => r.status).sort(), ['fulfilled', 'rejected']); assert.equal((await kids(b)).length, 1);
  });

  /* ------------------------------------------------------------------ after a loss */
  await test('a loss needs nothing but the word, and a next pregnancy starts anew', async () => {
    const b = await person({ weeks: 12 });
    await stage.change(b, { from: 'pregnant', to: 'loss' });
    assert.equal((await db.one('SELECT outcome FROM pregnancies WHERE user_id = $1', [b])).outcome, 'loss');
    await db.run("UPDATE pregnancies SET closed_at = now() - interval '90 days' WHERE user_id = $1", [b]);
    await userModel.setStage(b, 'pregnant');                    // an older app: the stage alone
    assert.equal(await pregnancyModel.forUser(b), null, 'not 24 weeks into the one she lost');
    assert.equal((await db.sql('SELECT 1 FROM past_pregnancies WHERE user_id = $1', [b])).length, 1);
  });
  await test('a baby she lost is on no screen again, and on her record still', async () => {
    const b = await person({ at: 'new-mother', born: 900 });
    await db.run("INSERT INTO children (user_id, name, dob) VALUES ($1, 'Zzbaby', $2)", [b, day(-20)]);
    await stage.change(b, { to: 'loss' });
    assert.equal((await kids(b)).filter((c) => c.lost_at).length, 1);
    await stage.change(b, { to: 'parent' });
    assert.equal((await childModel.forUser(b)).name, 'Zzold');
    assert.equal(JSON.stringify(await require('../models/vaccinePlanModel').contextFor(b)).includes('Zzbaby'), false);
  });

  /* --------------------------------------------------------------- taking it back */
  await test('taken back: the same pregnancy, answers and doctor’s date; no baby', async () => {
    const b = await person({ weeks: 30, intake: { mood: 'Often', multiples: 'Twins' } });
    const doc = (await db.one('SELECT id FROM doctors ORDER BY id LIMIT 1')).id;
    await pregnancyModel.setDueDate(b, doc, day(65));
    const was = await pregnancyModel.forUser(b);
    await stage.change(b, { to: 'new-mother', birthDate: day(0), delivery: 'vaginal' });
    assert.deepEqual((await stage.check(b)).undo, { from: 'pregnant', to: 'new-mother' });
    assert.equal((await stage.undo(b)).to, 'pregnant');
    const now = await pregnancyModel.forUser(b);
    for (const k of ['lmp', 'own_lmp', 'eddByDoctor', 'week', 'pre_weight_kg', 'closed_at']) assert.equal(now[k], was[k], k);
    assert.equal((await kids(b)).length, 0);
    assert.deepEqual((await her(b)).intake, { mood: 'Often', multiples: 'Twins' });
    await assert.rejects(stage.undo(b), /nothing to take back/);
  });
  await test('taken back from a loss; and not once a day has passed, or something is logged for the baby', async () => {
    const b = await person({ weeks: 20 });
    await stage.change(b, { to: 'loss' }); await stage.undo(b);
    assert.equal((await pregnancyModel.forUser(b)).week, 20); assert.equal((await stage.check(b)).ask, null);
    await stage.change(b, { to: 'new-mother', birthDate: day(0) });
    await db.run('INSERT INTO child_logs (child_id, date, feeds) VALUES ($1, $2, 3)', [(await kids(b))[0].id, day(0)]);
    await assert.rejects(stage.undo(b), /already logged/); assert.equal((await kids(b)).length, 1);
    await db.run("UPDATE stage_changes SET changed_at = now() - interval '25 hours' WHERE user_id = $1", [b]);
    assert.equal((await stage.check(b)).undo, null);
  });
  await test('a second pregnancy taken back brings the first one’s row back', async () => {
    const b = await person({ at: 'parent', born: 500, intake: { first: 'Yes' } });
    await db.run("INSERT INTO pregnancies (user_id, lmp, closed_at, outcome) VALUES ($1, $2, now() - interval '500 days', 'birth')", [b, day(-775)]);
    await stage.change(b, { to: 'pregnant', dates: 'lmp', date: day(-40) }); await stage.undo(b);
    assert.equal((await db.one('SELECT lmp FROM pregnancies WHERE user_id = $1', [b])).lmp, day(-775));
    assert.equal((await db.sql('SELECT 1 FROM past_pregnancies WHERE user_id = $1', [b])).length, 0);
    assert.equal((await her(b)).intake.first, 'Yes');
  });

  /* ------------------------------------------------------------- the questionnaire */
  await test('the questionnaire saves the stage and its answers together or not at all', async () => {
    const b = await person({ at: 'planning', intake: { trying: 'Just starting' } });
    let r = await call(profileApi.saveOnboarding, b, { stage: 'pregnant', lmp: day(-400), bloodGroup: 'O+', intake: { first: 'Yes' } });
    assert.equal(r.status, 400); assert.match(r.body.error, /44 weeks/);
    let u = await her(b);
    assert.equal(u.stage, 'planning'); assert.equal(u.blood_group, null); assert.equal(u.intake.first, undefined);
    r = await call(profileApi.saveOnboarding, b, { stage: 'pregnant', lmp: day(-70), heightCm: 158, weightKg: 52, intake: { first: 'Yes' } });
    assert.equal(r.status, 200, r.body.error); u = await her(b);
    assert.equal(u.stage, 'pregnant'); assert.equal(u.intake.first, 'Yes');
    assert.equal((await pregnancyModel.forUser(b)).pre_weight_kg, 52);
    assert.equal((await call(profileApi.onboarding, b)).body.data.lmp, day(-70), 'a pregnancy going on still fills in its date');
  });
  await test('an older copy of the app: the stage, then the answers', async () => {
    const b = await person({ at: 'parent', born: 500 });
    await db.run("INSERT INTO pregnancies (user_id, lmp, closed_at, outcome) VALUES ($1, $2, now() - interval '500 days', 'birth')", [b, day(-775)]);
    await userModel.setStage(b, 'pregnant');
    await call(profileApi.saveOnboarding, b, { lmp: day(-60) });
    assert.equal((await pregnancyModel.forUser(b)).week, 8);
    assert.equal((await db.sql('SELECT 1 FROM past_pregnancies WHERE user_id = $1', [b])).length, 1);
  });

  /* ----------------------------------------------------------------- after one year */
  await test('a year after the birth the rules are a parent’s, whether or not she has said so', async () => {
    assert.equal(clinical.stageOf({ stage: 'new-mother', postpartumDays: 365 }), 'new-mother');
    assert.equal(clinical.stageOf({ stage: 'new-mother', postpartumDays: 366 }), 'parent');
    assert.equal(clinical.stageOf({ stage: 'new-mother' }), 'new-mother');
    const b = await person({ at: 'new-mother', born: 420 });
    assert.equal((await guidanceModel.context(b)).stage, 'parent');
    const plan = exercisePlanModel.evaluate(await exercisePlanModel.contextFor(b));
    assert.equal(plan.profile?.postpartumWeeks ?? null, null);
    const c = await person({ at: 'new-mother', born: 40 });
    assert.equal((await guidanceModel.context(c)).stage, 'new-mother');
  });

  /* -------------------------------------------------------------------- when to ask */
  const T = '2026-06-15'; const on = (k) => new Date(Date.parse(`${T}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
  const ask = (f) => stage.askFor({ today: T, ...f })?.kind ?? null;
  await test('never after a loss, whatever the dates say', () => {
    assert.equal(ask({ stage: 'loss', lmp: on(-300), since: on(-400), childDob: on(-400), nextOn: on(-1), lastDay: on(-90) }), null);
  });
  await test('pregnant: silent before 37 weeks, weekly then, daily from the date', () => {
    assert.equal(ask({ stage: 'pregnant', lmp: on(-258), lastDay: on(-1) }), null);
    assert.equal(ask({ stage: 'pregnant', lmp: on(-259) }), 'near'); assert.equal(ask({ stage: 'pregnant', lmp: on(-280) }), 'due');
    const next = (d) => stage.afterLater({ kind: d >= 280 ? 'due' : 'near', left: 280 - d }, { today: T, lmp: on(-d), laters: 0 });
    assert.equal(next(259).nextOn, on(7)); assert.equal(next(277).nextOn, on(3), 'not past the date itself'); assert.equal(next(281).nextOn, on(1));
    assert.equal(next(286).advice, null); assert.equal(next(287).advice, 'overdue'); assert.equal(next(309).advice, 'dates');
  });
  await test('pregnant and away for three weeks: asked gently; without dates, once a month', () => {
    assert.equal(ask({ stage: 'pregnant', lmp: on(-100), lastDay: on(-21) }), 'still'); assert.equal(ask({ stage: 'pregnant', lmp: on(-100), lastDay: on(-20) }), null);
    assert.equal(ask({ stage: 'pregnant', since: on(-30) }), 'still'); assert.equal(ask({ stage: 'pregnant', since: on(-29) }), null);
  });
  await test('planning monthly, or every two months after a long try; and it can be switched off', () => {
    assert.equal(ask({ stage: 'planning', since: on(-29) }), null); assert.equal(ask({ stage: 'planning', since: on(-30) }), 'planning');
    assert.equal(ask({ stage: 'planning', since: on(-300), nextOn: on(1) }), null); assert.equal(ask({ stage: 'planning', since: on(-300), never: true }), null);
    assert.equal(stage.afterLater({ kind: 'planning' }, { today: T, trying: 'Over a year', laters: 0 }).nextOn, on(60));
  });
  await test('the first birthday: that day, daily for three days, then weekly; 29 February too', () => {
    assert.equal(ask({ stage: 'new-mother', childDob: '2025-06-16' }), null); assert.equal(ask({ stage: 'new-mother', childDob: '2025-06-15' }), 'birthday');
    assert.equal(stage.askFor({ stage: 'new-mother', childDob: '2024-02-29', today: '2025-02-28' }), null);
    assert.equal(stage.askFor({ stage: 'new-mother', childDob: '2024-02-29', today: '2025-03-01' }).kind, 'birthday');
    const later = (laters) => stage.afterLater({ kind: 'birthday' }, { today: T, laters }).nextOn;
    assert.deepEqual([later(0), later(2), later(3)], [on(1), on(1), on(7)]);
  });
  await test('"not yet" holds for the day on every phone, and "do not ask" only where it may', async () => {
    const b = await person({ weeks: 40 });
    assert.equal((await stage.check(b)).ask.kind, 'due');
    await stage.later(b, { never: true });
    assert.equal((await stage.check(b)).ask, null);
    assert.equal((await stage.check(b, new Date(Date.now() + 86400000))).ask.kind, 'due', 'a due date cannot be switched off');
    const c = await person({ at: 'planning', joined: 40 });
    assert.equal((await stage.check(c)).ask.kind, 'planning'); await stage.later(c, { never: true });
    assert.equal((await stage.check(c, new Date(Date.now() + 400 * 86400000))).ask, null);
    await stage.change(c, { to: 'pregnant', dates: 'unknown' }); await stage.change(c, { to: 'planning' });
    assert.equal((await stage.check(c, new Date(Date.now() + 31 * 86400000))).ask.kind, 'planning', 'a new start asks again');
  });

  /* ----------------------------------------------------------------- word to a phone */
  await test('the phone: on the date and a few times after, by day, naming nothing', async () => {
    await db.run("DELETE FROM users WHERE email LIKE '%@stage-test.invalid'");
    const due = await person({ weeks: 40, language: 'bn' }); const before = await person({ weeks: 39 });
    const lost = await person({ weeks: 40 }); await stage.change(lost, { to: 'loss' });
    const bday = await person({ at: 'new-mother' });
    await db.run("INSERT INTO children (user_id, name, dob) VALUES ($1, 'Zzbaby', ($2::date - interval '1 year')::date)", [bday, day(0)]);
    const mine = () => pushed.filter((p) => [due, before, lost, bday].includes(p.userId));
    await stage.remind(NIGHT); assert.equal(mine().length, 0);
    await stage.remind(NOON); await stage.remind(NOON);
    assert.deepEqual(mine().map((p) => p.userId).sort((x, y) => x - y), [due, bday]);
    assert.match(mine().find((p) => p.userId === due).body, /[\u0980-\u09FF]/);
    assert.doesNotMatch(JSON.stringify(mine()), /baby|birth|pregnan|Zz|শিশু|জন্ম|গর্ভ/i);
    pushed.length = 0; await stage.remind(new Date(NOON.getTime() + 86400000)); assert.equal(mine().filter((p) => p.userId === due).length, 0, 'not the next day');
    await stage.remind(new Date(NOON.getTime() + 3 * 86400000)); assert.equal(mine().filter((p) => p.userId === due).length, 1, 'again after three days');
  });

  /* ------------------------------------------------------- before the migration is applied */
  await test('before the migration she can still change her stage, and nothing asks', async () => {
    const b = await person({ at: 'planning', joined: 60 });
    await db.run('ALTER TABLE stage_asks RENAME TO stage_asks_away'); await db.run('ALTER TABLE stage_changes RENAME TO stage_changes_away');
    try {
      delete require.cache[require.resolve('../models/stageModel')];
      const fresh = require('../models/stageModel');
      assert.deepEqual(await fresh.check(b), { ask: null, undo: null, child: null });
      await fresh.change(b, { to: 'pregnant', dates: 'lmp', date: day(-60) });
      assert.equal((await her(b)).stage, 'pregnant'); assert.equal((await pregnancyModel.forUser(b)).week, 8);
    } finally {
      await db.run('ALTER TABLE stage_asks_away RENAME TO stage_asks'); await db.run('ALTER TABLE stage_changes_away RENAME TO stage_changes');
    }
  });

  await db.run("DELETE FROM users WHERE email LIKE '%@stage-test.invalid'");
  console.log(`\n  ${passed} passed${failed ? `, ${failed} FAILED` : ''}\n`);
  await db.pool.end();
  process.exit(failed ? 1 : 0);
})();
