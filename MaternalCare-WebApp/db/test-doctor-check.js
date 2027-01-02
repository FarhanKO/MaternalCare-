/**
 * Checking clinicians: the licence number, each degree, the pictures, and
 * what a change after the check does.
 *
 *   npm run doctors:test      on a throwaway or local database, after db:seed
 *
 * It makes accounts of its own (@doctor-test.invalid) and deletes them after.
 * The US register is answered by a stand-in here; nothing leaves the computer.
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
const db = require('../config/db');
const { REGISTERS } = require('../config/registers');
const checks = require('../models/doctorCheckModel');
const doctors = require('../models/doctorModel');
const licence = require('../models/licenceModel');
const visits = require('../models/appointmentModel');
const guide = require('../models/feeGuideModel');
const accounts = require('../models/accountModel');
const stats = require('../models/adminStatsModel');

const TERMS = /TERMS_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '../frontend/src/data/terms.ts'), 'utf8'))[1];
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const SEEN = { onRegister: true, sameName: true, identity: 'video' };

let passed = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  ok    ${name}`); } catch (err) { failed += 1; console.log(`  FAIL  ${name}\n        ${err.message}`); }
};
const refused = async (field, fn) => assert.rejects(async () => fn(), (err) => { assert.equal(err.code, 'INVALID_REGISTRATION', err.message); assert.equal(err.field, field, err.message); return true; });

let n = 0;
const signUp = (over = {}) => {
  n += 1;
  return doctors.register({
    name: 'Dr. Zz Test Person', specialty: 'Obstetrics & Gynaecology', years: 10, phone: '01700000000', password: 'doctor-test-2026', acceptedTerms: TERMS,
    email: `d${process.pid}-${n}@doctor-test.invalid`, licenseCountry: 'BD', licenseNo: `A-${900000 + n}`,
    degrees: [{ title: 'MBBS', basic: true }], ...over,
  });
};
const userOf = async (id) => (await db.one('SELECT user_id FROM doctors WHERE id = $1', [id])).user_id;
const listed = async (id) => (await doctors.all()).find((d) => d.id === id);
const waiting = async (id) => (await doctors.forReview()).some((d) => d.id === id);

(async () => {
  console.log('\n  Checking clinicians\n');
  const admin = (await db.tx(async (t) => {
    const email = `admin${process.pid}@doctor-test.invalid`;
    await t.run("SELECT set_config('app.new_admin', $1, true)", [email]);
    return t.one("INSERT INTO users (name, role, email, stage) VALUES ('Zz Admin', 'admin', $1, 'general') RETURNING id", [email]);
  })).id;

  await test('one licence written several ways is one licence', () => {
    const k = (v) => licence.keyFor('BD', v);
    assert.equal(new Set(['A-12345', 'a 12345', '12345', 'A12345'].map(k)).size, 1);
    assert.notEqual(k('12345'), licence.keyFor('IN', '12345'));
    assert.notEqual(licence.keyFor('XX', '12345', 'Norway'), licence.keyFor('XX', '12345', 'Sweden'));
  });
  await test('every register is usable: a link, or a letter from the council', () => {
    for (const r of REGISTERS) assert.ok(r.check === 'letter' ? !r.url : r.url.startsWith('https://'), r.code);
  });
  await test('an NPI with a wrong check digit is caught without asking anybody', async () => {
    assert.equal(licence.npiValid('1003000126'), true);
    assert.equal(licence.npiValid('1234567890'), false);
    assert.equal((await licence.check({ country: 'US', number: '1234567890', name: 'x' })).result, 'bad-number');
  });
  await test('names: order, titles, middle names and accents do not matter; a different person does', () => {
    assert.ok(licence.sameName('Dr. Ana María López', 'ANA', 'LOPEZ'));
    assert.ok(licence.sameName('Lopez Ana', 'Ana', 'Lopez'));
    assert.ok(!licence.sameName('Ana Lopes', 'Ana', 'Lopez'));
    assert.ok(!licence.sameName('Dr. Ana', 'Ana', 'Lopez'));
    assert.ok(!licence.sameName('Ana Lopez', '', ''));
  });
  await test('the US register: found, another name, inactive, nobody, a company, not answering', async () => {
    const real = globalThis.fetch;
    const person = (over = {}) => ({ enumeration_type: 'NPI-1', basic: { first_name: 'ANA', last_name: 'LOPEZ', status: 'A', credential: 'M.D.', ...over }, taxonomies: [{ desc: 'Obstetrics & Gynecology', state: 'MD', license: 'D1' }] });
    const ask = async (reply, name = 'Dr. Ana Lopez') => { globalThis.fetch = reply; return licence.check({ country: 'US', number: '1003000126', name }); };
    const json = (results) => async (url) => { assert.ok(!/ana|lopez/i.test(String(url)), 'only the number may be sent'); return { ok: true, json: async () => ({ results }) }; };
    try {
      const hit = await ask(json([person()]));
      assert.equal(hit.result, 'match'); assert.deepEqual(hit.found.licences, ['MD D1']);
      assert.equal((await ask(json([person()]), 'Dr. Someone Else')).result, 'other-name');
      assert.equal((await ask(json([person({ status: 'D' })]))).result, 'inactive');
      assert.equal((await ask(json([]))).result, 'not-found');
      assert.equal((await ask(json([{ enumeration_type: 'NPI-2' }]))).result, 'not-found');
      assert.equal((await ask(async () => ({ ok: false, status: 500 }))).result, 'unavailable');
      assert.equal((await ask(async () => { throw new Error('offline'); })).result, 'unavailable');
      assert.equal((await ask(async () => ({ ok: true, json: async () => ({ Errors: [] }) }))).result, 'unavailable');
    } finally { globalThis.fetch = real; }
  });
  await test('Bangladesh is never looked up by a program', async () => {
    assert.equal((await licence.check({ country: 'BD', number: '12345', name: 'x' })).result, 'by-hand');
    assert.equal((await licence.check({ country: 'BD', number: 'hello', name: 'x' })).result, 'bad-number');
  });

  await test('what a degree looks like', () => {
    const l = (t, c) => checks.suggest(t, c).level;
    assert.deepEqual([l('MBBS'), l('FCPS (Obs & Gynae)'), l('M.D. (Medicine)'), l('MD', 'US'), l('DGO'), l('Staatsexamen')], ['basic', 'fellowship', 'doctorate', 'basic', 'diploma', 'other']);
    for (const t of ['FCPS (Part-1)', 'FCPS Part 2', 'MD (in course)', 'MS (Thesis part)', 'PGT']) { assert.equal(l(t), 'other', t); assert.ok(checks.suggest(t).warning, t); }
    assert.ok(checks.suggest('FRCP').warning); assert.equal(checks.suggest('FRCP', 'GB').warning, null);
    assert.deepEqual(checks.split('MBBS, FCPS (Obs, Gynae), mbbs'), ['mbbs', 'FCPS (Obs, Gynae)']);
  });

  await test('registering needs a country, a number, years of experience and one basic degree, and nothing more', async () => {
    const d = await signUp();
    assert.equal(d.verification, 'pending'); assert.equal(await listed(d.id), undefined); assert.ok(await waiting(d.id));
    for (const years of [undefined, null, '']) await refused('years', () => signUp({ years }));
    assert.equal((await signUp({ years: 0 })).years, 0); // a new doctor, which is an answer
    await refused('degrees', () => signUp({ degrees: [{ title: 'FCPS' }] }));
    await refused('degrees', () => signUp({ degrees: [{ title: 'MBBS', basic: true }, { title: 'mbbs' }] }));
    await refused('licenseCountry', () => signUp({ licenseCountry: 'QQ' }));
    await refused('licenseCouncil', () => signUp({ licenseCountry: 'XX' }));
    await refused('licenseNo', () => signUp({ licenseNo: '--' }));
    await refused('licenseNo', () => signUp({ licenseNo: String(900001) })); // the first one, written without "A-"
    await refused('file', () => signUp({ businessCard: 'data:image/png;base64,aGVsbG8=' }));
    await refused('file', () => signUp({ businessCard: 'data:image/svg+xml;base64,PHN2Zy8+' }));
  });
  await test('an app installed before this still registers with one line', async () => {
    const d = await signUp({ degrees: undefined, licenseCountry: undefined, qualification: 'MBBS, FCPS (Obs, Gynae)' });
    assert.deepEqual((await doctors.reviewed(d.id)).degrees.map((g) => g.title), ['MBBS', 'FCPS (Obs, Gynae)']);
  });

  await test('verify asks what was checked, and "not checked" is no answer', async () => {
    const d = await signUp();
    await refused('onRegister', () => checks.verify(d.id, admin));
    await refused('onRegister', () => checks.verify(d.id, admin, { ...SEEN, sameName: false }));
    await refused('identity', () => checks.verify(d.id, admin, { ...SEEN, identity: undefined }));
    await refused('identity', () => checks.verify(d.id, admin, { ...SEEN, identity: 'constructor' }));
    await refused('expiresOn', () => checks.verify(d.id, admin, { ...SEEN, expiresOn: '2020-01-01' }));
    await refused('expiresOn', () => checks.verify(d.id, admin, { ...SEEN, expiresOn: '2099-02-31' }));
    assert.equal(await listed(d.id), undefined);
  });

  await test('mothers see, and pay for, confirmed degrees only', async () => {
    const d = await signUp({ degrees: [{ title: 'MBBS', basic: true }, { title: 'FCPS (Obs & Gynae)', file: PNG }, { title: 'FCPS (Part-1)' }] });
    await checks.verify(d.id, admin, SEEN);
    let seen = await listed(d.id);
    assert.equal(seen.qualification, 'MBBS'); assert.equal(seen.feeBdt, 550); assert.ok(await waiting(d.id), 'the degrees still wait');
    const [, fcps, part] = (await doctors.reviewed(d.id)).degrees;
    assert.match(fcps.source.url, /bcps/); assert.ok(fcps.file); assert.ok(part.warning);
    await refused('level', () => checks.decideDegree(d.id, fcps.id, admin, { confirm: true, note: 'BCPS list' }));
    await refused('note', () => checks.decideDegree(d.id, fcps.id, admin, { confirm: true, level: 'fellowship' }));
    await checks.decideDegree(d.id, fcps.id, admin, { confirm: true, level: 'fellowship', note: 'BCPS list of fellows' });
    await checks.decideDegree(d.id, part.id, admin, { confirm: false, note: 'Not a finished degree' });
    seen = await listed(d.id);
    assert.equal(seen.qualification, 'MBBS, FCPS (Obs & Gynae)'); assert.equal(seen.feeBdt, 900); assert.equal(await waiting(d.id), false);
    const other = await signUp();
    assert.equal(await checks.decideDegree(other.id, fcps.id, admin, { confirm: false, note: 'wrong doctor' }), false);
  });

  await test('a verified doctor cannot add a degree, a name or years that nobody checked', async () => {
    const d = await signUp();
    await checks.verify(d.id, admin, SEEN);
    const user = await userOf(d.id);
    const before = await listed(d.id);
    await checks.addDegree(d.id, { title: 'FCPS (Surgery)' });
    await doctors.updateForUser(user, { qualification: 'MBBS, FCPS, MRCOG', name: 'Dr. Famous Name', specialty: 'Paediatrics', years: 40, phone: '01811111111' });
    const after = await listed(d.id);
    for (const k of ['name', 'specialty', 'qualification', 'years', 'feeBdt']) assert.equal(after[k], before[k], k);
    assert.equal((await db.one('SELECT name FROM users WHERE id = $1', [user])).name, before.name);
    assert.equal((await doctors.forUser(user)).phone, '01811111111');
    await refused('licenseNo', () => doctors.updateForUser(user, { licenseNo: 'A-1' }));

    await refused('note', () => checks.decideChange(d.id, admin, { accept: false }));
    await checks.decideChange(d.id, admin, { accept: false, note: 'Not the name on the register' });
    assert.equal((await doctors.forUser(user)).proposed.refused, 'Not the name on the register');
    assert.equal(await checks.decideChange(d.id, admin, { accept: true }), false, 'a refused change cannot be accepted later');
    await doctors.updateForUser(user, { years: 12 });
    await checks.decideChange(d.id, admin, { accept: true });
    assert.equal((await listed(d.id)).years, 12); assert.equal((await listed(d.id)).name, before.name);
  });

  await test('a doctor sets what a visit and messaging cost, and for how long', async () => {
    const FEES = { visitFeeBdt: 700, visitMinutes: 20, chatFeeBdt: 300, chatDays: 7 };
    const paid = (d) => [d.feeBdt, d.visitMinutes, d.chatFeeBdt, d.chatDays];
    const d = await signUp(FEES);
    assert.deepEqual(paid(d), [700, 20, 300, 7]);
    for (const [field, value] of [['visitFeeBdt', ''], ['visitFeeBdt', 49], ['visitFeeBdt', 20001], ['visitFeeBdt', 99.5], ['chatFeeBdt', 'free'], ['visitMinutes', 45], ['chatDays', 365]]) {
      await refused(field, () => signUp({ ...FEES, [field]: value }));
    }
    await refused('chatFeeBdt', () => signUp({ visitFeeBdt: 700, visitMinutes: 20 }));

    const mother = (await db.one("SELECT id FROM users WHERE role = 'mother' ORDER BY id LIMIT 1")).id;
    const day = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    const book = (over = {}) => visits.bookPaid(mother, d.id, { date: day, time: '09:00', reason: 'test', method: 'bkash', plan: 'visit-plus-chat', ...over });
    assert.equal((await doctors.recommend({ stage: 'pregnant' })).some((x) => x.id === d.id), false);
    await assert.rejects(book(), /no longer listed/, 'nobody can book before the check');
    await assert.rejects(visits.request(mother, d.id, { date: day, time: '09:00', reason: 'test' }), /no longer listed/);

    await checks.verify(d.id, admin, SEEN);
    const user = await userOf(d.id);
    const visit = await book({ expectBdt: 1000 });
    assert.equal(visit.payment.feeBdt, 1000); assert.equal(visit.visitMinutes, 20);
    assert.equal(Math.round((new Date(visit.chatUntil) - new Date(day)) / 864e5), 7);

    // hers to change at once, with no admin; what was paid stays
    await doctors.updateForUser(user, { ...FEES, visitFeeBdt: 900, visitMinutes: 30 });
    assert.deepEqual(paid(await listed(d.id)), [900, 30, 300, 7]); assert.equal(await waiting(d.id), false);
    assert.equal((await visits.find(visit.id)).visitMinutes, 20);
    await assert.rejects(book({ time: '09:40', expectBdt: 1000 }), (err) => err.constructor.name === 'PriceChangedError');
    await doctors.updateForUser(user, { phone: '01833333333' });
    assert.equal((await listed(d.id)).feeBdt, 900, 'saving something else leaves the charge');
  });

  await test('the price hint: what most charge, and nothing made up', async () => {
    const specialty = 'Zz Test Specialty';
    const FEES = { visitFeeBdt: 700, visitMinutes: 20, chatFeeBdt: 300, chatDays: 15 };
    const ask = async (over = {}) => (await guide.forDoctor({ specialty, country: 'BD', years: 10, minutes: 20, days: 15, ...over })).visit;
    const join = async (fee) => {
      const d = await signUp({ ...FEES, specialty, visitFeeBdt: fee });
      await db.run("UPDATE doctors SET verified_at = now() WHERE id = $1", [d.id]);
      return d;
    };
    assert.deepEqual(await ask(), { start: 550, peers: null });
    // seven doctors, one absurdly dear
    for (const fee of [500, 600, 650, 700]) await join(fee);
    assert.equal((await ask()).peers, null, 'four are too few');
    const mine = await join(800); await join(900); await join(20000);
    const { peers } = await ask();
    assert.deepEqual(peers, { who: 'like-you', anyTime: false, doctors: 7, usual: { low: 600, high: 900 } });
    assert.equal((await ask({ asking: await userOf(mine.id) })).peers.doctors, 6, 'nobody is their own peer');
    // others: far more years, another length, another specialty, not verified
    assert.equal((await ask({ years: 40 })).peers.who, 'specialty');
    assert.equal((await ask({ minutes: 40 })).peers.anyTime, true);
    assert.equal((await ask({ specialty: 'Zz Nobody' })).peers, null);
    await signUp({ ...FEES, specialty }); assert.equal((await ask()).peers.doctors, 7);
  });

  await test('a rejected doctor puts the number right and is back in the list', async () => {
    const d = await signUp();
    const user = await userOf(d.id);
    await refused('note', () => checks.reject(d.id, admin, 'no'));
    await checks.reject(d.id, admin, 'Number not found on the register');
    assert.equal(await waiting(d.id), false);
    await doctors.updateForUser(user, { phone: '01822222222' });
    assert.equal(await waiting(d.id), false);
    await refused('licenseNo', () => doctors.updateForUser(user, { licenseNo: '900001' }));
    await doctors.updateForUser(user, { licenseNo: 'A-899999' });
    assert.ok(await waiting(d.id)); assert.equal((await doctors.forUser(user)).verification, 'pending');
  });
  await test('rejecting a listed doctor takes them off the list', async () => {
    const d = await signUp(); await checks.verify(d.id, admin, SEEN); assert.ok(await listed(d.id));
    await checks.reject(d.id, admin, 'Suspended by the council'); assert.equal(await listed(d.id), undefined);
  });

  await test('pictures: optional, replaced, private, and the identity ones go after the check', async () => {
    const d = await signUp({ businessCard: PNG });
    const user = await userOf(d.id);
    for (const kind of ['id-card', 'selfie', 'licence-card', 'business-card']) await checks.addProof(d.id, { kind, file: PNG });
    await refused('kind', () => checks.addProof(d.id, { kind: 'certificate', file: PNG }));
    const mine = await doctors.withDetails(user);
    assert.equal(mine.proofs.length, 4);
    const id = Number(mine.proofs[0].id);
    const stranger = await userOf((await signUp()).id);
    assert.ok((await checks.proofFor(id, { id: user, role: 'clinician' })).bytes.length > 0);
    assert.ok(await checks.proofFor(id, { id: admin, role: 'admin' }));
    assert.equal(await checks.proofFor(id, { id: stranger, role: 'clinician' }), null);
    assert.equal(await checks.removeProof(Number((await doctors.forUser(stranger)).id), id), false);
    assert.equal(await checks.addProof(Number((await doctors.forUser(stranger)).id), { degreeId: mine.degrees[0].id, file: PNG }), false);
    await checks.verify(d.id, admin, SEEN);
    assert.deepEqual((await doctors.withDetails(user)).proofs.map((p) => p.kind).sort(), ['business-card', 'licence-card']);
    assert.ok(!JSON.stringify(await doctors.all()).includes('doctor-proofs'), 'not in the public list');
    assert.ok(!JSON.stringify(await listed(d.id)).match(/licen|email|phone|proposed/i), 'nothing private in the public entry');
  });

  await test('a licence about to run out is waiting again', async () => {
    const d = await signUp();
    const soon = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
    await checks.verify(d.id, admin, { ...SEEN, expiresOn: soon }); assert.ok(await waiting(d.id));
    await checks.verify(d.id, admin, { ...SEEN, expiresOn: '2099-01-01' }); assert.equal(await waiting(d.id), false);
  });
  await test('a degree can be taken back; the only one, and a confirmed basic one, cannot', async () => {
    const d = await signUp();
    const [first] = (await doctors.reviewed(d.id)).degrees;
    await refused('title', () => checks.removeDegree(d.id, first.id));
    await checks.addDegree(d.id, { title: 'BMBS' });
    assert.equal(await checks.removeDegree(d.id, first.id), true);
    await checks.addDegree(d.id, { title: 'DGO' });
    await checks.verify(d.id, admin, SEEN);
    const [basic, dgo] = (await doctors.reviewed(d.id)).degrees;
    assert.equal(basic.status, 'confirmed');
    assert.equal(await checks.removeDegree(d.id, basic.id), false);
    assert.equal(await checks.removeDegree(d.id, dgo.id), true);
  });
  await test('no more than twelve degrees, and a refused one can be sent again', async () => {
    const d = await signUp();
    for (let i = 0; i < 11; i += 1) await checks.addDegree(d.id, { title: `Course ${i}` });
    await refused('title', () => checks.addDegree(d.id, { title: 'One more' }));
    const roomy = await signUp();
    await refused('title', () => checks.addDegree(roomy.id, { title: 'mbbs' }));
    const [, first] = (await doctors.reviewed(d.id)).degrees;
    await checks.decideDegree(d.id, first.id, admin, { confirm: false, note: 'Not readable' });
    await checks.addDegree(d.id, { title: first.title });
  });
  await test('the admin count, the record of checks, the export and the deletion', async () => {
    assert.equal((await stats.waiting()).licences, (await doctors.forReview()).length);
    await stats.system({ range: '30d', demo: true });
    const d = await signUp({ businessCard: PNG }); await checks.verify(d.id, admin, SEEN);
    const user = await userOf(d.id);
    const [last] = (await doctors.reviewed(d.id)).checks;
    assert.equal(last.what, 'verified'); assert.match(last.detail, /video call/); assert.equal(last.by, 'Zz Admin');
    const out = await accounts.exportFor(user);
    assert.equal(out.clinician.degrees[0].title, 'MBBS'); assert.equal(out.clinician.pictures[0].kind, 'business-card');
    await db.run('DELETE FROM doctors WHERE id = $1', [d.id]);
    for (const t of ['doctor_degrees', 'doctor_proofs', 'doctor_checks']) assert.equal((await db.one(`SELECT count(*) AS n FROM ${t} WHERE doctor_id = $1`, [d.id])).n, 0, t);
  });

  await db.run("DELETE FROM doctors WHERE email LIKE '%@doctor-test.invalid'");
  await db.run("DELETE FROM users WHERE email LIKE '%@doctor-test.invalid'");
  console.log(`\n  ${passed} passed${failed ? `, ${failed} FAILED` : ''}\n`);
  await db.pool.end();
  process.exit(failed ? 1 : 0);
})();
