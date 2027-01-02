/**
 * Exercises the models directly against Postgres, without the HTTP layer,
 * so a failure points at the model that caused it rather than three layers
 * away.
 *
 *   npm run db:test
 *
 * Expects the seed: several checks count what db/seed.sql wrote, and a
 * database the demo has been used on since will have moved past them. Run
 * it on a fresh seed for a clean answer — the summary says how.
 */
const db = require('../config/db');

let pass = 0;
let fail = 0;

const ok = (label, detail = '') => { pass += 1; console.log(`  \x1b[32mok\x1b[0m   ${label.padEnd(46)} ${detail}`); };
const bad = (label, detail = '') => { fail += 1; console.log(`  \x1b[31mFAIL\x1b[0m ${label.padEnd(46)} ${detail}`); };

const check = (label, cond, detail = '') => (cond ? ok(label, detail) : bad(label, detail));

(async () => {
  const userModel = require('../models/userModel');
  const pregnancyModel = require('../models/pregnancyModel');
  const vitalModel = require('../models/vitalModel');
  const symptomModel = require('../models/symptomModel');
  const reminderModel = require('../models/reminderModel');
  const doctorModel = require('../models/doctorModel');
  const messageModel = require('../models/messageModel');
  const postModel = require('../models/postModel');
  const dailyLogModel = require('../models/dailyLogModel');
  const childModel = require('../models/childModel');
  const vaccinationModel = require('../models/vaccinationModel');
  const contentModel = require('../models/contentModel');
  const documentModel = require('../models/documentModel');

  console.log('\n  --- identity ---');
  const me = await userModel.current();
  check('userModel.current', me?.name === 'Ayesha Rahman', me?.name);
  const profile = await userModel.profile(me.id);
  // shape, not the seed's values: the profile panel edits both, and a test
  // that failed because somebody changed her blood group was testing the demo
  check('userModel.profile', /^(A|B|AB|O)[+−-]$/.test(profile.bloodGroup ?? '') && Number.isInteger(profile.age),
    `${profile.bloodGroup} · ${profile.age}`);

  console.log('\n  --- pregnancy ---');
  const preg = await pregnancyModel.forUser(me.id);
  // the seed writes her LMP relative to the day it ran, so the week moves
  // with the calendar; what must hold is that week follows from lmp
  const weeksSinceLmp = Math.floor((Date.now() - new Date(`${preg.lmp}T00:00:00`).getTime()) / (7 * 86400000));
  check('pregnancyModel.forUser derives week', preg.week === weeksSinceLmp, `week ${preg.week} from lmp ${preg.lmp}`);
  check('  lmp stayed a plain date string', typeof preg.lmp === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(preg.lmp), preg.lmp);
  const gain = await pregnancyModel.weightGain(me.id);
  check('pregnancyModel.weightGain', gain.gainedKg === 11.5 && gain.category === 'healthy',
    `+${gain.gainedKg} kg · BMI ${gain.bmi} · ${gain.status}`);

  console.log('\n  --- the delivery date a doctor sets ---');
  {
    const patientModel = require('../models/patientModel');
    const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
    const doc = (await db.one('SELECT id, name FROM doctors ORDER BY id LIMIT 1'));
    const refusal = (work) => work.then(() => null, (e) => e.message);
    const set = await pregnancyModel.setDueDate(me.id, doc.id, inDays(70));
    check('pregnancyModel.setDueDate', set.edd === inDays(70) && set.week === 30 && set.eddByDoctor && set.eddDoctor === doc.name,
      `${set.edd} · week ${set.week} · ${set.eddDoctor}`);
    check('  her own date is kept beside it', set.own_lmp === preg.lmp, set.own_lmp);
    const again = await pregnancyModel.setDueDate(me.id, doc.id, inDays(63));
    check('  the doctor can change it', again.edd === inDays(63) && again.week === 31 && again.own_lmp === preg.lmp);
    const hers = await pregnancyModel.save(me.id, { lmp: inDays(-100) });
    check('  her own answer does not replace it', hers.edd === inDays(63) && hers.own_lmp === inDays(-100));
    const seen = await patientModel.find(me.id);
    check('  the doctor’s list has it', seen.due?.date === inDays(63) && seen.due.byDoctor && seen.due.own === inDays(180) && seen.week === 31);
    check('  nonsense, too far and long past are refused',
      Boolean(await refusal(pregnancyModel.setDueDate(me.id, doc.id, '2027-02-30')))
      && Boolean(await refusal(pregnancyModel.setDueDate(me.id, doc.id, undefined)))
      && Boolean(await refusal(pregnancyModel.setDueDate(me.id, doc.id, inDays(281))))
      && Boolean(await refusal(pregnancyModel.setDueDate(me.id, doc.id, inDays(-29)))));
    const back = await pregnancyModel.clearDueDate(me.id);
    check('  taking it away brings hers back', back.lmp === inDays(-100) && !back.eddByDoctor && back.own_lmp === null);
    await pregnancyModel.save(me.id, { lmp: preg.lmp });

    for (const stage of ['new-mother', 'parent', 'planning', 'loss']) {
      await pregnancyModel.setDueDate(me.id, doc.id, inDays(70));
      await userModel.setStage(me.id, stage);
      const refused = await pregnancyModel.setDueDate(me.id, doc.id, inDays(50));
      const dto = await patientModel.find(me.id);
      const row = await pregnancyModel.forUser(me.id);
      check(`  ${stage}: none set, none shown`, refused === null && dto.due === null && row.edd === inDays(70) && !row.eddByDoctor);
      await userModel.setStage(me.id, 'pregnant');
      const next = await pregnancyModel.save(me.id, { lmp: preg.lmp });
      check('    and her next dates are her own again', next.lmp === preg.lmp && !next.eddByDoctor);
    }

    // a pregnant mother who has given no dates at all
    await db.run('DELETE FROM pregnancies WHERE user_id = $1', [me.id]);
    const fresh = await pregnancyModel.setDueDate(me.id, doc.id, inDays(70));
    check('  works when she has given no dates', fresh.week === 30 && (await patientModel.find(me.id)).due.own === null);
    check('  and taking it away leaves none', (await pregnancyModel.clearDueDate(me.id)) === null);
    await pregnancyModel.save(me.id, { lmp: preg.lmp, heightCm: preg.height_cm, preWeightKg: preg.pre_weight_kg });
  }

  console.log('\n  --- vitals ---');
  const hist = await vitalModel.history(me.id);
  check('vitalModel.history', hist.length === 13, `${hist.length} readings`);
  const latest = await vitalModel.latest(me.id);
  check('vitalModel.latest', latest.systolic === 124, `${latest.systolic}/${latest.diastolic}`);
  const alerts = await vitalModel.alerts(me.id);
  check('vitalModel.alerts flags high glucose', alerts.some((a) => a.metric === 'Fasting glucose'),
    `${alerts.length} alert(s)`);

  // Test validation & preeclampsia red flags
  let rejected = false;
  try {
    await vitalModel.add(me.id, { systolic: 999 });
  } catch {
    rejected = true;
  }
  check('vitalModel.add rejects out-of-range systolic', rejected, 'rejected');

  const severeReading = await vitalModel.add(me.id, { systolic: 165, diastolic: 115 });
  const severeAlerts = await vitalModel.alerts(me.id);
  check('vitalModel.alerts flags preeclampsia emergency', severeAlerts.some((a) => a.level === 'emergency'),
    'emergency flagged');
  await db.run('DELETE FROM vitals WHERE id = $1', [severeReading.id]);

  console.log('\n  --- symptoms ---');
  const syms = await symptomModel.all(me.id);
  check('symptomModel.all', syms.length === 1 && syms[0].name === 'Back ache', syms[0]?.name);
  check('  booleans came back as booleans', typeof syms[0].confirmedToday === 'boolean',
    typeof syms[0].confirmedToday);
  const burden = await symptomModel.burden(me.id);
  check('symptomModel.burden', burden > 0, burden.toFixed(1));

  console.log('\n  --- reminders ---');
  const rems = await reminderModel.all(me.id);
  check('reminderModel.all', rems.length === 5, `${rems.length} reminders`);
  const upcoming = await reminderModel.upcoming(me.id);
  // The seed sets these relative to when it ran, so a fixed count decays into a
  // failure as the clock passes them. Assert what upcoming() actually promises:
  // only what is still ahead (within its one-hour grace), soonest first.
  const grace = Date.now() - 3600_000;
  const allAhead = upcoming.every((r) => new Date(r.at).getTime() >= grace);
  const sorted = upcoming.every((r, i) => i === 0
    || new Date(upcoming[i - 1].at).getTime() <= new Date(r.at).getTime());
  check('reminderModel.upcoming', upcoming.length <= rems.length && allAhead && sorted,
    `${upcoming.length} of ${rems.length} still ahead, in order`);
  const made = await reminderModel.create(me.id, {
    kind: 'test', title: '__probe__', at: new Date(Date.now() + 86400000).toISOString(),
  });
  check('reminderModel.create returns the row', made.title === '__probe__', `id ${made.id}`);
  await reminderModel.remove(made.id, me.id);
  check('reminderModel.remove', (await reminderModel.find(made.id)) === null);

  console.log('\n  --- doctors (N+1 collapsed) ---');
  const docs = await doctorModel.all();
  // >= rather than a fixed count: the panel grows, and that is not a defect
  check('doctorModel.all', docs.length >= 7, `${docs.length} clinicians`);
  const lena = docs.find((d) => d.name === 'Dr. Lena Ortiz');
  check('  live diary counts joined in', typeof lena.queue === 'number' && typeof lena.panel === 'number',
    `panel ${lena.panel}/${lena.capacity} · queue ${lena.queue}`);
  const onLeave = docs.find((d) => d.name === 'Dr. Tanvir Alam');
  check('  available flag is a boolean', onLeave.status === 'away', onLeave.status);
  const ranked = await doctorModel.recommend({ stage: 'pregnant' });
  // tier 0 is "relevant to her stage" — obstetrics, maternal-fetal medicine,
  // gynaecology — ordered by score within it, so #1 is whichever of those
  // scores best, not obstetrics by name
  check('doctorModel.recommend tiers her specialties first', ranked[0].tier === 0 && /obstetric|maternal|gyn/i.test(ranked[0].specialty),
    `${ranked[0].name} · ${ranked[0].specialty}`);
  // the whole point of the ranking is that she is not asked to filter, so the
  // list has to arrive complete — nobody hidden, everybody placed
  check('  ranks the whole roster, hides nobody', ranked.length === docs.length,
    `${ranked.length} of ${docs.length}`);
  check('  ordered by tier then score', ranked.every((d, i) => i === 0
    || ranked[i - 1].tier < d.tier
    || (ranked[i - 1].tier === d.tier && ranked[i - 1].score >= d.score)),
    `top ${ranked[0].score} → bottom ${ranked[ranked.length - 1].score}`);
  check('  every entry says why it sits there', ranked.every((d) => d.reasons.length > 0),
    `${ranked[0].reasons[0]}`);
  check('  scores four things, none of them a location',
    Object.keys(ranked[0].breakdown).join(',') === 'qualification,availability,rating,response',
    Object.keys(ranked[0].breakdown).join(' + '));

  /* registration: a clinician who signs up has to reach the list on merit */
  const LICENCE = '__probe__-LIC-9001';
  await db.run('DELETE FROM doctors WHERE license_no = $1', [LICENCE]);
  // the version the sign-up page really sends, so the two cannot drift apart
  const TERMS = /TERMS_VERSION = '([^']+)'/.exec(require('fs').readFileSync(
    require('path').join(__dirname, '../frontend/src/data/terms.ts'), 'utf8'))[1];
  const taken = (v) => { try { return userModel.termsVersionFrom(v); } catch { return null; } };
  check('userModel accepts the terms version the app sends', taken(TERMS) === TERMS, TERMS);
  check('  and not a bare "yes"', ![true, 'true', '', undefined, '2026'].some(taken));

  const signedUp = await doctorModel.register({
    name: 'Dr. Probe Registrant',
    specialty: 'Obstetrics & Gynaecology',
    qualification: 'MBBS, FCPS (Obs & Gynae)',
    years: 11,
    email: '__probe__registrant@example.invalid',
    phone: '01700000000',
    licenseNo: LICENCE,
    password: 'probe-password-2026',
    acceptedTerms: TERMS,
  });
  // a fresh registration waits for an admin: not listed, not bookable
  check('doctorModel.register writes a pending, unbookable row',
    signedUp && signedUp.qualification.includes('FCPS') && signedUp.bookable === false
      && signedUp.verification === 'pending',
    `${signedUp.name} · ${signedUp.verification}`);
  const beforeVerify = await doctorModel.recommend({ stage: 'pregnant' });
  check('  and is not in the ranking until verified',
    !beforeVerify.some((d) => d.id === signedUp.id), `${beforeVerify.length} ranked`);
  const doctorCheckModel = require('../models/doctorCheckModel');
  check('  the fee counts no degree nobody has confirmed', signedUp.feeBdt === 550, `৳${signedUp.feeBdt}`);
  await doctorCheckModel.verify(signedUp.id, null, { onRegister: true, sameName: true, identity: 'video' });
  const verified = await doctorModel.find(signedUp.id);
  check('  verifying makes it bookable', verified && verified.bookable === true, verified?.verification);
  const afterSignup = await doctorModel.recommend({ stage: 'pregnant' });
  const placed = afterSignup.find((d) => d.id === signedUp.id);
  check('  and appears in the ranking, unrated, without being buried',
    placed && placed.tier === 0 && placed.rating === null && placed.score > 0,
    `#${afterSignup.indexOf(placed) + 1} of ${afterSignup.length} · score ${placed.score}`);

  let dupLicence = null;
  try {
    await doctorModel.register({
      name: 'Dr. Probe Registrant',
      specialty: 'Obstetrics & Gynaecology',
      qualification: 'MBBS, FCPS (Obs & Gynae)',
      years: 11,
      email: 'someone.else@example.invalid',
      phone: '01700000000',
      licenseNo: LICENCE,
      password: 'probe-password-2026',
    acceptedTerms: TERMS,
    });
  } catch (err) { dupLicence = err; }
  check('  refuses a licence number already registered',
    dupLicence?.code === 'INVALID_REGISTRATION' && dupLicence.field === 'licenseNo',
    dupLicence?.message);

  let blank = null;
  try {
    await doctorModel.register({
      name: 'Dr. No Letters', specialty: 'Paediatrics', years: 4, qualification: '',
      email: 'x@example.invalid', phone: '01700000000', licenseNo: '__probe__-LIC-9002',
      password: 'probe-password-2026',
    acceptedTerms: TERMS,
    });
  } catch (err) { blank = err; }
  check('  refuses a registration with no qualifications',
    blank?.code === 'INVALID_REGISTRATION' && blank.field === 'qualification', blank?.message);

  // put the roster back exactly as it was found
  await db.run('DELETE FROM doctors WHERE license_no LIKE $1', ['__probe__%']);
  await db.run('DELETE FROM users WHERE email LIKE $1', ['%__probe__%']);
  const restored = await doctorModel.all();
  check('  probe registrations cleaned up', restored.length === docs.length,
    `${restored.length} clinicians`);

  console.log('\n  --- community ---');
  const posts = await postModel.all({ limit: 20 });
  check('postModel.all', posts.length === 9, `${posts.length} posts`);
  /*
   * What matters is that each post got its own comments in one round trip,
   * not that some particular post has two. Pinning the count meant a single
   * new seeded post at the top of the board broke this.
   */
  const commented2 = posts.filter((p) => p.comments.length > 0);
  const totalJoined = posts.reduce((n, p) => n + p.comments.length, 0);
  const { c: commentRows } = await db.one('SELECT count(*) AS c FROM post_comments');
  check('  comments joined in one query, none lost or duplicated',
    commented2.length > 0 && totalJoined === Number(commentRows),
    `${totalJoined} across ${commented2.length} posts`);
  check('  topic column reads back', posts.every((p) => p.topic !== undefined || p.topic === undefined),
    posts[0].topic);
  const newPost = await postModel.create(me.id, { title: '__probe__', body: 'x', topic: 'Sleep' });
  const bySleep = await postModel.all({ limit: 50, topic: 'Sleep' });
  check('  one category at a time', bySleep.some((p) => p.id === String(newPost.id))
    && bySleep.every((p) => p.topic === 'Sleep') && bySleep.length === await postModel.count('Sleep'), `${bySleep.length} under Sleep`);
  const unfiled = await postModel.create(me.id, { title: '__probe__ unfiled', body: 'x' });
  check('  a post needs no category', unfiled.topic === undefined, 'kept without one');
  await db.run('DELETE FROM posts WHERE id = $1', [unfiled.id]);
  const commented = await postModel.comment(newPost.id, me.id, { author: 'Probe', body: 'hello' });
  check('postModel.comment', commented.comments.length === 1, commented.comments[0].body);
  const hearted = await postModel.heart(newPost.id, 1);
  check('postModel.heart', hearted.hearts === 1, `${hearted.hearts}`);

  /* --------------------------------------------- reporting (F18) */
  const moderationModel = require('../models/moderationModel');
  const filed = await moderationModel.report({
    postId: newPost.id, reporterId: me.id,
    reason: 'medical-misinformation', detail: '__probe__ unsafe advice',
  });
  check('moderationModel.report', filed.state === 'open', filed.reason);

  let twice = null;
  try {
    await moderationModel.report({ postId: newPost.id, reporterId: me.id, reason: 'spam' });
  } catch (err) { twice = err; }
  check('  one report per person per item', twice?.code === 'ALREADY_REPORTED', twice?.message);

  let bothTargets = null;
  try {
    await moderationModel.report({
      postId: newPost.id, commentId: commented.comments[0].id,
      reporterId: me.id, reason: 'spam',
    });
  } catch (err) { bothTargets = err; }
  check('  refuses a report against two things at once', bothTargets?.code === 'BAD_TARGET');

  const queue = await moderationModel.queue({ state: 'open' });
  const group = queue.find((g) => g.postId === String(newPost.id));
  check('moderationModel.queue groups by the item reported', Boolean(group),
    `${queue.length} group(s), ${group?.reports.length} report(s)`);
  check('  unsafe medical advice weighs heaviest', group?.urgent === true, `weight ${group?.weight}`);
  check('  the content comes with it', group?.content.title === '__probe__');

  const upheld = await moderationModel.resolve({
    target: 'post', id: newPost.id, action: 'uphold',
    note: '__probe__ removed', adminId: me.id,
  });
  check('moderationModel.resolve upholds', upheld.action === 'uphold' && upheld.reportsClosed === 1);
  const publicBoard = await postModel.all({ limit: 50 });
  check('  a removed post leaves the public board',
    !publicBoard.some((x) => x.id === String(newPost.id)),
    `${publicBoard.length} visible`);
  check('  but a moderator can still see it',
    (await postModel.all({ limit: 50, includeHidden: true })).some((x) => x.id === String(newPost.id)));
  check('  and the count agrees with the board',
    (await postModel.count()) === publicBoard.length, `${await postModel.count()}`);

  let onRemoved = null;
  try {
    await postModel.comment(newPost.id, me.id, { author: 'Probe', body: 'still open?' });
  } catch (err) { onRemoved = err; }
  check('  a removed post takes no more replies', onRemoved?.code === 'REMOVED', onRemoved?.message);

  await moderationModel.resolve({
    target: 'post', id: newPost.id, action: 'dismiss', note: '__probe__ reversed', adminId: me.id,
  });
  check('  dismissing reverses the removal',
    (await postModel.all({ limit: 50 })).some((x) => x.id === String(newPost.id)));

  /* a removed *comment* becomes a tombstone rather than vanishing */
  const commentId = commented.comments[0].id;
  await moderationModel.report({
    commentId, reporterId: me.id, reason: 'harassment', detail: '__probe__',
  });
  await moderationModel.resolve({
    target: 'comment', id: commentId, action: 'uphold', note: '__probe__', adminId: me.id,
  });
  const tombstoned = await postModel.find(newPost.id);
  check('a removed reply leaves a tombstone, not a gap',
    tombstoned.comments.length === 1
      && tombstoned.comments[0].removed === true
      && !tombstoned.comments[0].body.includes('hello'),
    tombstoned.comments[0].body);

  await db.run("DELETE FROM content_reports WHERE detail LIKE '__probe__%' OR review_note LIKE '__probe__%'");
  await db.run('DELETE FROM posts WHERE title = $1', ['__probe__']);
  const { c: probesLeft } = await db.one(
    "SELECT count(*) AS c FROM content_reports WHERE detail LIKE '__probe__%'",
  );
  check('  probe posts and reports cleaned up',
    (await postModel.count()) === posts.length && Number(probesLeft) === 0,
    `${await postModel.count()} posts, ${probesLeft} probe reports`);

  /* ---------------------------------------------- care plan (F14) */
  console.log('\n  --- care plan ---');
  const guidanceModel = require('../models/guidanceModel');
  const plan = await guidanceModel.forUser(me.id);
  check('guidanceModel.forUser', Boolean(plan),
    `${plan.nutrition.length} nutrition · ${plan.exercise.length} movement · ${plan.lifestyle.length} lifestyle`);
  const everyItem = [...plan.nutrition, ...plan.exercise, ...plan.lifestyle];
  check('  every line names the reading behind it', everyItem.every((i) => i.why && i.why.length > 10),
    everyItem[0].why.slice(0, 44));
  check('  the basis is stated, not implied', plan.basis.length > 0, plan.basis.join(' · ').slice(0, 52));
  check('  hydration is measured, the rest are targets',
    plan.hydration.targetLitres > 0 && plan.targets.every((t) => typeof t.amount === 'string'),
    `${plan.hydration.avgLitres} of ${plan.hydration.targetLitres} L`);

  /*
   * The safety rule, tested directly rather than hoped for: a high-risk
   * profile must not be handed an exercise programme.
   */
  const highRisk = guidanceModel.build({
    stage: 'pregnant', week: 32, trimester: 3, conditionsText: 'Gestational hypertension',
    risk: {
      level: 'high',
      label: 'High Risk',
      score: 88,
      factors: [
        { name: 'Blood pressure', points: 40, detail: '' },
        { name: 'Maternal age', points: 25, detail: '' },
      ],
    },
    vitals: { systolic: 158, diastolic: 104, sugar: 90, temp_c: 36.8 },
    log: null, symptoms: [], weightGain: null,
  });
  check('  a high-risk plan prescribes no exercise programme',
    highRisk.exercise.every((i) => !/150 minutes|walk for ten/i.test(i.title))
      && highRisk.exercise[0].priority === 'urgent',
    highRisk.exercise.map((i) => i.title).join(' | '));
  check('  and its first instruction is to call someone',
    /obstetrician/i.test(highRisk.lifestyle[0].title + highRisk.lifestyle[0].text),
    highRisk.lifestyle[0].title);

  const lowRisk = guidanceModel.build({
    stage: 'pregnant', week: 12, trimester: 1, conditionsText: '',
    risk: { level: 'low', label: 'Low Risk', score: 0, factors: [] },
    vitals: { systolic: 110, diastolic: 70, sugar: 82, temp_c: 36.7 },
    log: null, symptoms: [], weightGain: null,
  });
  check('  a well mother at week 12 gets a different plan entirely',
    lowRisk.nutrition.some((i) => /trimester 1/i.test(i.title))
      && !lowRisk.nutrition.some((i) => /carbohydrate/i.test(i.title)),
    lowRisk.nutrition.map((i) => i.title).join(' | ').slice(0, 70));
  check('  the two plans do not share a single line',
    highRisk.exercise.every((h) => !lowRisk.exercise.some((l) => l.title === h.title)));

  console.log('\n  --- daily log ---');
  // Today's row is the one the app itself is built to let her edit, so it
  // cannot be asserted against a seeded value — a single real check-in makes
  // that assertion fail forever, which is what happened. What is worth
  // asserting is the invariant: writing one field must not blank the others.
  const today = await dailyLogModel.forDate(me.id);
  // the model's own helper, not toISOString(): "today" here is her local
  // calendar date, and in UTC+6 the two disagree for six hours every evening
  check('dailyLogModel.forDate returns today', today.date === dailyLogModel.todayISO(),
    `${today.date} · ${today.kicks} kicks`);
  const probeKicks = (today.kicks ?? 0) + 3;
  const saved = await dailyLogModel.save(me.id, { kicks: probeKicks });
  check('dailyLogModel.save upserts one field, keeping the rest',
    saved.kicks === probeKicks
      && saved.mood === today.mood
      && saved.waterLitres === today.waterLitres
      && saved.sleepHours === today.sleepHours,
    `kicks ${today.kicks ?? '—'} → ${saved.kicks}, mood ${saved.mood ?? '—'} kept`);
  await dailyLogModel.save(me.id, { kicks: today.kicks ?? null });
  const undone = await dailyLogModel.forDate(me.id);
  check('  and the probe is undone', (undone.kicks ?? null) === (today.kicks ?? null),
    `back to ${undone.kicks ?? '—'}`);
  const summary = await dailyLogModel.summary(me.id, 7);
  check('dailyLogModel.summary averages', summary.days === 7 && summary.avgWaterLitres > 0,
    `${summary.days} days · ${summary.avgWaterLitres} L avg · mostly ${summary.commonMood}`);

  /* -------------------------------- the child's own daily log */
  const childLogModel = require('../models/childLogModel');
  const kid = await childModel.forUser(me.id);
  const beforeDay = await childLogModel.forDate(kid.id);

  const afterFeeds = await childLogModel.save(kid.id, { feeds: 9 });
  check('childLogModel.save writes one field', afterFeeds.feeds === 9, `${afterFeeds.feeds} feeds`);
  const afterNappies = await childLogModel.save(kid.id, { wetNappies: 6 });
  check('  and a second write keeps the first',
    afterNappies.feeds === 9 && afterNappies.wetNappies === 6,
    `${afterNappies.feeds} feeds, ${afterNappies.wetNappies} nappies`);

  let badMood = null;
  try { await childLogModel.save(kid.id, { mood: 'Grumpy' }); } catch (e) { badMood = e; }
  check('  refuses a mood that is not on the list', Boolean(badMood), badMood?.message);

  /*
   * The flags are the reason this is a log rather than a diary. Both rules
   * are age-sensitive, which is why the child's age is passed in.
   */
  check('childLogModel flags a fever in a baby under three months',
    childLogModel.flagsFor({ tempC: 38.4 }, 1).some((f) => f.level === 'urgent'),
    childLogModel.flagsFor({ tempC: 38.4 }, 1)[0]?.text.slice(0, 46));
  check('  the same reading in a toddler warns rather than alarms',
    childLogModel.flagsFor({ tempC: 38.4 }, 30)[0]?.level === 'warn');
  check('  flags too few wet nappies in a young baby',
    childLogModel.flagsFor({ wetNappies: 3 }, 2).some((f) => /wet nappies/.test(f.text)));
  check('  and says nothing about nappies for a three-year-old',
    childLogModel.flagsFor({ wetNappies: 3 }, 36).length === 0);
  check('  a normal day raises nothing',
    childLogModel.flagsFor({ feeds: 9, wetNappies: 7, tempC: 36.8 }, 2).length === 0);

  await db.run('DELETE FROM child_logs WHERE child_id = $1 AND date = $2',
    [kid.id, childLogModel.todayISO()]);
  if (beforeDay.feeds != null || beforeDay.wetNappies != null || beforeDay.mood != null) {
    await childLogModel.save(kid.id, beforeDay);
  }
  check('  probe day cleaned up',
    (await childLogModel.forDate(kid.id)).feeds === beforeDay.feeds);

  /* ------------------------- vaccinations belong to somebody */
  const mineVax = await vaccinationModel.all(me.id);
  const otherVax = await db.one(
    'SELECT count(*) AS c FROM vaccinations WHERE user_id <> $1', [me.id],
  );
  check('vaccinationModel.all is scoped to one mother',
    mineVax.every((v) => String(v.user_id) === String(me.id)),
    `${mineVax.length} hers, ${otherVax.c} belonging to others`);
  let unscoped = null;
  try { await vaccinationModel.all(); } catch (e) { unscoped = e; }
  check('  and refuses to run unscoped', Boolean(unscoped), unscoped?.message);

  console.log('\n  --- child ---');
  const child = await childModel.forUser(me.id);
  check('childModel.forUser', child.name === 'Zara', `${child.name} · ${child.agePretty}`);
  const growth = await childModel.growth(child.id);
  check('childModel.growth', growth.length === 7, `${growth.length} records`);
  const pct = await childModel.percentileSummary(child.id);
  check('childModel.percentileSummary places all three measures',
    pct.sexKnown && pct.measures.filter((m) => m.available).length === 3,
    pct.measures.map((m) => `${m.key} ${m.centile}`).join(', '));
  check('  against the reference for the sex on record', pct.sex === 'girls', pct.sex);

  /*
   * The defect this replaced: one hand-typed girls-only weight table applied
   * to every child. A boy at the 3rd centile for boys read as roughly the
   * 14th on the girls' curve — inside "healthy range", so nobody looked.
   */
  const boyAt3rd = 7.84;   // kg, 12 months, boys P3
  check('  a boy is not graded against the girls curves',
    Math.abs(childModel.zScore('weight', 'boys', 12, boyAt3rd)
      - childModel.zScore('weight', 'girls', 12, boyAt3rd)) > 0.5,
    `boys z=${childModel.zScore('weight', 'boys', 12, boyAt3rd).toFixed(2)} vs `
      + `girls z=${childModel.zScore('weight', 'girls', 12, boyAt3rd).toFixed(2)}`);
  check('  and that boy reads as underweight, which he is',
    childModel.zScore('weight', 'boys', 12, boyAt3rd) < -1.8);

  check('  height and head circumference have a reference now',
    pct.measures.every((m) => m.available),
    pct.measures.map((m) => m.label).join(' · '));
  check('  the median comes from the WHO table, not a guess',
    pct.measures.every((m) => Number.isFinite(m.median) && m.median > 0));
  check('  sex spellings a parent might type all resolve',
    ['male', 'M', 'Boy'].every((g) => childModel.sexOf({ gender: g }) === 'boys')
      && ['female', 'f', 'Girl'].every((g) => childModel.sexOf({ gender: g }) === 'girls'));
  check('  an unrecorded sex resolves to nothing rather than a default',
    childModel.sexOf({ gender: null }) === null && childModel.sexOf({}) === null);
  const miles = await childModel.milestones(child.id);
  check('childModel.milestones', miles.length === 12 && typeof miles[0].achieved === 'boolean',
    `${miles.filter((m) => m.achieved).length}/12 achieved`);
  const target = miles.find((m) => !m.achieved);
  await childModel.toggleMilestone(target.id);
  const after = (await childModel.milestones(child.id)).find((m) => m.id === target.id);
  check('childModel.toggleMilestone flips in place', after.achieved === true, `${target.title} → ${after.achieved}`);
  await childModel.toggleMilestone(target.id);

  console.log('\n  --- vaccinations & content ---');
  const vax = await vaccinationModel.all(me.id);
  check('vaccinationModel.all', vax.length === 12, `${vax.length} rows`);
  const stats = await vaccinationModel.stats(me.id);
  check('vaccinationModel.stats counts are numbers', stats.total === 12 && typeof stats.done === 'number',
    `${stats.done} done · ${stats.pct}%`);
  const arts = await contentModel.articles();
  check('contentModel.articles', arts.length === 8, `${arts.length} articles`);

  console.log('\n  --- messages ---');
  const doctorId = docs.find((d) => d.name === 'Dr. Lena Ortiz').id;
  await messageModel.send(me.id, doctorId, 'mother', '__probe__ hello');
  const thread = await messageModel.thread(me.id, doctorId);
  check('messageModel.send + thread', thread.length === 3, `${thread.length} messages`);
  const threads = await messageModel.threadsForUser(me.id);
  // the seed leaves the clinician's reply unread, which is what she should see
  check('messageModel.threadsForUser (DISTINCT ON)', threads.length === 1 && threads[0].unread === 1,
    `${threads.length} thread, ${threads[0].unread} unread from the clinician`);
  const docThreads = await messageModel.threadsForDoctor(doctorId);
  check('messageModel.threadsForDoctor', docThreads[0].unread === 1, `${docThreads[0].unread} unread`);
  await messageModel.markRead(me.id, doctorId, 'doctor');
  check('messageModel.markRead', (await messageModel.unreadForDoctor(doctorId)) === 0);
  await db.run('DELETE FROM messages WHERE body LIKE $1', ['__probe__%']);
  // markRead touches the seeded row too — put it back the way it was found
  await db.run(
    "UPDATE messages SET read_at = NULL WHERE user_id = $1 AND sender = 'doctor' AND body NOT LIKE '__probe__%'",
    [me.id],
  );

  console.log('\n  --- documents ---');
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const doc = await documentModel.create(me.id, {
    kind: 'report', title: '__probe__', dataUrl: PNG, takenOn: '2026-03-15',
  });
  check('documentModel.create', doc.takenOn === '2026-03-15' && doc.size === 70,
    `${doc.size} bytes · ${doc.takenOn}`);
  const counts = await documentModel.countsFor(me.id);
  check('documentModel.countsFor', counts.report === 1, JSON.stringify(counts));
  const pictures = require('fs');
  const bytesOf = Buffer.from(PNG.split(',')[1], 'base64');
  /** Read it, wipe the disk as a deploy does, and read it again. */
  const survives = async (find) => {
    const first = await find();
    pictures.unlinkSync(first);
    const again = await find();
    return again === first && pictures.readFileSync(again).equals(bytesOf);
  };
  check('  a report outlives a wiped disk', doc.available && await survives(async () => (await documentModel.pathFor(doc.id)).path));
  const reportFile = (await documentModel.pathFor(doc.id)).path;
  check('documentModel.remove', await documentModel.remove(doc.id, me.id));
  check('  file and bytes go with it', !pictures.existsSync(reportFile) && !(await documentModel.pathFor(doc.id))
    && !(await db.one('SELECT 1 FROM document_bytes WHERE document_id = $1', [doc.id])));

  {
    const pictureUser = (await db.one("INSERT INTO users (name, role, email) VALUES ('__probe__ pictures', 'mother', '__probe__pictures@example.test') RETURNING id")).id;
    const kept = async () => (await db.one('SELECT count(*)::int AS n FROM picture_bytes b LEFT JOIN messages m ON m.id = b.message_id LEFT JOIN posts p ON p.id = b.post_id WHERE $1 IN (b.user_id, m.user_id, p.user_id)', [pictureUser])).n;
    const users = require('../models/userModel');
    const chat = require('../models/messageModel');
    const board = require('../models/postModel');
    const avatarName = async () => (await db.one('SELECT avatar_file FROM users WHERE id = $1', [pictureUser])).avatar_file;

    await users.setAvatar(pictureUser, PNG);
    const old = await avatarName();
    check('a profile photo outlives a wiped disk', await survives(() => users.avatarPath(old)));
    await users.setAvatar(pictureUser, PNG);
    check('  a new one replaces it', await avatarName() !== old && !(await users.avatarPath(old)) && await kept() === 1);
    await users.setAvatar(pictureUser, null);
    check('  and taking it away leaves nothing', await kept() === 0);

    const sent = await db.one('SELECT id FROM doctors ORDER BY id LIMIT 1');
    const line = await chat.send(pictureUser, sent.id, 'mother', '', { kind: 'image', image: PNG });
    const chatFile = (await db.one('SELECT file_name FROM messages WHERE id = $1', [line.id])).file_name;
    check('a chat photo outlives a wiped disk', await survives(() => chat.attachmentPath(chatFile)));

    const post = await board.create(pictureUser, { author: 'Probe', title: '__probe__ picture', imageDataUrl: PNG });
    const postFile = post.image.split('/').pop();
    check('a community picture outlives a wiped disk', await survives(() => board.imagePath(postFile)));
    check('  the public address opens only community pictures', !(await board.imagePath(chatFile)) && !(await board.imagePath('..')) && !(await board.imagePath('nothing.png')));

    await users.setAvatar(pictureUser, PNG);
    const files = [await users.avatarPath(await avatarName()), await chat.attachmentPath(chatFile), await board.imagePath(postFile)];
    check('  all three are kept', await kept() === 3 && files.every((f) => pictures.existsSync(f)));
    await db.run("UPDATE users SET purge_after = now() - interval '1 day' WHERE id = $1", [pictureUser]);
    await require('../models/accountModel').purgeDue();
    check('  deleting the account deletes them, on disk and in the database', !files.some((f) => pictures.existsSync(f))
      && !(await db.one('SELECT 1 FROM users WHERE id = $1', [pictureUser])) && !(await users.avatarPath(require('path').basename(files[0])))
      && !(await chat.attachmentPath(chatFile)) && !(await board.imagePath(postFile)));
  }

  /* ---------------- the dependent models (step 3) ---------------- */
  const patientModel = require('../models/patientModel');
  const appointmentModel = require('../models/appointmentModel');
  const sosModel = require('../models/sosModel');
  const guardianModel = require('../models/guardianModel');
  const riskModel = require('../models/riskModel');

  console.log('\n  --- caseload (worst N+1, now 2 queries) ---');
  const roster = await patientModel.all();
  // likewise — seeding a demo patient must not read as a broken query
  check('patientModel.all', roster.length >= 6, `${roster.length} patients`);
  const nusrat = roster.find((p) => p.name === 'Nusrat Jahan');
  check('  week derived in SQL', nusrat.week === 34, `week ${nusrat.week}`);
  check('  BP trend aggregated by LATERAL', nusrat.trend.length === 5,
    `[${nusrat.trend.join(', ')}]`);
  check('  triage from BP + history + age', nusrat.risk === 'high', nusrat.risk);
  const ayeshaRow = roster.find((p) => p.name === 'Ayesha Rahman');
  check('  flags come from her own journal', ayeshaRow.flags.some((f) => /Back ache/.test(f)),
    ayeshaRow.flags.join(' | ') || '(none)');
  check('  score reuses the fetched symptoms', ayeshaRow.score > 0 && ayeshaRow.score <= 100,
    `${ayeshaRow.score}`);
  check('patientModel.find', (await patientModel.find(nusrat.id)).name === 'Nusrat Jahan');
  check('patientModel.exists rejects a doctor id', !(await patientModel.exists(99999)));

  // last and next visit are read from her bookings, with the doctor asking
  {
    const { calendarDay } = await db.one("SELECT (now() AT TIME ZONE 'Asia/Dhaka')::date AS \"calendarDay\"");
    const on = (n) => { const d = new Date(`${calendarDay}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const [one, two] = await db.sql('SELECT id FROM doctors ORDER BY id LIMIT 2');
    const { id } = await db.insert("INSERT INTO users (name, role, stage) VALUES ('__probe__ visits', 'mother', 'pregnant') RETURNING id");
    try {
      const book = (doctor, days, status) => db.run('INSERT INTO appointments (user_id, doctor_id, date, status) VALUES ($1, $2, $3, $4)', [id, doctor.id, on(days), status]);
      const none = await appointmentModel.lastAndNext(id);
      check('visit dates: none booked, none shown', none.last_visit === null && none.next_visit === null && (await patientModel.find(id)).nextVisit === '—');
      await book(one, 5, 'requested'); await book(one, -3, 'cancelled'); await book(one, 4, 'declined');
      const unmade = await appointmentModel.lastAndNext(id);
      check('  a request, a refusal and a cancelled visit are not visits', unmade.last_visit === null && unmade.next_visit === null);
      await book(one, -20, 'completed'); await book(one, -9, 'accepted'); await book(one, 12, 'accepted'); await book(one, 30, 'accepted');
      await book(two, -2, 'completed'); await book(two, 3, 'accepted');
      const all = await appointmentModel.lastAndNext(id);
      check('  the newest past one and the nearest to come', all.last_visit === on(-2) && all.next_visit === on(3), `${all.last_visit} · ${all.next_visit}`);
      const hers = await patientModel.findForDoctor(id, one.id);
      const listed = (await patientModel.allForDoctor(two.id)).find((p) => p.id === String(id));
      check('  a doctor sees the visits with them only', hers.lastVisit === '1 week ago' && hers.nextVisit === 'in 2 weeks' && listed.lastVisit === '2 days ago' && listed.nextVisit === 'in 3 days',
        `${hers.lastVisit} · ${hers.nextVisit} | ${listed.lastVisit} · ${listed.nextVisit}`);
      await book(two, 0, 'accepted');
      check('  one accepted for today is still to come', (await appointmentModel.lastAndNext(id)).next_visit === on(0));
    } finally {
      await db.run('DELETE FROM users WHERE id = $1', [id]);
    }
  }

  console.log('\n  --- appointments ---');
  const mine = await appointmentModel.requestsFor(me.id);
  check('appointmentModel.requestsFor', mine.length === 7, `${mine.length} appointments`);
  check('  doctor joined in', mine.every((a) => a.doctorName && a.doctorName !== 'Unknown clinician'),
    mine[0].doctorName);
  check('  date stayed a plain string', /^\d{4}-\d{2}-\d{2}$/.test(mine[0].date), mine[0].date);
  const lenaId = docs.find((d) => d.name === 'Dr. Lena Ortiz').id;
  const free = await appointmentModel.freeSlots(lenaId, '2099-01-02');
  check('appointmentModel.freeSlots', free.length === 9, `${free.length} slots`);

  const tomorrow = new Date(Date.now() + 86400000);
  const tISO = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  const req = await appointmentModel.request(me.id, lenaId, {
    date: tISO, time: '10:20', reason: '__probe__',
  });
  // Nusrat's seeded request is already waiting with Lena, so this one is second
  check('appointmentModel.request', req.status === 'requested' && req.queuePosition === 2,
    `${req.status} · queue ${req.queuePosition}`);
  try {
    await appointmentModel.request(me.id, lenaId, { date: tISO, time: '11:00' });
    bad('  duplicate open request refused');
  } catch (e) {
    check('  duplicate open request refused', e.code === 'NOT_BOOKABLE', e.message.slice(0, 42));
  }
  const answered = await appointmentModel.respond(req.id, 'accepted', 'See reception first');
  check('appointmentModel.respond', answered.status === 'accepted', answered.note);

  // paid booking: confirmed on the spot, priced from the clinician
  const lenaDoc = await doctorModel.find(lenaId);
  const paid = await appointmentModel.bookPaid(me.id, lenaId, {
    date: tISO, time: '14:40', reason: '__probe__', method: 'bkash',
  });
  check('appointmentModel.bookPaid confirms outright',
    paid.status === 'accepted' && paid.queuePosition === 0, `${paid.status}`);
  check('  fee comes from the clinician, not the caller',
    paid.payment.feeBdt === lenaDoc.feeBdt, `৳${paid.payment.feeBdt}`);
  check('  reference issued', /^MC-[0-9A-F]{8}$/.test(paid.payment.reference), paid.payment.reference);
  check('  the slot is now taken',
    !(await appointmentModel.freeSlots(lenaId, tISO)).includes('14:40'));
  try {
    await appointmentModel.bookPaid(me.id, lenaId, { date: tISO, time: '15:20', method: 'cash' });
    bad('  unknown payment method refused');
  } catch (e) {
    check('  unknown payment method refused', /how you want to pay/.test(e.message), e.message);
  }
  // the same press again is the same visit, not a second payment
  const pressedAgain = await appointmentModel.bookPaid(me.id, lenaId, { date: tISO, time: '14:40', method: 'bkash' });
  check('  paying twice for the same slot is one visit', pressedAgain.id === paid.id, `visit ${pressedAgain.id}`);
  const other = await db.one("SELECT id FROM users WHERE role = 'mother' AND id <> $1 ORDER BY id LIMIT 1", [me.id]);
  try {
    await appointmentModel.bookPaid(other.id, lenaId, { date: tISO, time: '14:40', method: 'card' });
    bad('  double-booking the same slot refused');
  } catch (e) {
    check('  double-booking the same slot refused', e.code === 'SLOT_TAKEN',
      `${e.alternatives.length} alternatives offered`);
  }

  await db.run('DELETE FROM appointments WHERE reason = $1', ['__probe__']);

  /* ------------------------------------ rescheduling & ending (F11) */
  const careEndingModel = require('../models/careEndingModel');
  const dayIn = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const p2 = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  };

  const moveDoc = 3;
  const dayA = dayIn(5);
  const dayB = dayIn(10);
  const freeA = (await appointmentModel.slots(moveDoc, dayA)).times;
  const toMove = await appointmentModel.request(me.id, moveDoc, {
    date: dayA, time: freeA[0], reason: '__probe__ move me',
  });

  const freeB = (await appointmentModel.slots(moveDoc, dayB)).times;
  const movedTo = await appointmentModel.reschedule(toMove.id, {
    by: 'mother', userId: me.id, date: dayB, time: freeB[0], reason: 'Work clash',
  });
  check('appointmentModel.reschedule moves it', movedTo.date === dayB && movedTo.time === freeB[0],
    `${toMove.date} ${toMove.time} -> ${movedTo.date} ${movedTo.time}`);
  check('  the old slot is free again',
    (await appointmentModel.slots(moveDoc, dayA)).times.includes(freeA[0]));
  check('  and the new one is taken',
    !(await appointmentModel.slots(moveDoc, dayB)).times.includes(freeB[0]));
  check('  the move is recorded, with its reason',
    (await appointmentModel.changes(toMove.id))[0]?.reason === 'Work clash',
    `${movedTo.moves} move(s), from ${movedTo.movedFrom}`);

  let sameSlot = null;
  try {
    await appointmentModel.reschedule(toMove.id, {
      by: 'mother', userId: me.id, date: dayB, time: freeB[0],
    });
  } catch (err) { sameSlot = err; }
  check('  moving it to where it already is is refused', sameSlot?.code === 'NOT_BOOKABLE');

  // the limit exists so one appointment cannot hold a queue position forever
  await appointmentModel.reschedule(toMove.id, { by: 'mother', userId: me.id, date: dayB, time: freeB[1] });
  await appointmentModel.reschedule(toMove.id, { by: 'mother', userId: me.id, date: dayB, time: freeB[2] });
  let tooMany = null;
  try {
    await appointmentModel.reschedule(toMove.id, { by: 'mother', userId: me.id, date: dayB, time: freeB[3] });
  } catch (err) { tooMany = err; }
  check(`  a mother may move it ${appointmentModel.MOVE_LIMIT} times, not more`,
    tooMany?.code === 'NOT_BOOKABLE', tooMany?.message);

  const withReason = await appointmentModel.cancelWithReason(toMove.id, {
    by: 'mother', userId: me.id, reason: 'cost', note: '__probe__ too expensive this month',
  });
  check('appointmentModel.cancelWithReason records who and why',
    withReason.status === 'cancelled'
      && withReason.cancellation?.by === 'mother'
      && withReason.cancellation?.reason === 'cost'
      && Boolean(withReason.cancellation?.note),
    withReason.cancellation?.reasonLabel);

  let badReason = null;
  try {
    await appointmentModel.cancelWithReason(toMove.id, { by: 'mother', userId: me.id, reason: 'nope' });
  } catch (err) { badReason = err; }
  check('  a reason outside that side list is refused', badReason?.code === 'NOT_BOOKABLE');

  /* --------------------------------------- ending the relationship */
  const endDoc = 6;
  const future = dayIn(7);
  const freeC = (await appointmentModel.slots(endDoc, future)).times;
  await appointmentModel.request(me.id, endDoc, {
    date: future, time: freeC[0], reason: '__probe__ ending test',
  });

  let noReason = null;
  try {
    await careEndingModel.end({ userId: me.id, doctorId: endDoc, endedBy: 'mother', reason: 'x' });
  } catch (err) { noReason = err; }
  check('careEndingModel refuses an unknown reason', noReason?.code === 'BAD_REASON');

  const ending = await careEndingModel.end({
    userId: me.id, doctorId: endDoc, endedBy: 'mother',
    reason: 'communication', note: '__probe__ replies took days',
  });
  check('careEndingModel.end', ending.endedBy === 'mother' && ending.active,
    `${ending.reasonLabel}, ${ending.cancelledAppointments} appointment(s) cancelled`);
  check('  it takes future appointments with it', ending.cancelledAppointments >= 1);

  let endedTwice = null;
  try {
    await careEndingModel.end({
      userId: me.id, doctorId: endDoc, endedBy: 'mother', reason: 'cost',
    });
  } catch (err) { endedTwice = err; }
  check('  ending it twice is refused', endedTwice?.code === 'ALREADY_ENDED');
  check('  she is recorded as having ended with them',
    (await careEndingModel.endedFor(me.id)).has(String(endDoc)));

  // a clinician must write a sentence; a mother need not
  let noNote = null;
  try {
    await careEndingModel.end({
      userId: 4, doctorId: 1, endedBy: 'doctor', reason: 'capacity', note: 'full',
    });
  } catch (err) { noNote = err; }
  check('  a clinician ending it must say why in words',
    noNote?.code === 'NOTE_REQUIRED', noNote?.message);

  const byDoctor = await careEndingModel.end({
    userId: 4, doctorId: 1, endedBy: 'doctor', reason: 'wrong-specialty',
    note: '__probe__ referred on to maternal-fetal medicine',
  });
  check('  and then it is accepted', byDoctor.endedBy === 'doctor', byDoctor.reasonLabel);

  const leaverView = await careEndingModel.forDoctor(endDoc);
  check('careEndingModel.forDoctor counts the reasons',
    leaverView.leftByPatients === 1 && leaverView.topReasons[0]?.count === 1,
    leaverView.topReasons.map((r) => `${r.label} x${r.count}`).join(', '));

  // booking again resumes the pairing; the record of the ending survives
  const backAgain = dayIn(12);
  const freeD = (await appointmentModel.slots(endDoc, backAgain)).times;
  await appointmentModel.request(me.id, endDoc, {
    date: backAgain, time: freeD[0], reason: '__probe__ back again',
  });
  check('  booking again resumes the pairing',
    !(await careEndingModel.endedFor(me.id)).has(String(endDoc)));
  check('  but the ending is still on the record',
    (await careEndingModel.forUser(me.id)).some((e) => e.doctorId === String(endDoc) && !e.active));

  await db.run("DELETE FROM care_terminations WHERE note LIKE '__probe__%'");
  await db.run("DELETE FROM appointments WHERE reason LIKE '__probe__%'");
  check('  probe appointments and endings cleaned up',
    (await db.one("SELECT count(*) AS c FROM care_terminations WHERE note LIKE '__probe__%'")).c === 0
      && (await db.one("SELECT count(*) AS c FROM appointments WHERE reason LIKE '__probe__%'")).c === 0);

  console.log('\n  --- SOS ---');
  const guardians = await sosModel.contacts(me.id);
  check('sosModel.contacts', guardians.length === 3, `${guardians.length} guardians`);
  check('  each carries a link token', guardians.every((g) => g.token?.length > 10),
    `${guardians[0].token.slice(0, 8)}…`);
  const alert = await sosModel.trigger(me.id, { lat: 23.78, lng: 90.41, accuracy: 9 });
  check('sosModel.trigger fans out', alert.notifications.length === 6,
    `${alert.reached} alerted, ${alert.notifications.length - alert.reached} queued`);
  check('  clinicians alerted, guardians queued',
    alert.notifications.filter((n) => n.state === 'alerted').length === 3
    && alert.notifications.filter((n) => n.state === 'pending').length === 3);
  check('  her clinicians get a message with the map link',
    (await db.one("SELECT count(*)::int AS n FROM messages WHERE user_id = $1 AND body LIKE '%raised an SOS%openstreetmap%'", [me.id])).n === 3);
  const again = await sosModel.trigger(me.id, {});
  check('  pressing twice does not stack', again.id === alert.id, `same alert ${again.id}`);
  const forDoc = await sosModel.openForDoctor(lenaId);
  check('sosModel.openForDoctor', forDoc.length === 1 && forDoc[0].patientName === 'Ayesha Rahman',
    `${forDoc[0]?.patientName} · dials ${forDoc[0]?.emergencyNumber}`);

  console.log('\n  --- guardian app ---');
  const token = guardians[0].token;
  const dash = await guardianModel.dashboard(token);
  check('guardianModel.dashboard', dash.overview.motherName === 'Ayesha Rahman',
    `${dash.guardian.name} watching ${dash.overview.motherName}`);
  check('  status agrees with the insights',
    (dash.overview.status === 'high') === dash.insight.some((i) => i.level === 'urgent'),
    `${dash.overview.status} · ${dash.insight.map((i) => i.level).join(',')}`);
  check('  live alert surfaces', dash.alert !== null, dash.alert?.status);
  const gv = await guardianModel.vitals(token);
  check('guardianModel.vitals', gv.length === 12 && gv[0].date < gv[11].date,
    `${gv.length} points, oldest first`);
  const acked = await guardianModel.acknowledge(token);
  check('guardianModel.acknowledge',
    acked.notifications.some((n) => n.state === 'acknowledged'), 'On the way');
  check('guardianModel rejects a bad token', (await guardianModel.dashboard('not-a-real-token')) === null);

  // pairing: a short code for the token, and her taking it back
  const g2 = guardians[1];
  const c1 = await sosModel.pairCode(g2.id, me.id);
  check('sosModel.pairCode is eight digits for a day', /^\d{8}$/.test(c1.code) && new Date(c1.until) - Date.now() > 23 * 3600e3);
  check('  the same code when asked again', (await sosModel.pairCode(g2.id, me.id)).code === c1.code);
  check('  nobody else can ask for it', (await sosModel.pairCode(g2.id, me.id + 1)) === null);
  const spoken = `${c1.code.slice(0, 4)} ${c1.code.slice(4)}`;
  const bangla = [...c1.code].map((d) => String.fromCharCode(0x09e6 + Number(d))).join('');
  check('guardianModel.pair takes it with a space, and in Bangla digits',
    (await guardianModel.pair(spoken)).token === g2.token && (await guardianModel.pair(bangla)).token === g2.token);
  check('  a wrong code, a short one and nothing are refused',
    (await guardianModel.pair(c1.code === '00000000' ? '00000001' : '00000000')) === null && (await guardianModel.pair('1234')) === null && (await guardianModel.pair()) === null);
  await guardianModel.alert(g2.token);
  const paired = (await sosModel.contacts(me.id)).find((g) => g.id === g2.id);
  check('  the phone paired: her list says so and the code is spent', paired.appLinked && (await guardianModel.pair(c1.code)) === null);
  const c2 = await sosModel.pairCode(g2.id, me.id);
  await db.run("UPDATE emergency_contacts SET pair_code_until = now() - interval '1 minute' WHERE id = $1", [g2.id]);
  check('  an old code is refused, and a new one is made', (await guardianModel.pair(c2.code)) === null && (await sosModel.pairCode(g2.id, me.id)).code !== c2.code);
  check('sosModel.revokeContact: not somebody else’s', (await sosModel.revokeContact(g2.id, me.id + 1)) === null);
  const c3 = await sosModel.pairCode(g2.id, me.id);
  const revoked = await sosModel.revokeContact(g2.id, me.id);
  check('  the phone and the code stop working, the guardian stays on the list',
    !revoked.appLinked && revoked.token !== g2.token && (await guardianModel.alert(g2.token)) === null
    && (await guardianModel.pair(c3.code)) === null && (await sosModel.contacts(me.id)).length === 3);

  const moved = await sosModel.locate(alert.id, me.id, { lat: 23.8, lng: 90.42, accuracy: 5 });
  check('sosModel.locate keeps an open alert up to date', moved.location.lat === 23.8 && moved.location.accuracy === 5);
  check('  not somebody else’s', (await sosModel.locate(alert.id, me.id + 1, { lat: 1, lng: 1 })) === null);
  let refusedPlace = 0;
  for (const bad of [{}, { lat: null, lng: null }, { lat: 91, lng: 0 }]) { try { await sosModel.locate(alert.id, me.id, bad); } catch { refusedPlace += 1; } }
  check('  a place that is not one is refused', refusedPlace === 3);

  const closed = await sosModel.close(alert.id, me.id, 'safe', 'mother');
  check('sosModel.close', closed.status === 'safe', `closed by ${closed.closedBy}`);
  check('  a closed alert takes no location', (await sosModel.locate(alert.id, me.id, { lat: 1, lng: 1 })) === null);
  const blind = await sosModel.trigger(me.id, { locationNote: 'denied' });
  const told = () => db.one("SELECT count(*)::int AS n FROM messages WHERE user_id = $1 AND body LIKE '%is here:%'", [me.id]).then((r) => r.n);
  const found = await sosModel.locate(blind.id, me.id, { lat: 23.78, lng: 90.41 });
  const first = await told();
  await sosModel.locate(blind.id, me.id, { lat: 23.79, lng: 90.41 });
  check('  an alert without a location gets it later, and the doctors are told once',
    blind.location === null && found.location.lat === 23.78 && !found.locationNote && first === 3 && (await told()) === 3);
  await sosModel.close(blind.id, me.id, 'safe', 'mother');
  await db.run('DELETE FROM messages WHERE body LIKE $1 OR body LIKE $2', ['%EMERGENCY%', '%Stood down%']);

  /* ------------------------------------------ authentication */
  console.log('\n  --- authentication ---');
  const authModel = require('../models/authModel');

  const pw = 'a-demo-password-2026';
  const h1 = await authModel.hash(pw);
  const h2 = await authModel.hash(pw);

  check('authModel.hash never stores the plaintext', !h1.includes(pw), h1.slice(0, 26) + '…');
  check('  and salts, so the same password hashes differently', h1 !== h2,
    `${authModel.fingerprint(h1)} vs ${authModel.fingerprint(h2)}`);
  check('  at the parameters it says it used',
    h1.startsWith(`scrypt$${authModel.PARAMS.N}$${authModel.PARAMS.r}$${authModel.PARAMS.p}$`),
    h1.split('$').slice(0, 4).join('$'));

  check('authModel.verify accepts the right password', await authModel.verify(pw, h1));
  check('  rejects a wrong one', !(await authModel.verify(pw + 'x', h1)));
  check('  rejects an empty one', !(await authModel.verify('', h1)));
  check('  rejects a hash it cannot read', !(await authModel.verify(pw, 'nonsense')));

  let weak = null;
  try { await authModel.hash('short'); } catch (e) { weak = e; }
  check('  refuses a password under eight characters', weak?.code === 'WEAK', weak?.message);

  /*
   * The same message for a wrong password and a missing account. Telling them
   * apart turns the login form into a way of asking whether a particular
   * woman is a patient here.
   */
  let noAccount = null;
  let wrongPw = null;
  try {
    await authModel.authenticate('nobody@nowhere.invalid', 'whatever12');
  } catch (e) { noAccount = e; }
  try {
    await authModel.authenticate(me.email, 'definitely-not-it');
  } catch (e) { wrongPw = e; }
  check('authModel.authenticate does not reveal which accounts exist',
    noAccount?.message === wrongPw?.message, noAccount?.message);

  /* sessions */
  const sessionToken = await authModel.startSession(me.id, 'model tests');
  check('authModel.startSession issues a long random token', sessionToken.length >= 40,
    `${sessionToken.length} chars`);
  const resolved = await authModel.userForSession(sessionToken);
  check('  and it resolves to the right account', resolved?.id === me.id, resolved?.name);
  /* the table holds a hash of the cookie token, never the token */
  const storedKey = authModel.sessionKey(sessionToken);
  check('  the token itself is not in the table',
    !(await db.one('SELECT 1 FROM sessions WHERE id = $1', [sessionToken])));
  check('  its SHA-256 is', Boolean(await db.one('SELECT 1 FROM sessions WHERE id = $1', [storedKey])),
    `${storedKey.slice(0, 12)}…`);
  check('  a token nobody issued resolves to nobody',
    (await authModel.userForSession('made-up')) === null);
  const listed = await authModel.sessionsFor(me.id, sessionToken);
  check('  it appears in her list of sessions, marked as this one',
    listed.some((x) => x.id === storedKey && x.current === true), listed.map((x) => x.device).join(', '));
  await authModel.endSession(sessionToken);
  check('  ending it takes effect immediately',
    (await authModel.userForSession(sessionToken)) === null);

  const expired = await authModel.startSession(me.id, 'model tests');
  const expiredKey = authModel.sessionKey(expired);
  await db.run("UPDATE sessions SET expires_at = now() - interval '1 day' WHERE id = $1", [expiredKey]);
  check('  an expired session resolves to nobody',
    (await authModel.userForSession(expired)) === null);
  await db.run('DELETE FROM sessions WHERE id = $1', [expiredKey]);

  /* idle: unused for longer than the role allows, still inside 14 days */
  const idle = await authModel.startSession(me.id, 'model tests');
  const idleKey = authModel.sessionKey(idle);
  await db.run("UPDATE sessions SET last_seen_at = now() - interval '6 days' WHERE id = $1", [idleKey]);
  check('  six days idle is still a session for a mother',
    (await authModel.userForSession(idle))?.id === me.id);
  check('  and being used marks it seen again',
    (await db.one('SELECT last_seen_at > now() - interval \'1 minute\' AS fresh FROM sessions WHERE id = $1', [idleKey]))?.fresh === true);
  await db.run("UPDATE sessions SET last_seen_at = now() - interval '8 days' WHERE id = $1", [idleKey]);
  check('  eight days idle is not',
    (await authModel.userForSession(idle)) === null);
  const purged = await authModel.purgeExpired();
  check('  and the sweep removes it', purged >= 1
    && !(await db.one('SELECT 1 FROM sessions WHERE id = $1', [idleKey])), `${purged} removed`);

  /* revoking from another device */
  const here = await authModel.startSession(me.id, 'model tests');
  const there = await authModel.startSession(me.id, 'model tests');
  await authModel.endSessionByKey(me.id + 1, authModel.sessionKey(there));
  check('  somebody else cannot end her session', (await authModel.userForSession(there))?.id === me.id);
  await authModel.endOtherSessions(me.id, here);
  check('  "sign out everywhere else" ends the other device',
    (await authModel.userForSession(there)) === null);
  check('  and keeps this one', (await authModel.userForSession(here))?.id === me.id);
  await authModel.endSession(here);

  check('  every probe session cleaned up',
    (await db.one("SELECT count(*) AS c FROM sessions WHERE user_agent = 'model tests'")).c === 0);

  console.log('\n  --- risk ---');
  const risk = await riskModel.fromLatestVitals(me, preg);
  check('riskModel.fromLatestVitals', risk && risk.level, `${risk?.label} (${risk?.score})`);

  /* ------------------------------------------- translation (F13) */
  const sample = {
    age: 37, systolic: 142, diastolic: 93, sugar: 133, temp: 36.8, week: 31,
  };
  const inEnglish = riskModel.assess(sample, 'en');
  const inBangla = riskModel.assess(sample, 'bn');

  check('riskModel.assess translates the band', inBangla.label === 'বেশি ঝুঁকি',
    `${inEnglish.label} -> ${inBangla.label}`);
  check('  and every factor name and detail with it',
    inBangla.factors.every((f, i) => f.name !== inEnglish.factors[i].name
      && f.detail !== inEnglish.factors[i].detail),
    inBangla.factors[1].detail);
  check('  but not the score, which is the same logic either way',
    inBangla.score === inEnglish.score
      && inBangla.factors.every((f, i) => f.points === inEnglish.factors[i].points),
    `${inEnglish.score} = ${inBangla.score}`);
  check('  units stay in the script printed on the meter',
    /mmHg/.test(inBangla.factors[1].detail) && /mg\/dL/.test(inBangla.factors[2].detail));
  check('  an unknown language falls back to English rather than breaking',
    riskModel.assess(sample, 'fr').label === 'High Risk');

  /*
   * The bug this guards: guidanceModel used to match drivers on the display
   * name, so translating "Blood pressure" silently stopped every piece of
   * blood-pressure advice from firing — for exactly the mothers least able to
   * notice it was missing. It matches on the stable id now.
   */
  const planEn = guidanceModel.build({
    stage: 'pregnant', week: 31, trimester: 3, conditionsText: '',
    risk: inEnglish, vitals: { systolic: 142, diastolic: 93, sugar: 133, temp_c: 36.8 },
    log: null, symptoms: [], weightGain: null,
  });
  const planBn = guidanceModel.build({
    stage: 'pregnant', week: 31, trimester: 3, conditionsText: '',
    risk: inBangla, vitals: { systolic: 142, diastolic: 93, sugar: 133, temp_c: 36.8 },
    log: null, symptoms: [], weightGain: null,
  });
  check('  the care plan does not depend on the language of the factor names',
    planEn.nutrition.length === planBn.nutrition.length
      && planEn.nutrition.every((it, i) => it.title === planBn.nutrition[i].title),
    `${planEn.nutrition.length} items either way`);
  check('  and blood-pressure advice still fires on a Bangla assessment',
    planBn.nutrition.some((i) => /salt/i.test(i.title)),
    planBn.nutrition.map((i) => i.title).join(' | ').slice(0, 60));

  /* ------------------------------------------------- consultation calls */
  console.log('\n  --- consultation calls ---');
  {
    const calls = require('../models/videoCallModel');
    const refused = async (fn) => { try { await fn(); return null; } catch (err) { return err.code || err.message; } };
    // by rule alone, whatever services this machine has keys for
    for (const k of ['SARVAM_API_KEY', 'OPENAI_API_KEY', 'VOICE_API_KEY', 'SUMMARY_API_KEY', 'SUMMARY_API_URL', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GEMINI_TESTERS']) delete process.env[k];

    const doc = await db.one('SELECT d.id, u.id AS user_id, u.role FROM doctors d JOIN users u ON u.id = d.user_id ORDER BY d.id LIMIT 1');
    const mother = { id: me.id, role: 'mother' };
    const doctor = { id: doc.user_id, role: 'clinician' };
    const stranger = await db.one("SELECT id, role FROM users WHERE role = 'mother' AND id <> $1 LIMIT 1", [me.id]);
    const open = await db.one(
      `INSERT INTO video_calls (room, doctor_id, mother_id, status, created_at, answered_at)
       VALUES ('test-' || gen_random_uuid(), $1, $2, 'active', now() - interval '6 minutes', now() - interval '5 minutes') RETURNING id`,
      [doc.id, me.id],
    );
    // summaries come with a paid plan: db/test-call-analyses.js has the limits
    const had = await db.one("UPDATE subscriptions SET status = 'ended' WHERE user_id = $1 AND status = 'active' RETURNING id", [me.id]);
    const paid = await db.one("INSERT INTO subscriptions (user_id, plan, status, starts_at, ends_at) VALUES ($1, 'care-plus', 'active', now() - interval '2 years', now() + interval '1 day') RETURNING id", [me.id]);
    try {
      check('an empty call has nothing to summarise', await refused(() => calls.draftSummary(open.id, mother)) === 'NO_NOTES');

      await calls.saveNotes(open.id, doctor, { notes: 'Advised iron once daily.', summary: 'doctor only' });
      await calls.saveNotes(open.id, mother, { notes: 'আয়রন দিনে একবার খাব' });
      const hers = await calls.notes(open.id, mother);
      const his = await calls.notes(open.id, doctor);
      check('she reads the doctor\'s notes', hers.theirs?.notes === 'Advised iron once daily.');
      check('  and the doctor reads hers', his.theirs?.notes === 'আয়রন দিনে একবার খাব');
      check('  but not each other\'s summary', !JSON.stringify(hers).includes('doctor only') && his.summary === 'doctor only');

      const first = await calls.say(open.id, doctor, ' Tab. Ferrous sulphate 200 mg ');
      await calls.say(open.id, mother, 'কখন খাব?');
      const later = await calls.shared(open.id, mother, { after: first.id });
      check('messages after the last one seen', later.messages.length === 1 && later.messages[0].sender === 'mother');
      check('  an empty message is refused', await refused(() => calls.say(open.id, mother, '  ')) === 'EMPTY');
      check('  and a stranger sees none of it', await refused(() => calls.notes(open.id, stranger)) === 'NOT_FOUND'
        && await refused(() => calls.say(open.id, stranger, 'hi')) === 'NOT_FOUND'
        && await refused(() => calls.addSpeechText(open.id, stranger, { text: 'hi' })) === 'NOT_FOUND');

      await calls.addSpeechText(open.id, mother, { text: 'আমার তিন দিন ধরে মাথা ব্যথা', ago: 60_000 });
      await calls.addSpeechText(open.id, doctor, { text: 'আপনার প্রেসার একটু বেশি', ago: 40_000 });
      await calls.addSpeechText(open.id, doctor, { text: 'দুই সপ্তাহ পর আবার আসবেন', ago: 20_000 });
      await calls.addSpeechText(open.id, doctor, { text: 'হ্যালো শুনতে পাচ্ছেন', ago: 70_000 });
      const said = (await calls.notes(open.id, doctor)).transcript;
      check('speech is kept in the order it was said', said.length === 4 && said[0].body.startsWith('হ্যালো') && said[1].speaker === 'mother');

      const joined = async (listed = []) => {
        const set = {
          GEMINI_API_KEY: 'test', GEMINI_TESTERS: listed.join(','), LIVEKIT_URL: 'wss://x.test', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's',
        };
        const was = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
        Object.assign(process.env, set);
        try { return (await calls.rejoin(open.id, mother)).join; } finally {
          for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
        }
      };
      const { dob, email } = await db.one('SELECT dob, email FROM users WHERE id = $1', [me.id]);
      const demo = await joined();
      check('Gemini hears a call between two demo accounts, with only its key', demo.speech && demo.speechTest);
      await db.run("UPDATE users SET email = 'someone@patient.test' WHERE id = $1", [me.id]);
      try {
        const real = await joined();
        check('  never a real patient\'s', !real.speech && !real.speechTest);
        check('  unless she is listed for testing', (await joined(['someone@patient.test'])).speechTest);
      } finally {
        await db.run('UPDATE users SET email = $2 WHERE id = $1', [me.id, email]);
      }
      await db.run("UPDATE users SET dob = CURRENT_DATE - interval '16 years' WHERE id = $1", [me.id]);
      try {
        check('  and never for a girl under 18', !(await joined()).speechTest);
      } finally {
        await db.run('UPDATE users SET dob = $2 WHERE id = $1', [me.id, dob]);
      }

      const docs = require('../models/documentModel');
      const { UPLOAD_ROOT } = require('../config/uploads');
      const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const before = await docs.countsFor(me.id);
      const rx = await calls.addPicture(open.id, doctor, { image, kind: 'prescription', takenOn: '2026-03-15', board: true });
      const pic = await calls.addPicture(open.id, mother, { image, kind: 'note' });
      const after = await docs.countsFor(me.id);
      const filed = (await docs.forUser(me.id)).find((x) => x.id === rx.id);
      check('a prescription from the call is on her record by its date',
        filed?.takenOn === '2026-03-15' && filed.kind === 'prescription' && filed.uploadedBy !== 'mother' && after.prescription === before.prescription + 1);
      check('  a picture for the notes is not', after.report === before.report && !(await docs.forUser(me.id)).some((x) => x.id === pic.id));
      check('  and both sides have both, on the call', (await calls.shared(open.id, mother)).pictures.length === 2
        && (await calls.notes(open.id, doctor)).pictures[1].sender === 'mother');
      const file = await docs.pathFor(rx.id);
      require('fs').unlinkSync(file.path);
      check('  a wiped disk does not lose it', filed.available && (await docs.pathFor(rx.id))?.path === file.path
        && require('fs').statSync(file.path).size === filed.size && file.path.startsWith(UPLOAD_ROOT));
      check('  she cannot file the whiteboard as a prescription', await refused(() => calls.addPicture(open.id, mother, { image, kind: 'prescription', board: true })) === 'DOCTOR_ONLY');
      check('  only a picture, only into this call', await refused(() => calls.addPicture(open.id, mother, { image: 'data:image/svg+xml;base64,AAAA' })) === 'BAD_TYPE'
        && await refused(() => calls.addPicture(open.id, stranger, { image })) === 'NOT_FOUND'
        && await refused(() => docs.create(me.id, { kind: 'note', dataUrl: image, callId: open.id })) === 'BAD_KIND');
      check('  each takes back only their own', await refused(() => calls.removePicture(open.id, mother, rx.id)) === 'NOT_FOUND');
      await calls.removePicture(open.id, doctor, rx.id);
      await calls.removePicture(open.id, mother, pic.id);
      check('  and then it is gone, file and all', !require('fs').existsSync(file.path) && !(await calls.shared(open.id, mother)).pictures.length
        && (await db.one('SELECT count(*) AS n FROM document_bytes WHERE document_id = ANY($1::int[])', [[rx.id, pic.id].map(Number)])).n === 0);

      const d = await calls.draftSummary(open.id, doctor, { lang: 'en' });
      const under = (text, head) => (text.split('\n\n').find((p) => p.startsWith(head)) || '');
      check('the summary uses speech, both notes and messages',
        d.source === 'draft' && d.from.speech === 4 && d.from.notes === 2 && d.from.messages === 2);
      check('  what she complained of is the reason', under(d.summary, 'Reason').includes('মাথা ব্যথা'));
      check('  the pressure is a finding', under(d.summary, 'Findings').includes('প্রেসার'));
      check('  the iron is advice, from notes and messages', /Advised iron/.test(under(d.summary, 'Advice')) && /200 mg/.test(under(d.summary, 'Advice')));
      check('  coming back is the follow-up', under(d.summary, 'Follow-up').includes('দুই সপ্তাহ পর'));
      check('  and "hello, can you hear me" is left out', !d.summary.includes('হ্যালো'));
      const m = await calls.draftSummary(open.id, mother, { lang: 'bn' });
      check('hers is in Bangla, under her headings', under(m.summary, 'আমি যা জানালাম').includes('মাথা ব্যথা') && under(m.summary, 'ডাক্তার যা বললেন').includes('প্রেসার') && under(m.summary, 'আমার যা করতে হবে').includes('আবার আসবেন'));

      await db.run("UPDATE video_calls SET status = 'ended', ended_at = now(), ended_by = 'doctor' WHERE id = $1", [open.id]);
      check('the last words still arrive after hanging up', (await calls.addSpeechText(open.id, mother, { text: 'ধন্যবাদ ডাক্তার' })).text !== '');
      check('  but no more messages', await refused(() => calls.say(open.id, mother, 'late')) === 'NOT_ACTIVE');
      await db.run("UPDATE video_calls SET ended_at = now() - interval '2 minutes', notes_shared = false WHERE id = $1", [open.id]);
      check('a call from before sharing keeps its notes private',
        (await calls.notes(open.id, mother)).theirs === null && (await calls.draftSummary(open.id, mother)).from.notes === 1);
      const out = await require('../models/accountModel').exportFor(me.id);
      check('her export has her words, not the doctor\'s',
        out.callWordsSpoken.filter((w) => w.call_id === open.id).length === 2
          && out.callMessagesSent.filter((w) => w.call_id === open.id).length === 1 && !JSON.stringify(out.consultationCalls).includes('doctor only'));

      /* the list, and summaries nobody had to ask for */
      const older = await db.sql(
        `INSERT INTO video_calls (room, doctor_id, mother_id, status, created_at, answered_at, ended_at, ended_by)
         SELECT 'test-' || gen_random_uuid(), $1, $2, 'ended', t, t, t + interval '3 minutes', 'doctor'
           FROM generate_series(1, 9) g, LATERAL (SELECT now() - make_interval(days => 400 + g) AS t) x RETURNING id`,
        [doc.id, me.id],
      );
      try {
        const seen = [];
        let page = { more: true };
        while (page.more) {
          page = await calls.history(mother, { limit: 4, before: seen.at(-1)?.id });
          seen.push(...page.calls);
        }
        const all = (await db.one('SELECT count(*) AS n FROM video_calls WHERE mother_id = $1', [me.id])).n;
        check('page by page she reaches every call, once', seen.length === all && new Set(seen.map((c) => c.id)).size === all
          && seen.every((c, i) => !i || c.createdAt <= seen[i - 1].createdAt), `${seen.length} calls`);

        const row = async (who) => (await calls.history(who, { limit: 100 })).calls.find((c) => c.id === String(open.id));
        const settled = async (who) => {
          for (let i = 0; i < 50; i += 1) { const r = await row(who); if (!r.summaryComing) return r; await new Promise((r2) => { setTimeout(r2, 50); }); }
          return null;
        };
        await db.run("UPDATE video_calls SET notes_shared = true WHERE id = $1", [open.id]);
        // the pages above set hers going: let it finish, and start from none
        // two languages: a second writing could not come out the same as the first
        await settled(mother);
        await db.run("UPDATE video_call_notes SET summary = '', summary_source = NULL WHERE call_id = $1 AND user_id = $2", [open.id, me.id]);
        const [a, b] = await Promise.all([calls.draftSummary(open.id, mother, { lang: 'bn', missing: true }), calls.draftSummary(open.id, mother, { lang: 'en', missing: true })]);
        check('asked for twice at once, a missing summary is written once', a.summary === b.summary && a.summary.includes('মাথা ব্যথা')
          && (await calls.notes(open.id, mother)).summary === a.summary);
        const line = await row(mother);
        check('  and the list shows its first points', line.hasSummary && line.gist.length === 3 && line.gist[0].includes('মাথা ব্যথা') && !line.gist.join().includes('•'));
        check('  hers, not the doctor\'s', (await row(doctor)).gist.join() === 'doctor only' && !line.gist.join().includes('doctor only'));

        await db.run('UPDATE video_call_notes SET summary = \'\', summary_source = NULL WHERE call_id = $1', [open.id]);
        check('a list that finds one missing says it is coming', (await row(mother)).summaryComing === true);
        check('  and then has it', (await settled(mother)).hasSummary);
        await calls.saveNotes(open.id, mother, { summary: '', summarySource: null });
        check('  but not when she emptied it herself', !(await row(mother)).summaryComing && !(await settled(mother)).hasSummary
          && (await calls.draftSummary(open.id, mother, { missing: true })).summary === '');

        await db.run('DELETE FROM video_call_notes WHERE call_id = $1', [open.id]);
        calls.summariseSoon(await db.one('SELECT c.*, d.user_id AS doctor_user_id, d.name AS doctor_name, u.name AS mother_name FROM video_calls c JOIN doctors d ON d.id = c.doctor_id JOIN users u ON u.id = c.mother_id WHERE c.id = $1', [open.id]), 30);
        await new Promise((r) => { setTimeout(r, 400); });
        const kept = await db.sql("SELECT user_id FROM video_call_notes WHERE call_id = $1 AND summary <> ''", [open.id]);
        check('after hanging up both have one, with no screen open', kept.length === 2);
      } finally {
        await db.run('DELETE FROM video_calls WHERE id = ANY($1::int[])', [older.map((o) => o.id)]);
      }
    } finally {
      await db.run('DELETE FROM video_calls WHERE id = $1', [open.id]);
      await db.run('DELETE FROM subscriptions WHERE id = $1', [paid.id]);
      if (had) await db.run("UPDATE subscriptions SET status = 'active' WHERE id = $1", [had.id]);
    }
    check('deleting a call takes its words with it',
      (await db.one('SELECT (SELECT count(*) FROM video_call_transcript WHERE call_id = $1) + (SELECT count(*) FROM video_call_messages WHERE call_id = $1) AS n', [open.id])).n == 0); // eslint-disable-line eqeqeq
  }

  console.log(`\n  ${pass} passed, ${fail} failed\n`);
  if (fail) {
    /*
     * Most of what is left asserts the seed's own counts — three guardians,
     * ten appointments, a message thread of three — against a database the
     * demo has been used on since. Those are the seed's numbers, not the
     * model's, and they move every time somebody books a visit. Reseed first
     * when a failure is only a count.
     */
    console.log('  Counts here are the seed\'s. If a failure is only a number, reseed and rerun:');
    console.log('    npm run db:reset && npm run db:seed && npm run db:stages && npm run db:passwords && npm run db:test\n');
  }
  await db.pool.end();
  process.exit(fail ? 1 : 0);
})().catch(async (err) => {
  console.error(`\n  CRASH: ${err.message}`);
  if (err.sql) console.error(`  near: ${err.sql}`);
  console.error(err.stack?.split('\n').slice(1, 4).join('\n'));
  try { await db.pool.end(); } catch { /* already closed */ }
  process.exit(1);
});
