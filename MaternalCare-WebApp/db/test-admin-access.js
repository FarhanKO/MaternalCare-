/**
 * Nobody becomes an admin on their own: the ways somebody would try.
 *
 *   npm run access:test       on a throwaway or local database
 *
 * It starts the server on a spare port, makes accounts of its own
 * (@access-test.invalid) and deletes them after.
 */
const host = (() => { try { return new URL(process.env.DATABASE_URL).hostname; } catch { return ''; } })();
if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
  console.error('\n  This test writes to the database. Point DATABASE_URL at a local one.\n');
  process.exit(1);
}
delete process.env.RESEND_API_KEY;
const say = console.log;
console.log = (...a) => { if (!String(a[0]).startsWith('  [mail]')) say(...a); };
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const db = require('../config/db');
const auth = require('../models/authModel');
const access = require('../models/adminAccessModel');
const users = require('../models/adminUsersModel');

const PORT = 3900 + (process.pid % 90);
const BASE = `http://127.0.0.1:${PORT}/api`;
const PASSWORD = 'a long test pass 7';
const DOMAIN = 'access-test.invalid';
let passed = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  ok    ${name}`); } catch (err) { failed += 1; console.log(`  FAIL  ${name}\n        ${err.message}`); }
};
let n = 0;
const mailOf = (who) => { n += 1; return `${who}${process.pid}-${n}@${DOMAIN}`; };
const roleOf = async (email) => (await db.one('SELECT role FROM users WHERE lower(email) = $1', [email]))?.role;
const newAdmin = async (name) => {
  const email = mailOf('admin');
  const hash = await auth.hash(PASSWORD, 'admin');
  return db.tx(async (t) => {
    await t.run("SELECT set_config('app.new_admin', $1, true)", [email]);
    return t.one("INSERT INTO users (name, role, email, stage, password_hash) VALUES ($1, 'admin', $2, 'general', $3) RETURNING *", [name, email, hash]);
  });
};
const tokenIn = (link) => link.split('#invite=')[1];
const invited = async (by, email = mailOf('new')) => ({ email, token: tokenIn((await access.invite(by, email, 'http://x.test')).link) });

async function call(method, url, body, token) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Client': 'android', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined || method === 'GET' ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

(async () => {
  console.log('\n  Who may be an admin\n');
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'app.js')], { env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development' }, stdio: 'ignore' });
  try {
    for (let i = 0; ; i += 1) {
      const up = await fetch(`${BASE}/auth/session`).then((r) => r.ok, () => false);
      if (up) break;
      if (i > 60) throw new Error('the server did not start');
      await new Promise((done) => { setTimeout(done, 250); });
    }
    const WANT = { role: 'admin', Role: 'admin', isAdmin: true, admin: true, user: { role: 'admin' } };
    const motherEmail = mailOf('mother');
    const doctorEmail = mailOf('doctor');
    let mother; let doctor;

    await test('signing up and asking for the role makes a mother', async () => {
      const r = await call('POST', '/auth/register', { ...WANT, name: 'Zz Access', email: motherEmail, password: PASSWORD, stage: 'pregnant', acceptedTerms: '2026-12-28' });
      assert.equal(r.status, 201, JSON.stringify(r.json));
      assert.equal(r.json.data.user.role, 'mother');
      assert.equal(await roleOf(motherEmail), 'mother');
      mother = r.json.data.token;
    });

    await test('registering as a doctor and asking for the role makes a doctor', async () => {
      const r = await call('POST', '/doctors/register', {
        ...WANT, name: 'Zz Access Doctor', email: doctorEmail, password: PASSWORD, phone: '+8801700000000', specialty: 'Obstetrics', qualification: 'MBBS, FCPS', licenseNo: `ZZ-${process.pid}`, years: 5, acceptedTerms: '2026-12-28',
      });
      assert.equal(r.status, 201, JSON.stringify(r.json));
      assert.equal(await roleOf(doctorEmail), 'clinician');
      doctor = (await call('POST', '/auth/login', { ...WANT, email: doctorEmail, password: PASSWORD })).json.data.token;
    });

    const routes = require('../routes/api').stack.filter((l) => l.route)
      .flatMap((l) => Object.keys(l.route.methods).map((m) => [m.toUpperCase(), l.route.path]));

    await test('no address that saves something changes the role, whatever is sent', async () => {
      const writes = routes.filter(([m, p]) => m !== 'GET' && /^\/(me|profile|onboarding|child|vitals|daily-log|sos|intake)/.test(p));
      assert.ok(writes.length >= 5, `${writes.length} found`);
      for (const [m, p] of writes) {
        if (/delet|account/.test(p)) continue;
        await call(m, p.replace(/:[a-zA-Z]+/g, '1'), { ...WANT, stage: 'pregnant', intake: { role: 'admin' }, name: 'Zz Access' }, mother);
      }
      assert.equal(await roleOf(motherEmail), 'mother');
    });

    await test('every admin address refuses a stranger, a mother and a doctor', async () => {
      const admin = routes.filter(([, p]) => /^\/(admin|moderation)\b/.test(p));
      assert.ok(admin.length >= 25, `${admin.length} found`);
      for (const [m, p] of admin) {
        const url = p.replace(':section', 'overview').replace(':target', 'posts').replace(/:[a-zA-Z]+/g, '1');
        const got = await Promise.all([undefined, mother, doctor].map((who) => call(m, url, { ...WANT, password: PASSWORD, email: motherEmail }, who)));
        assert.deepEqual(got.map((r) => r.status), [401, 403, 403], `${m} ${p}`);
      }
      console.log(`        ${admin.length} addresses`);
    });

    await test('the database refuses a change of role, even from the server itself', async () => {
      await assert.rejects(db.run("UPDATE users SET role = 'admin' WHERE email = $1", [motherEmail]), /cannot be changed/);
      await assert.rejects(db.run("UPDATE users SET role = 'clinician' WHERE email = $1", [motherEmail]), /cannot be changed/);
      assert.equal(await db.run("UPDATE users SET role = 'mother', name = 'Zz Access' WHERE email = $1", [motherEmail]), 1);
    });

    await test('the database refuses a new admin nobody named', async () => {
      const add = (on, email) => on.run("INSERT INTO users (name, role, email, stage) VALUES ('Zz Access', 'admin', $1, 'general')", [email]);
      await assert.rejects(add(db, mailOf('sneak')), /needs an invitation/);
      await assert.rejects(add(db, null), /needs an/);
      await assert.rejects(db.tx(async (t) => { await t.run("SELECT set_config('app.new_admin', $1, true)", ['other@x.test']); await add(t, mailOf('sneak')); }), /needs an invitation/);
      // the permission ends with its transaction
      await newAdmin('Zz Access Once');
      for (let i = 0; i < 12; i += 1) await assert.rejects(add(db, mailOf('sneak')), /needs an invitation/);
    });

    const boss = await newAdmin('Zz Access Boss');
    let session;
    await test('an admin signs in where everybody does, and is told apart by the role', async () => {
      const r = await call('POST', '/auth/login', { email: boss.email, password: PASSWORD });
      assert.equal(r.json.data.user.role, 'admin');
      session = r.json.data.token;
      assert.equal((await call('GET', '/admin/admins', undefined, session)).status, 200);
    });

    await test('inviting needs the admin’s own password, and never raises an existing account', async () => {
      const ask = (body) => call('POST', '/admin/admins/invite', body, session);
      for (const password of [undefined, '', 'not it at all 1']) {
        const r = await ask({ email: mailOf('new'), password });
        assert.deepEqual([r.status, r.json.field], [400, 'password']);
      }
      for (const email of [motherEmail, motherEmail.toUpperCase(), doctorEmail, boss.email, 'nonsense']) {
        const r = await ask({ email, password: PASSWORD });
        assert.deepEqual([r.status, r.json.field], [400, 'email'], email);
      }
      assert.equal(await roleOf(motherEmail), 'mother');
    });

    await test('an invitation, from sending it to signing in', async () => {
      const email = mailOf('new');
      const r = await call('POST', '/admin/admins/invite', { email: email.toUpperCase(), password: PASSWORD }, session);
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.equal(r.json.meta.sent, false);
      const token = tokenIn(r.json.meta.link);
      assert.ok(!JSON.stringify(await access.list()).includes(token) && !JSON.stringify(await db.sql('SELECT * FROM admin_invites')).includes(token), 'the token is kept nowhere');
      assert.deepEqual((await call('POST', '/auth/admin-invite/check', { token })).json.data, { email });
      const weak = await call('POST', '/auth/admin-invite', { token, name: 'Zz Access New', password: 'short pw 1' });
      assert.deepEqual([weak.status, weak.json.field], [400, 'password']);
      // the address comes from the invitation, not from whoever opens it
      const made = await call('POST', '/auth/admin-invite', { token, name: 'Zz Access New', password: PASSWORD, email: mailOf('other') });
      assert.deepEqual([made.status, made.json.data], [201, { email }]);
      assert.equal((await call('POST', '/auth/admin-invite', { token, name: 'Zz Access Again', password: PASSWORD })).status, 400);
      const login = await call('POST', '/auth/login', { email, password: PASSWORD });
      assert.equal(login.json.data.user.role, 'admin');
      assert.equal((await call('GET', '/admin/waiting', undefined, login.json.data.token)).status, 200);
    });

    await test('made-up, expired, cancelled and replaced links do nothing', async () => {
      const bad = async (token) => assert.rejects(access.accept(token, 'Zz Access', PASSWORD), /expired, was cancelled/);
      for (const t of [undefined, null, '', 'x', 'A'.repeat(43), { $ne: 1 }, ['a']]) await bad(t);
      const old = await invited(boss);
      const again = await invited(boss, old.email);
      await bad(old.token);
      await access.cancel((await access.list()).invites.find((i) => i.email === old.email).id);
      await bad(again.token);
      const late = await invited(boss);
      await db.run("UPDATE admin_invites SET expires_at = now() - interval '1 second' WHERE email = $1", [late.email]);
      await bad(late.token);
      assert.equal(await access.check(late.token), null);
    });

    await test('two people opening one link at once make one admin', async () => {
      const { email, token } = await invited(boss);
      const r = await Promise.allSettled([1, 2, 3].map((i) => access.accept(token, `Zz Access ${i}`, PASSWORD)));
      assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
      assert.equal((await db.sql('SELECT 1 FROM users WHERE email = $1', [email])).length, 1);
    });

    await test('somebody who signs up with the invited address stays what they signed up as', async () => {
      const { email, token } = await invited(boss);
      await call('POST', '/auth/register', { name: 'Zz Access Squat', email, password: PASSWORD, stage: 'pregnant', acceptedTerms: '2026-12-28' });
      await assert.rejects(access.accept(token, 'Zz Access', PASSWORD), /in the meantime/);
      assert.equal(await roleOf(email), 'mother');
    });

    await test('a removed admin is out at once, and so are their invitations', async () => {
      const two = await newAdmin('Zz Access Two');
      const token = await auth.startSession(two.id, 'test');
      const open = await invited(two);
      const wrong = await call('POST', `/admin/admins/${two.id}/remove`, { password: 'not it at all 1' }, session);
      assert.deepEqual([wrong.status, wrong.json.field], [400, 'password']);
      assert.equal((await call('POST', `/admin/admins/${two.id}/remove`, { password: PASSWORD }, session)).status, 200);
      assert.equal((await call('GET', '/admin/waiting', undefined, token)).status, 401);
      await assert.rejects(auth.authenticate(two.email, PASSWORD), /suspended/);
      await assert.rejects(access.accept(open.token, 'Zz Access', PASSWORD), /expired, was cancelled/);
      // not through the ordinary account buttons, which ask for no password
      assert.equal((await call('POST', `/admin/users/${two.id}/restore`, {}, session)).status, 400);
      assert.equal((await call('POST', `/admin/admins/${two.id}/restore`, { password: PASSWORD }, session)).status, 200);
      await auth.authenticate(two.email, PASSWORD);
    });

    await test('there is always an admin left', async () => {
      await assert.rejects(access.remove(boss.id, boss), /cannot remove yourself/);
      const [x, y] = [await newAdmin('Zz Access X'), await newAdmin('Zz Access Y')];
      const r = await Promise.all([access.remove(x.id, y), access.remove(y.id, x)]);
      assert.deepEqual(r.sort(), [false, true]);
      assert.equal(await access.remove((await db.one('SELECT id FROM users WHERE email = $1', [motherEmail])).id, boss), false, 'only admins are removed here');
      await assert.rejects(users.suspend(boss.id, x.id, 'a long enough reason'), /managed under Admins/);
    });

    await test('an admin left alone for two hours signs in again; short passwords are refused', async () => {
      const token = await auth.startSession(boss.id, 'test');
      const idle = (t) => db.run('UPDATE sessions SET last_seen_at = now() - $2::interval WHERE id = $1', [auth.sessionKey(token), t]);
      await idle('110 minutes');
      assert.ok(await auth.userForSession(token));
      await idle('121 minutes');
      assert.equal(await auth.userForSession(token), null);
      await assert.rejects(auth.setPassword(boss.id, 'only ten 1'), /at least 12/);
    });
  } finally {
    server.kill();
    await db.run('DELETE FROM doctors WHERE email LIKE $1', [`%@${DOMAIN}`]).catch(() => {});
    await db.run('DELETE FROM admin_invites WHERE email LIKE $1', [`%@${DOMAIN}`]).catch(() => {});
    await db.run('DELETE FROM users WHERE email LIKE $1', [`%@${DOMAIN}`]).catch(() => {});
  }
  console.log(`\n  ${passed} passed, ${failed} failed\n`);
  await db.pool.end();
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
