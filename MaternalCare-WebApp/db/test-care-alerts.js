/**
 * What happens after a dangerous reading is saved: her own answer, the
 * message to her doctors, the doctor's list, her guardian's page and the PDF.
 *
 *   DATABASE_URL=postgres://…@127.0.0.1/… npm run alerts:test
 *
 * It creates people and saves readings, so it only runs against a database on
 * this machine, and removes what it made.
 */
const { Writable } = require('stream');

const host = (() => { try { return new URL(process.env.DATABASE_URL).hostname; } catch { return ''; } })();
if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
  console.error('  Refusing to run: this test writes, so DATABASE_URL must point at this machine.');
  process.exit(2);
}

const db = require('../config/db');
const { check, section, done } = require('./test-clinical-rules');
const pushModel = require('../models/pushModel');
const userModel = require('../models/userModel');
const careAlertModel = require('../models/careAlertModel');
const patientModel = require('../models/patientModel');
const guardianModel = require('../models/guardianModel');
const guidanceModel = require('../models/guidanceModel');
const exercisePlanModel = require('../models/exercisePlanModel');
const vitalApi = require('../controllers/api/vitalApiController');
const symptomApi = require('../controllers/api/symptomApiController');
const childApi = require('../controllers/api/childApiController');
const profileApi = require('../controllers/api/profileApiController');
const pregnancyModel = require('../models/pregnancyModel');
const childModel = require('../models/childModel');
const riskApi = require('../controllers/api/riskApiController');
const reportApi = require('../controllers/api/reportApiController');

const pushes = [];
pushModel.sendToUser = async (id, payload) => { pushes.push({ id, ...payload }); return { devices: 1, delivered: 1 }; };

const day = (ago = 0) => { const d = new Date(Date.now() - ago * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const settle = () => new Promise((r) => { setTimeout(r, 120); });
const made = [];

/** One request through a controller, as one signed-in person. */
async function call(handler, user, { body = {}, params = {}, query = {} } = {}) {
  userModel.current = async () => userModel.find(user.id);
  let status = 200;
  let out;
  let failed = null;
  const res = { status(s) { status = s; return this; }, json(j) { out = j; return this; }, set() { return this; }, setHeader() {} };
  await handler({ body, params, query, user, headers: {} }, res, (err) => { failed = err; });
  await settle();
  if (failed) throw failed;
  return { status, body: out };
}

async function person({ stage = 'pregnant', weeks = null, born = null, language = 'en', conditions = '', intake = {} }) {
  const u = await db.one(
    `INSERT INTO users (name, role, email, age, stage, conditions, language, intake)
     VALUES ('Zzneutral Person', 'mother', $1, 27, $2, $3, $4, $5) RETURNING *`,
    [`t${Date.now()}${made.length}@example.test`, stage, conditions, language, JSON.stringify(intake)],
  );
  made.push(u.id);
  if (weeks !== null) await db.run('INSERT INTO pregnancies (user_id, lmp, height_cm, pre_weight_kg) VALUES ($1, $2, 155, 55)', [u.id, day(weeks * 7)]);
  if (born !== null) await db.run("INSERT INTO children (user_id, name, dob, gender) VALUES ($1, 'Zzbaby', $2, 'female')", [u.id, day(born)]);
  await db.run(`INSERT INTO appointments (user_id, doctor_id, date, status) VALUES ($1, $2, $3, 'accepted')`, [u.id, doctor.id, day(-3)]);
  await db.run(`INSERT INTO emergency_contacts (user_id, name, relation, phone, access_token) VALUES ($1, 'G', 'Husband', '0', $2)`, [u.id, `tok-${u.id}-${Date.now()}`]);
  return u;
}
const guardianOf = async (u) => {
  const c = await db.one('SELECT access_token FROM emergency_contacts WHERE user_id = $1', [u.id]);
  return guardianModel.dashboard(c.access_token);
};
const onList = async (u) => (await patientModel.allForDoctor(doctor.id)).find((p) => p.id === String(u.id));

let doctor;
(async () => {
  const clinician = await db.one("INSERT INTO users (name, role, email) VALUES ('Zzdoctor', 'clinician', $1) RETURNING id", [`d${Date.now()}@example.test`]);
  made.push(clinician.id);
  doctor = await db.one("INSERT INTO doctors (user_id, name, specialty) VALUES ($1, 'Zzdoctor', 'Obstetrics') RETURNING *", [clinician.id]);

  section('a dangerous blood pressure');
  const ana = await person({ weeks: 32 });
  let r = await call(vitalApi.create, ana, { body: { systolic: 172, diastolic: 116 } });
  check('the save answers with what to do', r.body.meta?.care?.urgency === 'emergency' && /hospital/i.test(r.body.meta.care.action.label), r.body.meta);
  check('her doctor and her own devices are told', pushes.some((p) => p.id === clinician.id) && pushes.some((p) => p.id === ana.id), pushes);
  check('no name, reading or symptom in the message', pushes.every((p) => !/Zz|172|116|pressure|bleed/i.test(`${p.title} ${p.body}`)), pushes);
  const sent = pushes.length;
  await call(vitalApi.create, ana, { body: { systolic: 174, diastolic: 116 } });
  check('the same finding again today is not sent twice', pushes.length === sent, pushes.length - sent);
  let row = await onList(ana);
  check('the doctor’s list says so', row.urgency === 'emergency' && row.risk === 'high' && row.score <= 20, { u: row.urgency, r: row.risk, s: row.score });
  let g = await guardianOf(ana);
  check('her guardian sees it first', g.overview.status === 'high' && g.insight[0].level === 'urgent' && /hospital/.test(g.insight[0].help), g.insight[0]);

  section('a weight on its own after a dangerous reading');
  await db.run('INSERT INTO vitals (user_id, date, weight_kg) VALUES ($1, $2, 63)', [ana.id, day(0)]);
  check('does not hide it from the doctor', (await onList(ana)).urgency === 'emergency');
  check('does not make the guardian page say settled', (await guardianOf(ana)).overview.status === 'high');

  section('plans built from the live record');
  const plan = await guidanceModel.forUser(ana.id);
  check('care plan: go now, on top', plan.lifestyle[0].priority === 'urgent' && !/within the week/.test(JSON.stringify(plan)), plan.lifestyle[0].title);
  const ex = await exercisePlanModel.planFor(ana.id);
  check('exercise: paused', ex.status === 'paused', ex.status);

  section('symptoms');
  const bina = await person({ weeks: 10, language: 'bn' });
  pushes.length = 0;
  r = await call(symptomApi.replace, bina, { body: { symptoms: [{ name: 'I want to kill myself', intensity: 'mid', daysPresent: 1 }] } });
  check('a private emergency is answered', r.body.meta?.care?.urgency === 'emergency', r.body);
  check('her doctors are told, without saying what', pushes.some((p) => p.id === clinician.id) && !/kill|suicid|\bharm/i.test(JSON.stringify(pushes)), pushes);
  g = await guardianOf(bina);
  check('her guardian is not', !/kill|suicid|\bharm|মরে|আত্মহত্যা/i.test(JSON.stringify(g)), g.insight);
  const kept = await db.sql('SELECT finding FROM care_alerts WHERE user_id = $1', [bina.id]);
  check('the log of messages keeps rule names only', kept.length > 0 && kept.every((k) => /^[sxvw]:/.test(k.finding) && !/kill/.test(k.finding)), kept);
  pushes.length = 0;
  r = await call(symptomApi.replace, bina, { body: { symptoms: [{ name: 'Fatigue', intensity: 'mild', daysPresent: 1 }] } });
  check('ordinary tiredness tells nobody', pushes.length === 0 && r.body.meta?.care?.urgency === 'none', r.body.meta);
  await call(symptomApi.replace, bina, { body: { symptoms: [{ name: 'weird blood zzkt qwerty', intensity: 'mid', daysPresent: 1 }] } });
  const page = JSON.stringify((await guardianOf(bina)).insight);
  check('nor shown to her guardian', !/zzkt|qwerty/i.test(page), page.slice(0, 300));
  await call(symptomApi.replace, bina, { body: { symptoms: [{ name: 'weird blood zzkt qwerty', intensity: 'mid', daysPresent: 6 }] } });
  check('not after several days either', !/zzkt|qwerty/i.test(JSON.stringify((await guardianOf(bina)).insight)));
  const odd = await db.sql("SELECT finding FROM care_alerts WHERE user_id = $1 AND finding LIKE 's:?%'", [bina.id]);
  check('her own unrecognised words are not copied into the log', odd.every((k) => !/zzkt|blood/.test(k.finding)), odd);

  // the app sends an entry back with the day it was first logged
  const longAgo = new Date(Date.now() - 20 * 86400000).toISOString();
  await call(symptomApi.replace, bina, { body: { symptoms: [{ name: 'Heavy bleeding', intensity: 'high', daysPresent: 20, confirmedToday: true, loggedAt: longAgo }] } });
  r = await call(riskApi.mine, bina);
  check('a bleed confirmed today, first logged 20 days ago, is still an emergency', r.body.data?.rules?.urgency === 'emergency', r.body.data?.rules?.urgency);
  await call(symptomApi.replace, bina, { body: { symptoms: [{ name: 'Heavy bleeding', intensity: 'high', daysPresent: 1, confirmedToday: false, loggedAt: longAgo }] } });
  r = await call(riskApi.mine, bina);
  check('one from 20 days ago that nobody confirmed is not', r.body.data?.rules?.urgency !== 'emergency', r.body.data?.rules?.urgency);

  section('counting kicks');
  const kona = await person({ weeks: 30 });
  await db.run('INSERT INTO vitals (user_id, date, systolic, diastolic) VALUES ($1, $2, 112, 70)', [kona.id, day(0)]);
  pushes.length = 0;
  r = await call(profileApi.saveDailyLog, kona, { body: { mood: 'Calm' } });
  check('a day without a count says nothing', pushes.length === 0 && !r.body.meta, r.body.meta);
  r = await call(profileApi.saveDailyLog, kona, { body: { kicks: 0 } });
  check('none felt at week 30: go now', r.body.meta?.care?.urgency === 'emergency', r.body.meta);
  check('and her doctor is told', pushes.some((p) => p.id === clinician.id), pushes);
  check('the doctor’s list says so', (await onList(kona)).urgency === 'emergency');
  const early = await person({ weeks: 12 });
  pushes.length = 0;
  r = await call(profileApi.saveDailyLog, early, { body: { kicks: 0 } });
  check('none felt at week 12 is ordinary', pushes.length === 0 && r.body.meta?.care?.urgency !== 'emergency', r.body.meta);

  section('weight gained');
  const gain = async (weeks, kg, intake) => {
    const u = await person({ weeks, intake });
    await db.run('INSERT INTO vitals (user_id, date, weight_kg) VALUES ($1, $2, $3)', [u.id, day(0), 55 + kg]);
    return pregnancyModel.weightGain(u.id);
  };
  let w = await gain(28, 12, {});
  check('12 kg by week 28 is over the range for one baby', w.status === 'above', w);
  w = await gain(28, 12, { multiples: 'Twins' });
  check('and within it for twins', w.status === 'on-track' && /twins/.test(w.note), w);
  check('the chart says the same as the words: this week, and the total at 40',
    w.band[w.week].low === w.expected.low && w.band[w.week].high === w.expected.high
      && w.band[40].low === w.totalRange.low && w.band[40].high === w.totalRange.high && w.weights.at(-1).kg === w.currentWeightKg);
  check('a kilo lost to sickness at week 9 is not "below"', (await gain(9, -1, {})).status === 'on-track');
  w = await gain(9, -4, {});
  check('four kilos lost is', w.status === 'below' && /doctor this week/.test(w.note), w);

  section('a baby');
  const mina = await person({ stage: 'new-mother', born: 20 });
  pushes.length = 0;
  r = await call(childApi.saveLog, mina, { body: { tempC: 38.6 } });
  check('fever at 20 days: go now', r.body.data?.care?.urgency === 'emergency', r.body.data?.care);
  check('and her doctor is told', pushes.some((p) => p.id === clinician.id), pushes);
  g = await guardianOf(mina);
  check('new mother: her guardian is not told labour is near', !/labour|full term/i.test(JSON.stringify(g.insight)), g.insight);
  check('and "no recent blood pressure" is not settled', g.overview.status === 'watch', g.overview.status);

  section('the old pregnancy is put away');
  const mou = await person({ weeks: 34, conditions: 'High blood pressure' });
  await db.run('INSERT INTO vitals (user_id, date, systolic, diastolic, weight_kg) VALUES ($1, $2, 142, 93, 58)', [mou.id, day(0)]);
  const gainFor = async () => (await call(profileApi.weightGain, mou)).body.data;
  check('a pregnant woman sees her weight gain', (await gainFor())?.week === 34);
  for (const next of ['loss', 'new-mother', 'parent']) {
    await db.run('UPDATE users SET stage = $2 WHERE id = $1', [mou.id, next]);
    check(`${next}: no "expected by week 34"`, (await gainFor()) === null);
  }
  const built = await require('../models/guidanceModel').forUser(mou.id);
  const reasons = JSON.stringify(built.basis);
  check('a built gives each reason once, in plain words', built.basis.filter((b) => /blood pressure/i.test(b)).length === 1 && !/your stage/.test(reasons), built.basis);

  section("the doctor's list");
  const nila = await person({ weeks: 33 });
  await call(vitalApi.create, nila, { body: { systolic: 168, diastolic: 114 } });
  const mine = await onList(nila);
  check('each finding carries its own urgency and day', mine.concerns.some((c) => c.urgency === 'emergency' && c.when === 'today' && /168\/114/.test(c.title)), mine.concerns);
  const count = async () => (await require('../models/analyticsModel').trimesterSplit(doctor.id)).third;
  const before = await count();
  await db.run("UPDATE users SET stage = 'new-mother' WHERE id = $1", [nila.id]);
  check('a mother who has given birth leaves the third trimester', (await count()) === before - 1, before);

  section('a second baby');
  const tuli = await person({ weeks: 40, born: 700 });
  const kids = async () => db.sql('SELECT name, dob::text AS dob FROM children WHERE user_id = $1 ORDER BY dob', [tuli.id]);
  await childModel.save(tuli.id, { name: 'Zzbaby', dob: day(690) });
  check('a corrected birthday stays one child', (await kids()).length === 1 && (await kids())[0].dob === day(690), await kids());
  r = await call(profileApi.onboarding, tuli);
  check('the older child is not offered as the new baby', !JSON.stringify(r.body).includes('"baby_name":"Zzbaby"') && JSON.stringify(r.body).includes('"child_name":"Zzbaby"'), r.body);
  await childModel.save(tuli.id, { dob: day(2) });
  let both = await kids();
  check('a birth keeps the older child', both.length === 2 && both[0].dob === day(690) && both[0].name === 'Zzbaby', both);
  check('and the dashboard follows the newborn', (await childModel.forUser(tuli.id)).ageMonths < 1);
  await childModel.save(tuli.id, { name: 'Zznew', dob: day(3) });
  both = await kids();
  check('naming the newborn later is not a third child', both.length === 2 && both[1].name === 'Zznew', both);
  const typo = await person({ stage: 'parent', born: 900 });
  await childModel.save(typo.id, { name: 'Zzbaby', dob: day(535) });
  check('a wrong year put right is not a second child', (await db.sql('SELECT id FROM children WHERE user_id = $1', [typo.id])).length === 1);

  section('after a loss');
  const lina = await person({ weeks: 14 });
  await userModel.setStage(lina.id, 'loss');
  r = await call(riskApi.mine, lina);
  check('risk: no week, no kicks', r.body.data?.stage === 'loss' && !/week 1\d|baby/i.test(JSON.stringify(r.body.data.rules)), r.body.data?.rules?.factors);
  g = await guardianOf(lina);
  check('guardian: no week, no due date, no baby', g.overview.week === null && g.overview.dueDate === null && !/\bbaby|trimester|labour/i.test(JSON.stringify(g.insight)), g.overview);
  row = await onList(lina);
  check('doctor’s list: shown as after a loss, no week', row.stage === 'loss' && row.week === null, { s: row.stage, w: row.week });
  const lossPlan = await guidanceModel.forUser(lina.id);
  check('care plan: nothing about a baby', !/\b(the|your) baby\b|trimester|kick/i.test(JSON.stringify([lossPlan.lifestyle, lossPlan.nutrition, lossPlan.exercise, lossPlan.targets])));

  section('the PDF report');
  for (const u of [ana, bina, mina, lina]) {
    userModel.current = async () => userModel.find(u.id);
    const parts = [];
    const res = new Writable({ write(chunk, _e, cb) { parts.push(chunk); cb(); } });
    res.setHeader = () => {};
    let failed = null;
    await new Promise((resolve) => { res.on('finish', resolve); reportApi.mine({ user: u }, res, (err) => { failed = err; resolve(); }); });
    check(`builds for stage ${u.id === lina.id ? 'loss' : u.stage}, language ${u.language}`, !failed && Buffer.concat(parts).subarray(0, 4).toString() === '%PDF', failed?.message);
  }

  section('before the migration has been applied');
  await db.run('ALTER TABLE care_alerts RENAME TO care_alerts_away');
  try {
    pushes.length = 0;
    const f = [{ id: 'v:bp_crisis', level: 'emergency' }];
    await careAlertModel.tell(mina, null, f);
    const first = pushes.length;
    await careAlertModel.tell(mina, null, f);
    check('still sends, and still only once', first > 0 && pushes.length === first, [first, pushes.length]);
  } finally { await db.run('ALTER TABLE care_alerts_away RENAME TO care_alerts'); }
})().catch((err) => { check(`ran to the end`, false, err.stack); }).finally(async () => {
  await db.run('DELETE FROM users WHERE id = ANY($1::int[])', [made]).catch(async () => {
    await db.run('DELETE FROM appointments WHERE user_id = ANY($1::int[])', [made]);
    await db.run('DELETE FROM doctors WHERE user_id = ANY($1::int[])', [made]);
    await db.run('DELETE FROM users WHERE id = ANY($1::int[])', [made]);
  }).catch((err) => check('cleans up after itself', false, err.message));
  done();
  await db.pool.end();
});
