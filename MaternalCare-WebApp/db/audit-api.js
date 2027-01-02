/**
 * Exercises every API route against the running server and the real database.
 *
 * The point is payloads, not status codes. A handler that lost its `await`
 * still answers 200 — it just answers `{"data":{}}`, which is how a broken
 * /me survived an earlier sweep that only looked at HTTP status. So every
 * read asserts something real came back, and every write is performed,
 * re-read through a *different* endpoint, and then undone.
 *
 *   node app.js &          # server must be up
 *   npm run api:audit
 */
const BASE = process.env.API_URL || 'http://localhost:3000/api';
/** The same host without /api, for the file endpoints that return raw bytes. */
const ORIGIN = BASE.replace(/\/api$/, '');

let pass = 0;
let fail = 0;
const failures = [];

const ok = (label, detail = '') => { pass += 1; console.log(`  \x1b[32mok\x1b[0m   ${label.padEnd(52)} ${detail}`); };
const bad = (label, detail = '') => {
  fail += 1; failures.push(label);
  console.log(`  \x1b[31mFAIL\x1b[0m ${label.padEnd(52)} ${detail}`);
};
const check = (label, cond, detail = '') => (cond ? ok(label, detail) : bad(label, detail));

/*
 * The audit signs in like a browser does.
 *
 * Every endpoint below /api now needs a session, so the cookie has to be
 * carried between requests. Node's fetch has no cookie jar, and one variable
 * is smaller than a dependency.
 */
let cookie = null;

/*
 * A password hash in any answer, whoever asked. /me used to send the whole
 * users row, so every response of the run is looked at and not only that one.
 */
const leaks = new Set();

async function call(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const set = res.headers.getSetCookie?.() ?? [];
  for (const c of set) {
    const [pair] = c.split(';');
    if (pair.startsWith('mc_session=')) {
      cookie = pair.endsWith('=') ? null : pair;   // cleared on logout
    }
  }

  const text = await res.text();
  if (/password_hash|scrypt\$/.test(text)) leaks.add(`${method} ${path}`);
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: res.status, json, text };
}

/**
 * A raw fetch that still carries the session.
 *
 * `call` is for JSON; the endpoints that stream bytes — a document, a post
 * image, the PDF — need the response object itself. They still need the
 * cookie, which was the one thing that broke when the API stopped being open.
 */
function authed(url, init) {
  return fetch(url, {
    ...init,
    headers: { ...(init?.headers || {}), ...(cookie ? { Cookie: cookie } : {}) },
  });
}

/** Sign in as one of the seeded accounts. */
async function signIn(email, password = 'demo-mother-2026') {
  const r = await call('POST', '/auth/login', { email, password });
  if (r.status === 429) {
    /*
     * The sign-in limiter has tripped — every run of this audit tries two
     * wrong passwords on purpose, and enough runs inside a quarter of an hour
     * look like an attack because they are one. Nothing below can run
     * without a session, so say so rather than fail a hundred checks.
     */
    console.error(`\n  sign-in for ${email} is rate-limited (retry in ${r.json?.retryAfter ?? '?'}s).`);
    console.error('  Restart the server to clear the counters, or wait, then run the audit again.\n');
    // let the socket from that request close before the process goes, or
    // Node on Windows exits through a libuv assertion instead of quietly
    await new Promise((resolve) => setTimeout(resolve, 100));
    process.exit(2);
  }
  return r.status === 200 ? r.json.data.user : null;
}

const GET = (p) => call('GET', p);
const POST = (p, b) => call('POST', p, b);
const PATCH = (p, b) => call('PATCH', p, b);
const PUT = (p, b) => call('PUT', p, b);
const DEL = (p, b) => call('DELETE', p, b);

/*
 * The reading this audit logs: old enough to sit before any real one, and
 * inside the two years the API accepts. The numbers and the age together are
 * how the sweep knows it again, so nobody's own reading goes with it.
 */
const PROBE_READING = { systolic: 121, diastolic: 79, weightKg: 61.4 };
const probeDate = () => new Date(Date.now() - 700 * 864e5).toISOString().slice(0, 10);

/**
 * Remove everything this audit creates.
 *
 * Run at both ends: `before`, so a previous run that threw part way through
 * cannot make this one fail on its own litter — a leftover probe clinician
 * makes the registration check fail on a unique constraint, which reads as a
 * broken feature rather than a dirty database. And `after`, so a clean run
 * leaves nothing behind.
 */
async function sweep(when) {
  const db = require('../config/db');
  if (when === 'after') console.log('\n  --- cleaning up ---');
  console.log('\n  --- cleaning up ---');
  const removed = await db.sql(`
    DELETE FROM symptoms      WHERE name  LIKE '__audit__%';
  `).catch(() => null);
  await db.run("DELETE FROM reminders    WHERE title LIKE '__audit__%'");
  await db.run("DELETE FROM appointments WHERE reason LIKE '__audit__%'");
  await db.run("DELETE FROM messages     WHERE body  LIKE '__audit__%'");
  await db.run("DELETE FROM post_comments WHERE body LIKE '__audit__%'");
  await db.run("DELETE FROM content_reports WHERE detail LIKE '__audit__%' OR review_note LIKE '__audit__%'");
  await db.run("DELETE FROM care_terminations WHERE note LIKE '__audit__%'");
  await db.run("DELETE FROM feedback     WHERE message LIKE '__audit__%'");
  await db.run("DELETE FROM posts        WHERE title LIKE '__audit__%'");
  await db.run("DELETE FROM documents    WHERE title LIKE '__audit__%'");
  await db.run("DELETE FROM doctors      WHERE license_no LIKE '__audit__%'");
  await db.run("DELETE FROM users        WHERE email LIKE '__audit__%'");
  await db.run(
    `DELETE FROM vitals WHERE user_id IN (SELECT id FROM users WHERE email = 'ayesha@example.com')
        AND systolic = $1 AND diastolic = $2 AND weight_kg = $3 AND date <= CURRENT_DATE - 690`,
    [PROBE_READING.systolic, PROBE_READING.diastolic, PROBE_READING.weightKg],
  );
  // the table is growth_records; this said `growth` and swallowed the error,
  // so every audit run silently left its probe row behind and the child's
  // percentile band drifted a little further off with each one
  await db.run("DELETE FROM growth_records WHERE date = '2019-01-02'");
  await db.run("DELETE FROM emergency_contacts WHERE name LIKE '__audit__%'");
  // the SOS, and what it sent to each of her clinicians, known by its place
  await db.run(
    `DELETE FROM sos_alerts WHERE (lat, lng) IN ((23.78, 90.41), (23.79, 90.4))
        AND user_id IN (SELECT id FROM users WHERE email = 'ayesha@example.com')`,
  );
  await db.run(
    `DELETE FROM messages WHERE sender = 'mother' AND body LIKE '🚨 EMERGENCY%'
        AND (body LIKE '%mlat=23.78&mlon=90.41#%' OR body LIKE '%mlat=23.79&mlon=90.4#%')
        AND user_id IN (SELECT id FROM users WHERE email = 'ayesha@example.com')`,
  );
  // GET /messages/:id legitimately marks the clinician's replies read — that is
  // what opening a thread means. The audit still has to put the seeded one back,
  // or it quietly changes state the model tests assert on.
  await db.run(
    "UPDATE messages SET read_at = NULL WHERE sender = 'doctor' AND body NOT LIKE '__audit__%'",
  );
  void removed;

  if (when === 'after') console.log('  probe rows removed');
}


/** Non-empty object or array — the thing a 200 is supposed to carry. */
const filled = (v) => {
  if (v === null || v === undefined) return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
};

(async () => {
  console.log(`\n  auditing ${BASE}\n`);

  try {
    await GET('/me');
  } catch {
    console.log('  \x1b[31mThe server is not answering. Start it with `node app.js` first.\x1b[0m\n');
    process.exit(1);
  }

  /*
   * Pin the account this run audits.
   *
   * Most of what follows assumes a pregnant mother with a full record. The
   * demo account is switchable now, so inheriting whatever the app was last
   * left as made the whole run depend on the previous session — a section
   * would fail with "week undefined" because somebody had been looking at the
   * planning dashboard an hour earlier.
   */
  /* ------------------------------------------------------------ auth */
  console.log('  --- authentication ---');

  check('the API refuses an anonymous request', (await GET('/patients/1')).status === 401,
    'GET /patients/1 without a session');
  check('  and so does her own record', (await GET('/me')).status === 401);
  check('  signing in is still reachable', (await GET('/auth/session')).status === 200);

  check('POST /auth/login rejects a wrong password',
    (await POST('/auth/login', { email: 'ayesha@example.com', password: 'nope' })).status === 401);
  check('  and says the same thing about an account that does not exist',
    (await POST('/auth/login', { email: 'nobody@nowhere.invalid', password: 'nope' })).json?.error
      === (await POST('/auth/login', { email: 'ayesha@example.com', password: 'nope' })).json?.error);

  const primary = await signIn('ayesha@example.com');
  check('POST /auth/login signs in', Boolean(primary), `${primary?.name} · ${primary?.stage}`);
  check('  the session then resolves', (await GET('/auth/session')).json?.data?.user?.name === primary?.name);
  check('  and her record is reachable', (await GET('/me')).status === 200);
  check('  who is signed in comes without a password or a hash',
    !JSON.stringify((await GET('/auth/session')).json).match(/password|scrypt/i));

  // clear any litter a previous crashed run left behind, before it can make
  // this one fail on a unique constraint against its own probe rows
  await sweep('before');

  /* ------------------------------------------------------- identity */
  console.log('  --- identity & profile ---');
  const me = await GET('/me');
  check('GET /me carries a user', filled(me.json?.data?.user) && me.json.data.user.name,
    me.json?.data?.user?.name ?? JSON.stringify(me.json?.data));
  check('  and a pregnancy with a derived week',
    Number.isInteger(me.json?.data?.pregnancy?.week), `week ${me.json?.data?.pregnancy?.week}`);
  const only = (u) => Object.keys(u ?? {}).sort().join();
  check('  and of the account only what the app reads', only(me.json?.data?.user) === 'name,stage', only(me.json?.data?.user));

  const profile = await GET('/profile');
  check('GET /profile', profile.json?.data?.bloodGroup === 'B+', profile.json?.data?.bloodGroup);

  // WRITE: change the bio, read it back, put it back
  const originalBio = profile.json.data.bio ?? '';
  await PATCH('/profile', { bio: '__audit__' });
  const bioBack = await GET('/profile');
  check('PATCH /profile persists', bioBack.json?.data?.bio === '__audit__', bioBack.json?.data?.bio);
  await PATCH('/profile', { bio: originalBio });
  const bioRestored = await GET('/profile');
  check('  and restores', bioRestored.json?.data?.bio === originalBio);

  const stage = me.json.data.user.stage;
  const staged = await PATCH('/me', { stage });
  check('PATCH /me round-trips the stage', staged.status === 200 && filled(staged.json?.data), stage);
  check('  and answers with the same fields', only(staged.json?.data) === 'name,stage', only(staged.json?.data));

  check('GET /weight-gain', filled((await GET('/weight-gain')).json?.data));

  /* --------------------------------------------------------- vitals */
  console.log('\n  --- vitals ---');
  const vitals = await GET('/vitals');
  check('GET /vitals returns the stored readings',
    Array.isArray(vitals.json?.data) && vitals.json.data.length > 0,
    `${vitals.json?.data?.length} readings`);
  check('  oldest first, for the charts',
    vitals.json?.data?.[0]?.date <= vitals.json?.data?.at(-1)?.date,
    `${vitals.json?.data?.[0]?.date} → ${vitals.json?.data?.at(-1)?.date}`);
  check('  latest + alerts in meta', filled(vitals.json?.meta?.latest),
    `${vitals.json?.meta?.latest?.systolic}/${vitals.json?.meta?.latest?.diastolic}`);

  const beforeCount = vitals.json.data.length;
  const newVital = await POST('/vitals', { date: probeDate(), ...PROBE_READING });
  check('POST /vitals writes a reading', newVital.status === 201 && newVital.json?.data?.id,
    `id ${newVital.json?.data?.id}`);
  const afterAdd = await GET('/vitals');
  check('  and the list grew', afterAdd.json?.data?.length === beforeCount + 1,
    `${beforeCount} → ${afterAdd.json?.data?.length}`);
  check('POST /vitals rejects an empty reading', (await POST('/vitals', { date: probeDate() })).status === 400);
  check('  and one dated more than two years ago',
    (await POST('/vitals', { date: '2019-01-02', ...PROBE_READING })).status === 400);

  /* ------------------------------------------------------- symptoms */
  console.log('\n  --- symptoms ---');
  check('GET /symptoms', Array.isArray((await GET('/symptoms')).json?.data));
  const sym = await POST('/symptoms', { name: '__audit__', intensity: 'mild' });
  check('POST /symptoms', sym.status === 201 && sym.json?.data?.id, sym.json?.data?.name);
  const symId = sym.json?.data?.id;
  const symPatched = await PATCH(`/symptoms/${symId}`, { intensity: 'severe' });
  check('PATCH /symptoms/:id', symPatched.json?.data?.intensity === 'severe', symPatched.json?.data?.intensity);
  const symList = await GET('/symptoms');
  check('  visible in the list', symList.json.data.some((s) => s.name === '__audit__'));
  check('DELETE /symptoms/:id', (await DEL(`/symptoms/${symId}`)).status === 204);
  check('  and it is gone', !(await GET('/symptoms')).json.data.some((s) => s.name === '__audit__'));

  /* ------------------------------------------------------ reminders */
  console.log('\n  --- reminders ---');
  const rem = await GET('/reminders');
  check('GET /reminders', Array.isArray(rem.json?.data), `${rem.json?.data?.length} items`);
  const madeRem = await POST('/reminders', {
    title: '__audit__', kind: 'test', at: new Date(Date.now() + 864e5).toISOString(),
  });
  check('POST /reminders', madeRem.status === 201 && madeRem.json?.data?.id, madeRem.json?.data?.title);
  const remId = madeRem.json?.data?.id;
  check('  visible in the list',
    (await GET('/reminders')).json.data.some((r) => String(r.id) === String(remId)));
  check('DELETE /reminders/:id', (await DEL(`/reminders/${remId}`)).status === 204);
  // a clinician's name on a reminder comes from the clinician, never the body
  const spoofed = await POST('/reminders', {
    title: '__audit__ spoofed', kind: 'test', at: new Date(Date.now() + 864e5).toISOString(),
    assignedBy: 'Dr. Lena Ortiz',
  });
  check('  ignores an assignedBy she sends', spoofed.status === 201 && !spoofed.json?.data?.assignedBy);
  check('  so it stays hers to delete', (await DEL(`/reminders/${spoofed.json?.data?.id}`)).status === 204);
  check('  a non-numeric id is a 404, not a 500', (await DEL('/reminders/abc')).status === 404);

  /* ------------------------------------------------------ daily log */
  console.log('\n  --- daily log ---');
  const log = await GET('/daily-log');
  check('GET /daily-log', log.json?.data !== undefined && 'today' in (log.json?.data ?? {}));
  const savedLog = await PUT('/daily-log', { kicks: 17, mood: 'Calm' });
  check('PUT /daily-log upserts', savedLog.json?.data?.today?.kicks === 17,
    `${savedLog.json?.data?.today?.kicks} kicks`);
  check('  and reads back', (await GET('/daily-log')).json?.data?.today?.kicks === 17);

  /* ----------------------------------------------------- care/doctors */
  console.log('\n  --- doctors & appointments ---');
  const docs = await GET('/doctors');
  check('GET /doctors', docs.json?.data?.length > 0, `${docs.json?.data?.length} clinicians`);
  check('  each carries a fee', docs.json.data.every((d) => Number.isFinite(d.feeBdt)),
    `from ৳${Math.min(...docs.json.data.map((d) => d.feeBdt))}`);
  const rec = await GET('/doctors/recommended');
  check('GET /doctors/recommended', rec.json?.data?.length > 0 && rec.json?.meta?.bookable > 0,
    `${rec.json?.meta?.bookable} bookable`);

  check('  ranks everyone, exposing nothing to filter on',
    rec.json.data.length === docs.json.data.length
      && rec.json.data.every((d) => Array.isArray(d.reasons) && d.reasons.length > 0),
    `${rec.json.data.length} placed, each with a stated reason`);
  check('  no clinician carries a hospital or a distance',
    docs.json.data.every((d) => !('hospital' in d) && !('distanceKm' in d)));
  check('GET /hospitals is gone', (await GET('/hospitals')).status === 404);

  /* a clinician signing themselves up; an admin checks the licence before a mother sees them */
  const reg = await POST('/doctors/register', { acceptedTerms: '2026-09',
    name: 'Dr. __audit__ Registrant',
    specialty: 'Obstetrics & Gynaecology',
    qualification: 'MBBS, FCPS (Obs & Gynae)',
    years: 8,
    email: '__audit__registrant@example.invalid',
    phone: '01700000000',
    licenseNo: '__audit__-LIC-1',
    password: 'audit-password-2026',
  });
  check('POST /doctors/register', reg.status === 201 && reg.json?.data?.bookable === false,
    `${reg.json?.data?.name} · ${reg.json?.data?.status} · ৳${reg.json?.data?.feeBdt}`);
  const regId = reg.json?.data?.id;
  const ranked = async () => (await GET('/doctors/recommended')).json.data.find((d) => d.id === regId);
  check('  and is offered to nobody before an admin has checked', Boolean(regId) && !(await ranked()));
  const dupe = await POST('/doctors/register', { acceptedTerms: '2026-09',
    name: 'Dr. __audit__ Twin',
    specialty: 'Paediatrics',
    qualification: 'MBBS, DCH',
    years: 4,
    email: '__audit__twin@example.invalid',
    phone: '01700000001',
    licenseNo: '__audit__-LIC-1',
    password: 'audit-password-2026',
  });
  check('  400s on a licence already registered, naming the field',
    dupe.status === 400 && dupe.json?.field === 'licenseNo', dupe.json?.error);

  await signIn('admin@example.com', process.env.ADMIN_PASSWORD || 'demo-admin-2026');
  const verified = await POST(`/admin/doctors/${regId}/verify`, { onRegister: true, sameName: true, identity: 'video' });
  check('POST /admin/doctors/:id/verify', verified.status === 200 && verified.json?.data?.bookable === true, verified.json?.error);
  await signIn('ayesha@example.com');
  const placed = await ranked();
  check('  and then they are ranked and can be booked', placed?.bookable === true && placed.reasons?.length > 0);
  await signIn('admin@example.com', process.env.ADMIN_PASSWORD || 'demo-admin-2026');
  check('POST /admin/doctors/:id/reject',
    (await POST(`/admin/doctors/${regId}/reject`, { note: '__audit__ not a real clinician' })).status === 200);
  await signIn('ayesha@example.com');
  check('  takes them off the list again', !(await ranked()));

  // the clinician this audit signs in as; the top recommendation is
  // whoever has the emptiest list today, which is not always her
  const docId = (rec.json.data.find((d) => d.name === 'Dr. Lena Ortiz') ?? rec.json.data[0]).id;
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const slots = await GET(`/doctors/${docId}/slots?date=${tomorrow}`);
  check('GET /doctors/:id/slots', slots.json?.data?.times?.length > 0, `${slots.json?.data?.times?.length} free`);

  const appts = await GET('/appointments');
  check('GET /appointments', Array.isArray(appts.json?.data), `${appts.json?.data?.length} items`);

  const freeTime = slots.json.data.times.at(-1);
  const paid = await POST('/appointments/paid', {
    doctorId: docId, date: tomorrow, time: freeTime, reason: '__audit__', method: 'card',
  });
  check('POST /appointments/paid', paid.status === 201 && paid.json?.data?.payment?.reference,
    paid.json?.data?.payment?.reference);
  check('  confirmed, not queued', paid.json?.data?.status === 'accepted');
  check('  fee came from the clinician',
    paid.json?.data?.payment?.feeBdt === rec.json.data[0].feeBdt, `৳${paid.json?.data?.payment?.feeBdt}`);
  await signIn('lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026');
  check('  shows in the clinician diary',
    (await GET(`/doctors/${docId}/appointments`)).json.data
      .some((a) => a.payment?.reference === paid.json.data.payment.reference));
  await signIn('ayesha@example.com');

  /* --------------------------------------- reschedule & cancel (F11) */
  const day = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const p2 = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  };
  const moveA = day(5);
  const moveB = day(11);
  const freeA = (await GET(`/doctors/${docId}/slots?date=${moveA}`)).json.data.times;
  const toMove = await POST('/appointments', {
    doctorId: docId, date: moveA, time: freeA[0], reason: '__audit__ move me',
  });
  check('booked something to move', toMove.status === 201, `${moveA} ${freeA[0]}`);

  const freeB = (await GET(`/doctors/${docId}/slots?date=${moveB}`)).json.data.times;
  const moved = await PATCH(`/appointments/${toMove.json.data.id}/reschedule`, {
    date: moveB, time: freeB[0], reason: 'Audit probe move',
  });
  check('PATCH /appointments/:id/reschedule',
    moved.status === 200 && moved.json?.data?.date === moveB,
    `${moved.json?.data?.date} ${moved.json?.data?.time} (move ${moved.json?.data?.moves})`);
  check('  the old slot goes back on offer',
    (await GET(`/doctors/${docId}/slots?date=${moveA}`)).json.data.times.includes(freeA[0]));
  check('  the move is on the record, with its reason',
    (await GET(`/appointments/${toMove.json.data.id}/changes`)).json.data[0]?.reason === 'Audit probe move');
  check('  moving it nowhere is refused',
    (await PATCH(`/appointments/${toMove.json.data.id}/reschedule`,
      { date: moveB, time: freeB[0] })).status === 400);

  check('GET /cancel-reasons', (await GET('/cancel-reasons?side=mother')).json?.data?.length > 0);
  const withReason = await DEL(`/appointments/${toMove.json.data.id}`,
    { reason: 'cost', note: '__audit__ too expensive' });
  check('DELETE /appointments/:id records a reason',
    withReason.status === 200 && withReason.json?.data?.cancellation?.reason === 'cost',
    withReason.json?.data?.cancellation?.reasonLabel);
  check('  and refuses a reason not on the list',
    (await DEL(`/appointments/${paid.json.data.id}`, { reason: '__nope__' })).status === 400);

  /* --------------------------------- ending the care relationship */
  const endDoc = '6';
  const endDay = day(6);
  const freeC = (await GET(`/doctors/${endDoc}/slots?date=${endDay}`)).json.data.times;
  await POST('/appointments', {
    doctorId: endDoc, date: endDay, time: freeC[0], reason: '__audit__ ending test',
  });
  const endReasons = await GET('/care-endings/reasons?side=doctor');
  check('GET /care-endings/reasons',
    endReasons.json?.data?.options?.length > 0 && endReasons.json.data.noteRequired === true,
    `${endReasons.json?.data?.options?.length} reasons, note required for clinicians`);

  const ended = await POST(`/care-endings/${endDoc}`, {
    reason: 'communication', note: '__audit__ replies took days',
  });
  check('POST /care-endings/:doctorId',
    ended.status === 201 && ended.json?.data?.endedBy === 'mother',
    `${ended.json?.data?.reasonLabel} · ${ended.json?.data?.cancelledAppointments} cancelled`);
  check('  it cancels what was still ahead', ended.json?.data?.cancelledAppointments >= 1);
  check('  ending it twice is a 409',
    (await POST(`/care-endings/${endDoc}`, { reason: 'cost' })).status === 409);
  check('  they leave her care team',
    !(await GET('/care-team')).json.data.some((d) => d.doctorId === endDoc));
  check('GET /care-endings', (await GET('/care-endings')).json?.data?.length >= 1);

  /*
   * Her clinician's side of it, with a mother made for this. Ending it with
   * Ayesha cancelled her visits to Dr. Lena, the seeded one included, and left
   * the messages and the cancellation below with nothing to work on.
   */
  const probe = { email: '__audit__mother@example.invalid', password: 'audit-password-2026' };
  const joined = await POST('/auth/register', {
    ...probe, name: 'Audit Mother', stage: 'planning', acceptedTerms: '2026-09',
  });
  const probeId = joined.json?.data?.user?.id;
  const bookLena = async (ahead) => {
    const free = (await GET(`/doctors/${docId}/slots?date=${day(ahead)}`)).json.data.times;
    return (await POST('/appointments', { doctorId: docId, date: day(ahead), time: free[0], reason: '__audit__ probe' })).status;
  };
  check('  a second mother books and leaves',
    joined.status === 201 && await bookLena(8) === 201
      && (await POST(`/care-endings/${docId}`, { reason: 'cost', note: '__audit__ too far' })).status === 201);

  /* her name, email and phone, corrected from the profile */
  const info = async (body) => PATCH('/account/contact', body);
  check('GET /account/contact', (await GET('/account/contact')).json?.data?.email === probe.email);
  check('PATCH /account/contact needs no password for a name and a phone',
    (await info({ name: 'Audit Mother Two', phone: '০১৭০০০০০০০২' })).json?.data?.phone === '01700000002');
  check('  refuses a number that is not one, naming the field',
    (await info({ phone: '12' })).json?.field === 'phone' && (await info({ name: '' })).json?.field === 'name');
  const newEmail = '__audit__moved@example.invalid';
  check('  a new email needs the password',
    (await info({ email: newEmail })).json?.field === 'password'
      && (await info({ email: newEmail, password: 'not-hers-2026' })).json?.field === 'password');
  check('  and must not belong to another account',
    (await info({ email: 'Ayesha@example.com', password: probe.password })).json?.field === 'email');
  check('  none of which changed it', (await GET('/account/contact')).json?.data?.email === probe.email);
  check('  with the password it changes',
    (await info({ email: newEmail, password: probe.password })).json?.data?.email === newEmail);
  const old = await POST('/auth/login', probe);
  probe.email = newEmail;
  check('  the new one signs in and the old one does not', old.status === 401 && Boolean(await signIn(probe.email, probe.password)));

  await signIn('lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026');
  check('  a clinician changes theirs on the licence record', (await GET('/account/contact')).status === 403);
  const doctorView = await GET(`/doctors/${docId}/care-endings`);
  check('GET /doctors/:id/care-endings counts the reasons',
    doctorView.json?.data?.leftByPatients >= 1 && doctorView.json.data.topReasons.length >= 1
      && doctorView.json.data.endings.some((e) => e.userId === probeId),
    doctorView.json?.data?.topReasons?.map((r) => `${r.label} x${r.count}`).join(', '));
  check('  and only the clinician\'s own', (await GET(`/doctors/${endDoc}/care-endings`)).status === 403);

  // a visit already held: no route can make one in the past, and without it
  // she would drop off the caseload when the care ends
  await require('../config/db').run(
    `INSERT INTO appointments (user_id, doctor_id, date, time, reason, status)
     VALUES ($1, $2, CURRENT_DATE - 30, '10:00 AM', '__audit__ held', 'completed')`, [probeId, docId],
  );
  await signIn(probe.email, probe.password);
  check('  she books again', await bookLena(9) === 201);
  await signIn('lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026');
  check('  a clinician ending it must write a reason',
    (await POST(`/doctors/${docId}/care-endings/${probeId}`, { reason: 'capacity', note: 'no' })).status === 400);
  check('  and then it is accepted',
    (await POST(`/doctors/${docId}/care-endings/${probeId}`,
      { reason: 'wrong-specialty', note: '__audit__ referred on to fetal medicine' })).status === 201);
  await signIn('ayesha@example.com');

  const backDay = day(13);
  const freeD = (await GET(`/doctors/${endDoc}/slots?date=${backDay}`)).json.data.times;
  await POST('/appointments', {
    doctorId: endDoc, date: backDay, time: freeD[0], reason: '__audit__ back again',
  });
  check('  booking again resumes the pairing',
    (await GET('/care-team')).json.data.some((d) => d.doctorId === endDoc));
  check('  and the ending stays on her record',
    (await GET('/care-endings')).json.data.some((e) => e.doctorId === endDoc && e.active === false));

  check('DELETE /appointments/:id', (await DEL(`/appointments/${paid.json.data.id}`, { reason: 'other' })).status === 200);

  /* -------------------------------------------------------- feedback */
  console.log('\n  --- feedback ---');
  check('POST /feedback',
    (await POST('/feedback', { kind: 'idea', message: '__audit__ a dark theme please' })).status === 201);
  check('  an unknown kind is a 400',
    (await POST('/feedback', { kind: 'rant', message: '__audit__ long enough' })).status === 400);
  check('  a blank message is a 400',
    (await POST('/feedback', { kind: 'idea', message: '   ' })).status === 400);
  check('  a mother cannot read the admin list', (await GET('/admin/feedback')).status === 403);

  /* ------------------------------------------------------- messaging */
  console.log('\n  --- messaging ---');
  const team = await GET('/care-team');
  check('GET /care-team', team.json?.data?.length > 0, `${team.json?.data?.length} clinicians`);
  const profileTeam = await GET('/me/care-team');
  check('  her profile lists the same clinicians',
    JSON.stringify((profileTeam.json?.data ?? []).map((d) => d.id).sort())
      === JSON.stringify(team.json.data.map((d) => d.doctorId).sort()));
  const threads = await GET('/messages');
  check('GET /messages', Array.isArray(threads.json?.data), `${threads.json?.data?.length} threads`);
  const msgDoc = (team.json.data.find((d) => d.doctorName === 'Dr. Lena Ortiz') ?? team.json.data[0]).doctorId;
  const sent = await POST('/messages', { doctorId: msgDoc, body: '__audit__ ping' });
  check('POST /messages', sent.status === 201 && sent.json?.data?.id);
  const thread = await GET(`/messages/${msgDoc}`);
  check('  lands in the thread', thread.json.data.some((m) => m.body === '__audit__ ping'));
  await signIn('lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026');
  const docThreads = await GET(`/doctors/${msgDoc}/threads`);
  check('GET /doctors/:id/threads sees it from the other side',
    Array.isArray(docThreads.json?.data) && docThreads.json.data.length > 0);
  check('POST /doctors/:id/messages',
    (await POST(`/doctors/${msgDoc}/messages`, { patientId: '1', body: '__audit__ pong' })).status === 201);
  await signIn('ayesha@example.com');

  /* ------------------------------------------------------- community */
  console.log('\n  --- community ---');
  const posts = await GET('/community/posts');
  check('GET /community/posts', posts.json?.data?.length > 0,
    `${posts.json?.data?.length} of ${posts.json?.meta?.total}`);
  const post = await POST('/community/posts', { topic: 'General', title: '__audit__', body: 'Audit probe post.' });
  check('POST /community/posts', post.status === 201 && post.json?.data?.id);
  const postId = post.json?.data?.id;
  check('POST comment', (await POST(`/community/posts/${postId}/comments`, { body: '__audit__ reply' })).status === 201);
  const hearted = await POST(`/community/posts/${postId}/heart`, { delta: 1 });
  check('POST heart increments', hearted.json?.data?.hearts >= 1, `${hearted.json?.data?.hearts} hearts`);

  // an uploaded image must come back as an image, not as bytes the browser
  // has to guess at — this said nothing at all until it was fixed
  const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8Dwn4GBgYGJAQiGAgMAKCcCAtCVJAoAAAAASUVORK5CYII=';
  const withImage = await POST('/community/posts', { topic: 'General', title: '__audit__ image', image: PIXEL });
  check('POST a post with an image', withImage.status === 201 && Boolean(withImage.json?.data?.image),
    withImage.json?.data?.image);
  const shot = await authed(`${ORIGIN}${withImage.json.data.image}`);
  const shotBytes = Buffer.from(await shot.arrayBuffer());
  check('  served back with a declared type',
    shot.status === 200
      && shot.headers.get('content-type') === 'image/png'
      && shot.headers.get('x-content-type-options') === 'nosniff',
    `${shot.headers.get('content-type')} · ${shotBytes.length} bytes`);
  check('  and they are the bytes that went in',
    shotBytes.subarray(0, 4).toString('hex') === '89504e47');
  check('  image paths cannot escape the upload directory',
    (await authed(`${ORIGIN}/api/community/images/..%2F..%2Fpackage.json`)).status === 404);

  /* ------------------------------------------------- reporting (F18) */
  console.log('\n  --- reporting & moderation ---');
  const reasons = posts.json?.meta?.reasons ?? [];
  check('the board offers report reasons', reasons.some((r) => r.key === 'medical-misinformation'),
    `${reasons.length} reasons`);

  const filed = await POST(`/community/posts/${postId}/report`, {
    reason: 'medical-misinformation', detail: '__audit__ probe report',
  });
  check('POST /community/posts/:id/report', filed.status === 201 && filed.json?.data?.state === 'open');
  check('  the same person cannot report twice',
    (await POST(`/community/posts/${postId}/report`, { reason: 'spam' })).status === 409);
  check('  an unknown reason is refused',
    (await POST(`/community/posts/${postId}/report`, { reason: '__nope__' })).status === 400);
  check('  reporting something that does not exist 404s',
    (await POST('/community/posts/999999/report', { reason: 'spam' })).status === 404);
  check('  the board now says she reported it',
    (await GET('/community/posts?limit=50')).json.data.find((x) => x.id === postId)?.reported === true);

  await signIn('lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026');
  check('  a clinician cannot open the queue', (await GET('/moderation/reports')).status === 403);
  await signIn('admin@example.com', process.env.ADMIN_PASSWORD || 'demo-admin-2026');
  const queue = await GET('/moderation/reports');
  const group = queue.json?.data?.find((g) => g.postId === postId);
  check('GET /moderation/reports', queue.status === 200 && Boolean(group),
    `${queue.json?.meta?.open} open, ${queue.json?.meta?.urgent} urgent`);
  check('  unsafe medical advice sorts as urgent', group?.urgent === true, `weight ${group?.weight}`);
  check('  the content travels with the report', group?.content?.title === '__audit__');

  const upheld = await POST(`/moderation/posts/${postId}/resolve`, {
    action: 'uphold', note: '__audit__ decision',
  });
  check('POST /moderation/:target/:id/resolve', upheld.status === 200 && upheld.json?.data?.action === 'uphold',
    `${upheld.json?.data?.reportsClosed} report(s) closed`);
  check('  a removed post leaves the public board',
    !(await GET('/community/posts?limit=50')).json.data.some((x) => x.id === postId));
  check('  and stops taking replies',
    (await POST(`/community/posts/${postId}/comments`, { body: 'still here?' })).status === 400);
  check('  dismissing puts it back', (await POST(`/moderation/posts/${postId}/resolve`,
    { action: 'dismiss', note: '__audit__ reversed' })).status === 200);
  check('  it is on the board again',
    (await GET('/community/posts?limit=50')).json.data.some((x) => x.id === postId));
  check('  a bad decision is refused',
    (await POST(`/moderation/posts/${postId}/resolve`, { action: 'incinerate' })).status === 400);
  check('GET /moderation/count', Number.isFinite((await GET('/moderation/count')).json?.data?.open));

  /* ---------------------------------------------- hidden ratings */
  console.log('\n  --- hidden ratings ---');
  await signIn('ayesha@example.com');
  const rateable = (await GET('/care-team')).json?.data ?? [];
  const ratedDoctor = rateable[0]?.doctorId;
  const rateForm = await GET(`/conduct/${ratedDoctor}`);
  check('GET /conduct/:personId', rateForm.status === 200 && rateForm.json?.data?.mayRate === true,
    rateForm.json?.data?.concerns?.join(', '));
  const rated = await POST(`/conduct/${ratedDoctor}`, { stars: 1, concerns: ['disrespectful'], comment: '__audit__ rating' });
  check('POST /conduct/:personId', rated.status === 201);
  check('  six stars are refused', (await POST(`/conduct/${ratedDoctor}`, { stars: 6 })).status === 400);
  check('  a concern only a doctor may raise is refused',
    (await POST(`/conduct/${ratedDoctor}`, { stars: 3, concerns: ['misuse'] })).status === 400);
  check('  somebody she has never met is refused',
    (await POST('/conduct/999999', { stars: 1 })).status === 400);
  check('  a mother cannot read ratings', (await GET('/admin/conduct')).status === 403);
  await signIn('lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026');
  check('  nor can the doctor who was rated', (await GET('/admin/conduct')).status === 403);
  check('  and her own form says nothing about it',
    !JSON.stringify((await GET('/conduct/1')).json).includes('__audit__'));
  await signIn('admin@example.com', process.env.ADMIN_PASSWORD || 'demo-admin-2026');
  const conduct = await GET('/admin/conduct');
  const mineRated = conduct.json?.data?.ratings?.find((r) => r.id === rated.json?.data?.id);
  check('GET /admin/conduct', mineRated?.violation === true && mineRated?.about === rateable[0]?.doctorName,
    `${conduct.json?.meta?.open} to review`);
  check('  with an average for each person', conduct.json?.data?.people?.some((p) => p.role === 'doctor'));
  check('POST /admin/conduct/:id/review',
    (await POST(`/admin/conduct/${rated.json?.data?.id}/review`, { note: '__audit__' })).status === 204);

  /* ------------------------------------------------ the admin page */
  console.log('\n  --- admin page ---');
  const ADMIN_READS = ['/admin/waiting', '/admin/users',
    ...['overview', 'revenue', 'behaviour', 'visits', 'system'].map((s) => `/admin/stats/${s}?range=30d`)];
  for (const path of ADMIN_READS) check(`GET ${path}`, (await GET(path)).status === 200);
  check('  an unknown section 404s', (await GET('/admin/stats/nope')).status === 404);
  const people = (await GET('/admin/users?q=ayesha@example.com&demo=1')).json?.data;
  const accountId = people?.users?.[0]?.id;
  check('  the list can be searched', people?.users?.some((u) => u.email === 'ayesha@example.com') && Boolean(accountId), `${people?.users?.length} found`);
  check('GET /admin/users/:id', (await GET(`/admin/users/${accountId}`)).status === 200);
  check('  suspending needs a reason', (await POST(`/admin/users/${accountId}/suspend`, { reason: '' })).status === 400);
  for (const [who, email, password] of [['mother', 'ayesha@example.com'], ['clinician', 'lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026']]) {
    await signIn(email, password);
    const refused = await Promise.all([
      ...[...ADMIN_READS, `/admin/users/${accountId}`].map((p) => GET(p)),
      ...[`/admin/users/${accountId}/suspend`, `/admin/users/${accountId}/restore`, `/admin/users/${accountId}/signout`, '/admin/test-email']
        .map((p) => POST(p, { reason: 'an audit of access' })),
    ]);
    check(`  a ${who} is refused all of it`, refused.every((r) => r.status === 403), refused.map((r) => r.status).join(' '));
  }
  await signIn('ayesha@example.com');

  /* --------------------- the four life stages, each its own account */
  console.log('\n  --- life stages ---');

  const STAGE_LOGINS = [
    ['amena@stage.demo', 'planning'],
    ['nabila@stage.demo', 'new-mother'],
    ['orpa@stage.demo', 'parent'],
  ];

  const schedules = new Map();
  for (const [email, stage] of STAGE_LOGINS) {
    const who = await signIn(email);
    if (!who) { check(`  ${stage}: sign in`, false, `${email} — run npm run db:passwords`); continue; }

    const vax = await GET('/vaccinations');
    const child = await GET('/child');
    schedules.set(email, (vax.json?.data ?? []).map((v) => v.id).join(','));
    const wantsChild = stage === 'new-mother' || stage === 'parent';

    check(`  ${who.name} signs in as ${stage}`,
      who.stage === stage
        && Array.isArray(vax.json?.data)
        && (!wantsChild || Boolean(child.json?.data?.child)),
      `${vax.json?.data?.length} vaccinations`
        + (child.json?.data?.child ? `, child ${child.json.data.child.name}` : ''));
  }

  const lists = [...schedules.values()].filter(Boolean);
  check('  no two accounts share a vaccination schedule',
    new Set(lists).size === lists.length, `${lists.length} distinct schedules`);

  /* the child's own daily check-in, as the parent */
  await signIn('orpa@stage.demo');
  const childLog = await GET('/child/log');
  check('GET /child/log', childLog.status === 200 && Boolean(childLog.json?.data?.child),
    `${childLog.json?.data?.child?.name}, ${childLog.json?.data?.history?.length} days logged`);
  const wasNappies = childLog.json?.data?.today?.wetNappies ?? null;
  const patched = await PATCH('/child/log', { feeds: 5 });
  check('PATCH /child/log writes one field', patched.json?.data?.today?.feeds === 5);
  check('  without blanking the rest of the day',
    (patched.json?.data?.today?.wetNappies ?? null) === wasNappies,
    `nappies still ${patched.json?.data?.today?.wetNappies}`);
  check('  and refuses a mood it does not know',
    (await PATCH('/child/log', { mood: '__nope__' })).status === 400);

  await signIn('amena@stage.demo');
  check('  a mother with no child gets 404 from /child/log, not a crash',
    (await GET('/child/log')).status === 404);

  /* back to the account the rest of this run assumes */
  await signIn('ayesha@example.com');

  /* ---------------------------- the dashboard follows her stage */
  console.log('\n  --- life stage ---');
  const startStage = (await GET('/me')).json?.data?.user?.stage;
  check('GET /me carries her life stage', ['pregnant', 'planning', 'new-mother', 'parent', 'general'].includes(startStage), startStage);

  /*
   * The dashboard hero is chosen from this value, so what matters is that
   * every stage is served the data its hero needs. A planning user has no
   * pregnancy, and used to be shown a 40-week countdown anyway.
   */
  for (const stage of ['planning', 'new-mother', 'parent', 'pregnant']) {
    await PATCH('/me', { stage });
    const me = await GET('/me');
    const child = await GET('/child');
    const vax = await GET('/vaccinations');
    const ok = me.json?.data?.user?.stage === stage
      && (stage !== 'pregnant' || Boolean(me.json?.data?.pregnancy))
      && Array.isArray(vax.json?.data);
    check(`  ${stage}: the hero has what it needs`, ok,
      stage === 'pregnant'
        ? `week ${me.json?.data?.pregnancy?.week}, due ${me.json?.data?.pregnancy?.eddPretty}`
        : `child ${child.json?.data?.child?.agePretty ?? 'none'}, ${vax.json?.data?.length} vaccinations`);
  }
  await PATCH('/me', { stage: startStage });

  /* ------------------------------------------------ language (F13) */
  console.log('\n  --- language ---');
  const startingLang = (await GET('/me/language')).json?.data?.language;
  check('GET /me/language', ['en', 'bn'].includes(startingLang), startingLang);
  check('PATCH /me/language',
    (await PATCH('/me/language', { language: 'bn' })).json?.data?.language === 'bn');
  check('  refuses a language it has no words for',
    (await PATCH('/me/language', { language: 'fr' })).status === 400);

  const bnRisk = await GET('/risk');
  check('  her assessment comes back in Bangla',
    /[ঀ-৿]/.test(bnRisk.json?.data?.rules?.label ?? ''),
    bnRisk.json?.data?.rules?.label);
  check('  including every factor the score is built from',
    (bnRisk.json?.data?.rules?.factors ?? []).every((f) => /[ঀ-৿]/.test(f.name)),
    bnRisk.json?.data?.rules?.factors?.[1]?.detail);
  check('  but the numbers and units are untouched',
    /mmHg/.test(bnRisk.json?.data?.rules?.factors?.[1]?.detail ?? ''));

  const enRisk = await GET('/risk?lang=en');
  check('  ?lang= overrides the stored preference', enRisk.json?.data?.rules?.label === 'Low Risk',
    enRisk.json?.data?.rules?.label);
  check('  and the score is identical in both languages',
    enRisk.json.data.rules.score === bnRisk.json.data.rules.score,
    `${enRisk.json.data.rules.score} either way`);
  // put her back the way the audit found her
  await PATCH('/me/language', { language: startingLang });

  /* --------------------------------------- risk: rules + model (F13) */
  console.log('\n  --- risk assessment ---');
  const risk = await GET('/risk');
  check('GET /risk', risk.status === 200 && Boolean(risk.json?.data?.rules),
    `rules say ${risk.json?.data?.rules?.label} (${risk.json?.data?.rules?.score}/100)`);
  check('  the rules explain themselves',
    (risk.json?.data?.rules?.factors ?? []).every((f) => f.name && f.detail),
    `${risk.json?.data?.rules?.factors?.length} factors`);

  const card = risk.json?.data?.card;
  check('  the card says how much, what to do, and from what',
    Boolean(card?.people?.[0]?.label && card.people[0].action.label) && card.topics.length > 0
      && card.topics.every((x) => x.title && x.status && x.items.length > 0),
    `${card?.people?.[0]?.label}: ${card?.people?.[0]?.action?.label} · ${card?.topics?.length} topics`);
  check('  she is not sent the trained model', risk.json?.data?.model === null);
  const modelCard = await GET('/risk/model');
  check('GET /risk/model publishes the honest score',
    modelCard.status === 200
      && modelCard.json.data.cv_f1_macro_mean < modelCard.json.data.cv_f1_macro_if_duplicates_kept,
    `honest ${modelCard.json?.data?.cv_f1_macro_mean} vs leaked ${modelCard.json?.data?.cv_f1_macro_if_duplicates_kept}`);
  const sim = await POST('/risk/simulate',
    { systolic: 150, diastolic: 100, sugar: 220, tempC: 38.2, heartBpm: 96 });
  check('POST /risk/simulate judges other numbers',
    sim.status === 200 && sim.json?.data?.rules?.level === 'high', `rules ${sim.json?.data?.rules?.label}`);
  // the caseload is the clinician's to read; this ran as the mother and
  // crashed on the 403 it got, taking every section after it down too
  await signIn('lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026');
  const caseload = (await GET('/patients')).json?.data ?? [];
  check('GET /patients/:id/risk', caseload.length > 0
    && (await GET(`/patients/${caseload[0].id}/risk`)).status === 200, `${caseload.length} patients`);
  const expecting = caseload.find((p) => p.stage === 'pregnant');
  const second = expecting && (await GET(`/patients/${expecting.id}/risk`)).json?.data?.model;
  check('  with the trained model as a second opinion', Boolean(second?.available || second?.missing || second?.refused),
    second?.available ? `${second.label}` : `not asked: ${second?.missing ?? second?.field}`);
  check('  404s on someone who is not a patient', (await GET('/patients/99999/risk')).status === 404);
  await signIn('ayesha@example.com');

  /* ------------------------------------------------- care plan (F14) */
  console.log('\n  --- care plan ---');
  const plan = await GET('/guidance');
  check('GET /guidance', plan.status === 200 && Boolean(plan.json?.data),
    `${plan.json?.data?.nutrition?.length} nutrition · ${plan.json?.data?.exercise?.length} movement · ${plan.json?.data?.lifestyle?.length} lifestyle`);
  const all = [...(plan.json?.data?.nutrition ?? []), ...(plan.json?.data?.exercise ?? []),
    ...(plan.json?.data?.lifestyle ?? [])];
  check('  every line says which reading produced it', all.length > 0 && all.every((i) => i.why),
    all[0]?.why?.slice(0, 46));
  check('  it names what it was built from', (plan.json?.data?.basis ?? []).length > 0,
    plan.json?.data?.basis?.join(' · ').slice(0, 60));
  check('  targets are targets, and hydration is the measured one',
    plan.json?.data?.targets?.length > 0 && 'targetLitres' in (plan.json?.data?.hydration ?? {}),
    `${plan.json?.data?.targets?.length} targets`);
  await signIn('lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026');
  const planCaseload = (await GET('/patients')).json?.data ?? [];
  const patientPlan = planCaseload.length ? await GET(`/patients/${planCaseload[0].id}/guidance`) : { status: 0 };
  check('GET /patients/:id/guidance', patientPlan.status === 200 && Boolean(patientPlan.json?.data));
  check('  404s on someone who is not a patient',
    (await GET('/patients/99999/guidance')).status === 404);
  await signIn('ayesha@example.com');

  /* --------------------------------------------------------- child */
  console.log('\n  --- child & vaccinations ---');
  const child = await GET('/child');
  check('GET /child', filled(child.json?.data), child.json?.data?.child?.name ?? 'no child on account');
  if (child.json?.data) {
    const ms = child.json.data.milestones;
    const before = ms[0].achieved;
    const toggled = await PATCH(`/child/milestones/${ms[0].id}`);
    check('PATCH /child/milestones/:id flips', toggled.json?.data?.[0]?.achieved === !before,
      `${before} → ${toggled.json?.data?.[0]?.achieved}`);
    await PATCH(`/child/milestones/${ms[0].id}`);   // put it back
    check('  and flips back', (await GET('/child')).json.data.milestones[0].achieved === before);
    check('POST /child/growth',
      (await POST('/child/growth', { date: '2019-01-02', weightKg: 8.1, heightCm: 70 })).status === 201);
  }
  const vax = await GET('/vaccinations');
  check('GET /vaccinations', vax.json?.data?.length > 0,
    `${vax.json?.data?.length} rows, ${vax.json?.meta?.done} done`);

  /* ------------------------------------------------------ documents */
  console.log('\n  --- documents ---');
  const docsList = await GET('/documents');
  check('GET /documents', Array.isArray(docsList.json?.data), `${docsList.json?.data?.length} files`);
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const madeDoc = await POST('/documents', {
    kind: 'report', title: '__audit__', dataUrl: tinyPng, originalName: 'audit.png',
  });
  check('POST /documents', madeDoc.status === 201 && madeDoc.json?.data?.id, madeDoc.json?.data?.title);
  if (madeDoc.json?.data?.id) {
    const fileRes = await authed(`${BASE}/documents/${madeDoc.json.data.id}/file`);
    check('GET /documents/:id/file serves the bytes', fileRes.ok, `${fileRes.headers.get('content-type')}`);
    check('DELETE /documents/:id', (await DEL(`/documents/${madeDoc.json.data.id}`)).status === 204);
  }

  /* ------------------------------------------------------------ SOS */
  console.log('\n  --- SOS & guardians ---');
  const sos = await GET('/sos');
  check('GET /sos', filled(sos.json?.data), `${sos.json?.data?.contacts?.length} guardians`);
  const guardians = await GET('/guardians');
  check('GET /guardians', guardians.json?.data?.length > 0);
  const madeG = await POST('/guardians', { name: '__audit__', relation: 'Test', phone: '01700000000' });
  check('POST /guardians', madeG.status === 201 && madeG.json?.data?.token?.length > 10);
  const gToken = madeG.json?.data?.token;

  const gDash = await GET(`/guardian/${gToken}`);
  check('GET /guardian/:token (companion app)', filled(gDash.json?.data?.overview),
    `week ${gDash.json?.data?.overview?.week}, ${gDash.json?.data?.insight?.length} insights`);
  check('GET /guardian/:token/vitals', (await GET(`/guardian/${gToken}/vitals`)).json?.data?.length > 0);
  check('GET /guardian/:token/alert', (await GET(`/guardian/${gToken}/alert`)).status === 200);
  check('  a bad token is a flat 404', (await GET('/guardian/definitelynotarealtoken')).status === 404);
  const gCode = (await POST(`/guardians/${madeG.json.data.id}/code`, {})).json?.data?.code;
  check('POST /guardians/:id/code', /^\d{8}$/.test(gCode ?? ''));
  const reCode = (await POST(`/guardians/${madeG.json.data.id}/revoke`, {})).json?.data;
  check('POST /guardians/:id/revoke ends the old token', reCode?.token !== gToken && (await GET(`/guardian/${gToken}/alert`)).status === 404);
  const again2 = (await POST(`/guardians/${madeG.json.data.id}/code`, {})).json?.data?.code;
  check('POST /guardian/pair', (await POST('/guardian/pair', { code: again2 })).json?.data?.token === reCode?.token);
  check('  and a wrong code is a 404', (await POST('/guardian/pair', { code: gCode })).status === 404);
  check('DELETE /guardians/:id', (await DEL(`/guardians/${madeG.json.data.id}`)).status === 204);

  const num = await PATCH('/sos/emergency-number', { number: '999' });
  check('PATCH /sos/emergency-number', num.json?.data?.emergencyNumber === '999');
  check('  and refuses a bad one', (await PATCH('/sos/emergency-number', { number: 'javascript:x' })).status === 400);

  const alert = await POST('/sos', { lat: 23.78, lng: 90.41, accuracy: 9 });
  check('POST /sos raises and fans out', alert.status === 201 && alert.json?.data?.notifications?.length > 0,
    `${alert.json?.data?.reached} reached, ${alert.json?.data?.notifications?.length} notified`);
  check('PATCH /sos/:id/location', (await PATCH(`/sos/${alert.json.data.id}/location`, { lat: 23.79, lng: 90.4 })).json?.data?.location?.lat === 23.79);
  check('POST /sos/:id/close', (await POST(`/sos/${alert.json.data.id}/close`, { status: 'cancelled' })).json?.data?.status === 'cancelled');

  /* -------------------------------------------------------- clinician */
  console.log('\n  --- clinician portal ---');
  await signIn('lena.ortiz@demo.maternalcare.app', 'demo-clinician-2026');
  const patients = await GET('/patients');
  check('GET /patients', patients.json?.data?.length > 0, `${patients.json?.data?.length} on the caseload`);
  const pid = patients.json.data[0].id;
  check('GET /patients/:id', filled((await GET(`/patients/${pid}`)).json?.data));
  check('GET /patients/:id/symptoms', Array.isArray((await GET(`/patients/${pid}/symptoms`)).json?.data));
  const pRem = await GET(`/patients/${pid}/reminders`);
  check('GET /patients/:id/reminders',
    Array.isArray(pRem.json?.data) && typeof pRem.json?.canAssign === 'boolean',
    pRem.json?.canAssign ? 'may assign' : `blocked: ${pRem.json?.reason}`);
  check('  shows only clinician-assigned care',
    (pRem.json?.data ?? []).every((r) => r.assignedBy));

  /* ---------------------------------------- assigning care to a patient */
  console.log('\n  --- assigning care ---');
  const soon = () => new Date(Date.now() + 864e5).toISOString();
  const ayeshaId = String(primary.id);
  const assignTo = (id, body) => POST(`/patients/${id}/reminders`, { at: soon(), ...body });

  // the care-ending block above ended Lena's care of the probe mother
  const endedView = await GET(`/patients/${probeId}/reminders`);
  check('  after care has ended her record is closed, and she cannot assign',
    endedView.status === 404 && (await GET(`/patients/${probeId}`)).status === 404
      && (await GET(`/patients/${probeId}/documents`)).status === 404
      && (await assignTo(probeId, { title: '__audit__ after ending', kind: 'test' })).status === 404);

  const requestedOnly = [];
  for (const p of patients.json.data) {
    const v = await GET(`/patients/${p.id}/reminders`);
    if (v.json?.canAssign === false && /accept/i.test(v.json?.reason ?? '')) requestedOnly.push(p.id);
  }
  if (requestedOnly.length) {
    check('  a request not yet accepted cannot be assigned to',
      (await assignTo(requestedOnly[0], { title: '__audit__ unaccepted', kind: 'test' })).status === 403);
  }
  check('  a patient not on her list is a 404',
    (await assignTo('999999', { title: '__audit__ stranger', kind: 'test' })).status === 404);

  check('  Ayesha (accepted care) may be assigned to',
    (await GET(`/patients/${ayeshaId}/reminders`)).json?.canAssign === true);
  const madeKinds = [];
  for (const kind of ['doctor', 'test', 'medicine', 'exercise', 'vaccination']) {
    const made = await assignTo(ayeshaId, {
      title: `__audit__ assigned ${kind}`, kind, repeat: kind === 'medicine' ? 'daily' : 'once',
      // a name in the body is ignored — the server signs it as the clinician
      assignedBy: 'Dr. Somebody Else',
    });
    madeKinds.push(made.json?.data);
    check(`POST /patients/:id/reminders (${kind})`,
      made.status === 201 && made.json?.data?.kind === kind
        && made.json?.data?.assignedBy === 'Dr. Lena Ortiz' && made.json?.data?.mine === true,
      `${made.status} · from ${made.json?.data?.assignedBy}`);
  }
  check('  an unknown kind is a 400',
    (await assignTo(ayeshaId, { title: '__audit__ bad', kind: 'surgery' })).status === 400);
  check('  a one-off in the past is a 400',
    (await assignTo(ayeshaId, { title: '__audit__ past', kind: 'test', at: '2020-01-01T09:00:00Z' })).status === 400);
  check('  a blank title is a 400',
    (await assignTo(ayeshaId, { title: '   ', kind: 'test' })).status === 400);
  const listed = (await GET(`/patients/${ayeshaId}/reminders`)).json?.data ?? [];
  check('  all five appear on her list as hers',
    madeKinds.every((m) => m && listed.some((r) => r.id === m.id && r.mine)));

  const toWithdraw = madeKinds[0]?.id;
  check('DELETE /patients/:id/reminders/:reminderId',
    (await DEL(`/patients/${ayeshaId}/reminders/${toWithdraw}`)).status === 204);
  check('  twice is a 404', (await DEL(`/patients/${ayeshaId}/reminders/${toWithdraw}`)).status === 404);
  check('  a non-numeric id is a 404', (await DEL(`/patients/${ayeshaId}/reminders/abc`)).status === 404);
  check('GET /patients/:id/documents', Array.isArray((await GET(`/patients/${pid}/documents`)).json?.data));
  check('GET /doctors/:id/sos', Array.isArray((await GET(`/doctors/${docId}/sos`)).json?.data));
  check('  and nobody else\'s, known or not',
    (await GET('/doctors/2/sos')).status === 403 && (await GET('/doctors/99999/sos')).status === 403);

  // and from her side: what Lena assigned is Lena's to remove
  await signIn('ayesha@example.com');
  const herList = (await GET('/reminders')).json?.data ?? [];
  const fromLena = herList.find((r) => r.id === madeKinds[1]?.id);
  check('  she sees it, from Lena, locked', fromLena?.assignedBy === 'Dr. Lena Ortiz' && fromLena?.locked === true);
  check('  and cannot delete it herself', (await DEL(`/reminders/${madeKinds[1]?.id}`)).status === 403);
  check('  her own reminders are never locked',
    herList.filter((r) => !r.assignedBy).every((r) => r.locked === false));

  check('no response in this run carried a password hash', leaks.size === 0, [...leaks].join(', '));

  await sweep('after');

  /*
   * Every signIn() above opened a session and none closed it: forty runs of
   * this audit left forty "node" devices in a mother's "Where you're signed
   * in" list. Node's fetch identifies itself as exactly "node", so these are
   * safe to sweep by name — no browser ever sends that.
   */
  await POST('/auth/logout');
  await require('../config/db').run("DELETE FROM sessions WHERE user_agent = 'node'");


  // `db` used to be required inside the cleanup block, which is a function now
  const db = require('../config/db');
  console.log(`\n  ${pass} passed, ${fail} failed`);
  if (fail) console.log(`  failing: ${failures.join(', ')}`);
  console.log();
  await db.pool.end();
  process.exit(fail ? 1 : 0);
})().catch(async (err) => {
  /*
   * A check that throws — an endpoint answering a shape the audit did not
   * expect — used to end the run here with the probe rows and the sessions
   * it opened still in the database. Say what broke, then clean up anyway.
   */
  console.error(`\n  the audit stopped early: ${err.stack || err.message}\n`);
  try {
    await sweep('after');
    await require('../config/db').run("DELETE FROM sessions WHERE user_agent = 'node'");
    await require('../config/db').pool.end();
  } catch { /* the database is the thing that failed; nothing more to do */ }
  process.exit(1);
});
