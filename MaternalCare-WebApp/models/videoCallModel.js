/**
 * Video Call Model — a clinician calls, by video or audio; she answers.
 *
 * Only a clinician starts a call, and only with a patient they may already
 * assign care to: a visit they accepted, and care that neither side ended
 * (patientModel.assignability). She cannot start one at all — there is no
 * route for it — and her access token is minted only when she answers a call
 * addressed to her, for that call's room alone.
 *
 * Ringing is a row in the table with a short life. There is no scheduler:
 * every read first settles what has gone stale — a call not answered within
 * RING_SECONDS becomes 'missed', and an 'active' call left open past
 * MAX_ACTIVE_HOURS (both sides closed the app mid-call) becomes 'ended'.
 *
 * Around the call, both sides share what they write: each reads the other's
 * notes as they are typed, and there is a conversation tab for messages. What
 * is said is turned into text by each browser from its own microphone, so the
 * speaker is known; the sound itself is never stored here. The summary is
 * written from all of it (callSummary) and stays with the person it is for. It
 * does not wait for anyone to keep a screen open: shortly after the call ends
 * the server writes whichever of the two is missing, and a list of calls that
 * still finds one missing (the server was asleep) writes it then.
 * Calls from before notes were shared keep them private (notes_shared).
 *
 * The summary is part of a paid plan, the mother's (aiPlanModel.callAnalysis).
 * On Free nobody's words are turned into text and nobody's summary is written,
 * hers or the doctor's, also when she paid for the visit. Notes, messages and
 * pictures are the same for everyone, and either may write a summary by hand.
 *
 * Pictures go with the notes: a photo of a prescription, or the whiteboard
 * the two drew on. Each is filed as a document on her record (documentModel).
 */
const crypto = require('crypto');
const db = require('../config/db');
const livekit = require('../config/livekit');
const doctorModel = require('./doctorModel');
const patientModel = require('./patientModel');
const voiceModel = require('./voiceModel');
const callSummary = require('./callSummary');
const plans = require('./aiPlanModel');
const { identityOf } = require('./ai/privacy');
const { ageInYears } = require('./ai/record');
const { MIN_AGE } = require('../config/plans');
const documentModel = require('./documentModel');

const RING_SECONDS = 45;
const MAX_ACTIVE_HOURS = 4;
const MAX_NOTES = 20000;
const { MAX_SUMMARY } = callSummary;
const MAX_MESSAGE = 2000;
const MAX_LINE = 4000;
/** All the text of one call: hours of talk, and a stop to anything stuck in a loop. */
const MAX_TRANSCRIPT = 400_000;
/** The last words are still being turned into text when the call closes. */
const LATE_SPEECH_MIN = 10;
/** After hanging up: long enough for the last words, and for an open call summary to write its own. */
const AUTO_SUMMARY_MS = 40_000;
/** How far back a missing summary is still written without being asked for, and how many at once. */
const AUTO_SUMMARY_DAYS = 14;
const AUTO_SUMMARY_AT_ONCE = 3;
/** Pictures one call may hold, how large each may be, and how long a mistake can be taken back. */
const MAX_PICTURES = 40;
const MAX_PICTURE_BYTES = 2 * 1024 * 1024;
const REMOVE_HOURS = 24;
const PICTURE_KINDS = ['prescription', 'report', 'note'];
const LIVE = ['ringing', 'active'];
const KINDS = ['video', 'audio'];

class CallError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/* ------------------------------------------------------------- reading */

const SELECT = `
  SELECT c.*, d.name AS doctor_name, d.specialty AS doctor_specialty, d.user_id AS doctor_user_id,
         u.name AS mother_name, u.email AS mother_email, u.age AS mother_age, u.dob AS mother_dob,
         du.email AS doctor_email
    FROM video_calls c
    JOIN doctors d ON d.id = c.doctor_id
    JOIN users u ON u.id = c.mother_id
    LEFT JOIN users du ON du.id = d.user_id`;

/** A patient known to be under 18: nothing of hers goes to an AI. */
function isMinor(c) {
  const age = ageInYears({ age: c.mother_age, dob: c.mother_dob });
  return age !== null && age < MIN_AGE;
}

/** Whose call this is, for the free service that only test calls may use. Nobody's, for a minor. */
const peopleOf = (c) => (isMinor(c) ? [] : [c.mother_email, c.doctor_email]);

const seconds = (from, to) => (from && to ? Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000)) : null);

/** The call as one side sees it: who the other person is, not what was written. */
function toDTO(c, viewer) {
  const role = roleOf(c, viewer);
  return {
    id: String(c.id),
    kind: c.kind,
    status: c.status,
    role,
    appointmentId: c.appointment_id == null ? null : String(c.appointment_id),
    with: role === 'doctor'
      ? { kind: 'mother', id: String(c.mother_id), name: c.mother_name }
      : { kind: 'doctor', id: String(c.doctor_id), name: c.doctor_name, specialty: c.doctor_specialty || null },
    createdAt: c.created_at,
    answeredAt: c.answered_at,
    endedAt: c.ended_at,
    endedBy: c.ended_by,
    /** seconds both were on the call; null if it never connected */
    durationSec: seconds(c.answered_at, c.ended_at),
    ringsUntil: c.status === 'ringing'
      ? new Date(Date.parse(c.created_at) + RING_SECONDS * 1000).toISOString()
      : null,
  };
}

/** 'doctor', 'mother', or null for anyone else. */
function roleOf(c, user) {
  if (!user) return null;
  if (user.role === 'clinician' && Number(c.doctor_user_id) === Number(user.id)) return 'doctor';
  if (user.role === 'mother' && Number(c.mother_id) === Number(user.id)) return 'mother';
  return null;
}

/** Settle calls that rang out or were abandoned. Cheap: both are index-backed partial sets. */
async function settleStale() {
  await db.run(
    `UPDATE video_calls SET status = 'missed', ended_at = now(), ended_by = 'system'
      WHERE status = 'ringing' AND created_at < now() - make_interval(secs => $1)`,
    [RING_SECONDS],
  );
  await db.run(
    `UPDATE video_calls SET status = 'ended', ended_at = now(), ended_by = 'system'
      WHERE status = 'active' AND answered_at < now() - make_interval(hours => $1)`,
    [MAX_ACTIVE_HOURS],
  );
}

async function find(id) {
  return db.one(`${SELECT} WHERE c.id = $1`, [id]);
}

/** The call, if this user is on it; otherwise null (the caller answers 404). */
async function forUser(id, user) {
  await settleStale();
  const c = await find(id);
  return c && roleOf(c, user) ? c : null;
}

/* ------------------------------------------------------------ analysis */

/** As the screens are told: a doctor cannot spend one of hers on a call from before her plan. */
function analysisDTO(a, role) {
  const state = role === 'doctor' && a.state === 'ok' && !a.auto ? 'plan' : a.state;
  return { state, auto: a.auto, perMonth: a.perMonth };
}
const analysisOf = async (c, role) => analysisDTO((await plans.callAnalysis([c.id])).get(Number(c.id)), role);

const NOT_ANALYSED = {
  plan: {
    en: 'This call is not analyzed on this plan', bn: 'এই প্ল্যানে কলটি বিশ্লেষণ করা হয় না', code: 'NOT_IN_PLAN',
  },
  limit: {
    en: 'The call analyses of that month are used', bn: 'ওই মাসের কল বিশ্লেষণ শেষ হয়ে গেছে', code: 'CALL_LIMIT',
  },
};
const notAnalysed = (state, lang) => new CallError(NOT_ANALYSED[state][lang === 'bn' ? 'bn' : 'en'], NOT_ANALYSED[state].code, 403);

/* -------------------------------------------------------------- tokens */

async function tokenFor(c, role) {
  const doctor = role === 'doctor';
  // words become text for the summary alone: without one nobody is listened to
  const analysis = (await analysisOf(c, role)).auto;
  return {
    analysis,
    // speech is turned into text here on this call; and by the free test service, which must be said
    speech: analysis && voiceModel.available(peopleOf(c)),
    speechTest: analysis && voiceModel.isTest(peopleOf(c)),
    url: livekit.url(),
    token: livekit.joinToken({
      room: c.room,
      identity: doctor ? `doctor-${c.doctor_id}` : `mother-${c.mother_id}`,
      name: doctor ? c.doctor_name : c.mother_name,
      metadata: { role },
      sources: c.kind === 'audio' ? ['microphone'] : ['camera', 'microphone'],
    }),
  };
}

/* ----------------------------------------------------------- lifecycle */

/**
 * A clinician rings a patient. Returns the call and the clinician's token,
 * so they are in the room — camera on, waiting — while it rings.
 */
async function start(user, { patientId, appointmentId = null, kind = 'video' }) {
  if (!KINDS.includes(kind)) throw new CallError('A call is either video or audio', 'BAD_KIND');
  if (!livekit.available()) {
    throw new CallError('Video calls are not set up on this server yet', 'NOT_CONFIGURED', 503);
  }
  const doctor = await doctorModel.forUser(user.id);
  if (!doctor) throw new CallError('No clinician profile is linked to this account', 'NO_DOCTOR', 403);
  if (doctor.verification !== 'verified') {
    throw new CallError('Your account must be verified by an administrator before you can call patients', 'UNVERIFIED', 403);
  }
  const doctorId = Number(doctor.id);
  const motherId = Number(patientId);
  if (!Number.isInteger(motherId) || motherId <= 0) throw new CallError('Choose a patient to call', 'NO_PATIENT');

  const { ok, reason } = await patientModel.assignability(motherId, doctorId);
  if (!ok) throw new CallError(reason.replace('assigning care', 'calling her'), 'NOT_YOUR_PATIENT', 403);

  let apptId = null;
  if (appointmentId != null && appointmentId !== '') {
    const appt = await db.one(
      `SELECT id FROM appointments WHERE id = $1 AND doctor_id = $2 AND user_id = $3
          AND status IN ('accepted', 'completed')`,
      [appointmentId, doctorId, motherId],
    );
    if (!appt) throw new CallError('That appointment is not one of yours with this patient', 'BAD_APPOINTMENT');
    apptId = appt.id;
  }

  await settleStale();
  const busy = await db.one(
    `SELECT doctor_id, mother_id FROM video_calls
      WHERE status = ANY($3) AND (doctor_id = $1 OR mother_id = $2) LIMIT 1`,
    [doctorId, motherId, LIVE],
  );
  if (busy) {
    throw Number(busy.doctor_id) === doctorId
      ? new CallError('You are already in a call. End it before starting another.', 'DOCTOR_BUSY', 409)
      : new CallError('She is on another call right now. Try again in a few minutes.', 'PATIENT_BUSY', 409);
  }

  const room = `mc-${crypto.randomBytes(12).toString('hex')}`;
  let row;
  try {
    row = await db.one(
      `INSERT INTO video_calls (room, doctor_id, mother_id, appointment_id, kind)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [room, doctorId, motherId, apptId, kind],
    );
  } catch (err) {
    // the partial unique indexes: two clicks, or her other clinician, at the same moment
    if (err.code === '23505' || /unique/i.test(err.message)) {
      throw new CallError('A call is already ringing. Try again in a moment.', 'BUSY', 409);
    }
    throw err;
  }
  const c = await find(row.id);
  return { call: toDTO(c, user), join: await tokenFor(c, 'doctor'), raw: c };
}

/** The call ringing for her right now, if any. */
async function incoming(user) {
  if (user.role !== 'mother') return null;
  await settleStale();
  const c = await db.one(
    `${SELECT} WHERE c.mother_id = $1 AND c.status = 'ringing' ORDER BY c.created_at DESC LIMIT 1`,
    [user.id],
  );
  return c ? toDTO(c, user) : null;
}

/** A call this user is still part of (ringing or active) — for "rejoin" after a reload. */
async function live(user) {
  await settleStale();
  const c = user.role === 'clinician'
    ? await db.one(`${SELECT} WHERE d.user_id = $1 AND c.status = ANY($2) ORDER BY c.created_at DESC LIMIT 1`, [user.id, LIVE])
    : await db.one(`${SELECT} WHERE c.mother_id = $1 AND c.status = 'active' ORDER BY c.created_at DESC LIMIT 1`, [user.id]);
  return c ? toDTO(c, user) : null;
}

/** She answers: the call goes live and she gets her token for its room. */
async function answer(id, user) {
  const c = await forUser(id, user);
  if (!c || roleOf(c, user) !== 'mother') throw new CallError('Call not found', 'NOT_FOUND', 404);
  if (c.status !== 'ringing') {
    throw new CallError(c.status === 'missed' ? 'This call has already ended' : 'This call is no longer ringing', 'NOT_RINGING', 409);
  }
  const updated = await db.one(
    `UPDATE video_calls SET status = 'active', answered_at = now()
      WHERE id = $1 AND status = 'ringing' RETURNING id`,
    [c.id],
  );
  if (!updated) throw new CallError('This call is no longer ringing', 'NOT_RINGING', 409);
  const fresh = await find(c.id);
  return { call: toDTO(fresh, user), join: await tokenFor(fresh, 'mother') };
}

/** A fresh token to get back into a live call — after a reload, or a dropped connection. */
async function rejoin(id, user) {
  const c = await forUser(id, user);
  const role = c && roleOf(c, user);
  if (!role) throw new CallError('Call not found', 'NOT_FOUND', 404);
  if (role === 'mother' && c.status === 'ringing') {
    throw new CallError('Answer the call to join it', 'NOT_ANSWERED', 409);
  }
  const allowed = role === 'doctor' ? LIVE.includes(c.status) : c.status === 'active';
  if (!allowed) throw new CallError('This call has ended', 'ENDED', 409);
  return { call: toDTO(c, user), join: await tokenFor(c, role) };
}

/**
 * Either side hangs up. Before she answers, that is the clinician cancelling
 * or her declining; after, the call is ended for both and the room closed.
 */
async function hangUp(id, user) {
  const c = await forUser(id, user);
  const role = c && roleOf(c, user);
  if (!role) throw new CallError('Call not found', 'NOT_FOUND', 404);
  if (!LIVE.includes(c.status)) return toDTO(c, user);           // already over: nothing to do

  const status = c.status === 'active' ? 'ended' : role === 'doctor' ? 'cancelled' : 'declined';
  await db.run(
    `UPDATE video_calls SET status = $2, ended_at = now(), ended_by = $3
      WHERE id = $1 AND status = ANY($4)`,
    [c.id, status, role, LIVE],
  );
  await livekit.closeRoom(c.room);
  if (status === 'ended') summariseSoon(c);
  return toDTO(await find(c.id), user);
}

/** Whose phone this call rings on. */
const motherOf = async (id) => (await db.one('SELECT mother_id FROM video_calls WHERE id = $1', [id]))?.mother_id;

async function status(id, user) {
  const c = await forUser(id, user);
  if (!c) throw new CallError('Call not found', 'NOT_FOUND', 404);
  return toDTO(c, user);
}

/* -------------------------------------------------------------- history */

/**
 * This user's calls, newest first, a page at a time: { calls, more }. Each has
 * whether they wrote notes, and a few lines of their own summary; the rest is
 * fetched one call at a time. `before` is the last call already shown.
 * A clinician may narrow it to one patient.
 */
async function history(user, { patientId = null, limit = 30, before = null } = {}) {
  await settleStale();
  const n = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const mine = user.role === 'clinician' ? 'd.user_id = $1' : 'c.mother_id = $1';
  // one more than asked for tells whether there are older ones
  const params = [user.id, n + 1, AUTO_SUMMARY_DAYS];
  let narrow = '';
  if (user.role === 'clinician' && patientId) {
    params.push(Number(patientId));
    narrow += ` AND c.mother_id = $${params.length}`;
  }
  const from = Number(before);
  if (Number.isSafeInteger(from) && from > 0) {
    params.push(from);
    narrow += ` AND (c.created_at, c.id) < (SELECT b.created_at, b.id FROM video_calls b WHERE b.id = $${params.length})`;
  }
  const rows = await db.sql(
    `SELECT c.*, d.name AS doctor_name, d.specialty AS doctor_specialty, d.user_id AS doctor_user_id,
            u.name AS mother_name,
            COALESCE(n.notes <> '', false) AS has_notes,
            COALESCE(n.summary, '') AS own_summary,
            (c.status = 'ended' AND c.answered_at IS NOT NULL
              AND c.ended_at > now() - make_interval(days => $3)
              AND COALESCE(n.summary, '') = '' AND n.summary_source IS NULL
              AND (EXISTS (SELECT 1 FROM video_call_transcript x WHERE x.call_id = c.id)
                OR EXISTS (SELECT 1 FROM video_call_messages x WHERE x.call_id = c.id)
                OR EXISTS (SELECT 1 FROM video_call_notes x WHERE x.call_id = c.id AND x.notes ~ '\\S'
                            AND (c.notes_shared OR x.user_id = $1)))) AS unwritten
       FROM video_calls c
       JOIN doctors d ON d.id = c.doctor_id
       JOIN users u ON u.id = c.mother_id
       LEFT JOIN video_call_notes n ON n.call_id = c.id AND n.user_id = $1
      WHERE ${mine} ${narrow}
      ORDER BY c.created_at DESC, c.id DESC LIMIT $2`,
    params,
  );
  const page = rows.slice(0, n);
  const analyses = await plans.callAnalysis(page.map((r) => r.id));
  const analysis = (r) => analysisDTO(analyses.get(Number(r.id)), roleOf(r, user));
  const missing = page.filter((r) => r.unwritten && analysis(r).auto);
  missing.filter((r) => !soon.has(Number(r.id)) && !writing.has(jobKey(r.id, user.id)))
    .slice(0, AUTO_SUMMARY_AT_ONCE)
    .forEach((r) => { void writeMissing(r, user).catch(notWritten(r.id)); });
  return {
    calls: page.map((r) => ({
      ...toDTO(r, user),
      hasNotes: Boolean(r.has_notes),
      hasSummary: r.own_summary !== '',
      gist: callSummary.gist(r.own_summary),
      analysis: analysis(r),
      summaryComing: missing.includes(r) && (soon.has(Number(r.id)) || writing.has(jobKey(r.id, user.id))),
    })),
    more: rows.length > n,
  };
}

/* ---------------------------------------------------------------- notes */

const notesDTO = (r) => ({
  notes: r?.notes ?? '',
  summary: r?.summary ?? '',
  summarySource: r?.summary_source ?? null,
  updatedAt: r?.updated_at ?? null,
});

const messageDTO = (r) => ({ id: String(r.id), sender: r.sender, body: r.body, sentAt: r.sent_at });

async function callFor(id, user) {
  const c = await forUser(id, user);
  if (!c) throw new CallError('Call not found', 'NOT_FOUND', 404);
  return { c, role: roleOf(c, user) };
}

const otherUserId = (c, role) => (role === 'doctor' ? c.mother_id : c.doctor_user_id);

/** The other person's notes: words and when, never their summary. Null where notes were private. */
async function theirNotes(c, role) {
  if (!c.notes_shared) return null;
  const r = await db.one(
    'SELECT notes, updated_at FROM video_call_notes WHERE call_id = $1 AND user_id = $2',
    [c.id, otherUserId(c, role)],
  );
  return { notes: r?.notes ?? '', updatedAt: r?.updated_at ?? null };
}

const messagesOf = (c, after = 0) => db.sql(
  'SELECT * FROM video_call_messages WHERE call_id = $1 AND id > $2 ORDER BY id LIMIT 500', [c.id, after],
);

const transcriptOf = (c) => db.sql(
  'SELECT speaker, body, said_at FROM video_call_transcript WHERE call_id = $1 ORDER BY said_at, id', [c.id],
);

/** Everything about one call for the person asking: their notes and summary, and what both share. */
async function notes(id, user) {
  const { c, role } = await callFor(id, user);
  const [own, theirs, messages, lines, pictures, analysis] = await Promise.all([
    db.one('SELECT * FROM video_call_notes WHERE call_id = $1 AND user_id = $2', [c.id, user.id]),
    theirNotes(c, role),
    messagesOf(c),
    transcriptOf(c),
    documentModel.forCall(c.id),
    analysisOf(c, role),
  ]);
  return {
    call: { ...toDTO(c, user), analysis },
    ...notesDTO(own),
    theirs,
    messages: messages.map(messageDTO),
    pictures: pictures.map(pictureDTO),
    transcript: lines.map((l) => ({ speaker: l.speaker, body: l.body, saidAt: l.said_at })),
  };
}

/** What the other side has added, asked for every few seconds during a call. */
async function shared(id, user, { after = 0 } = {}) {
  const { c, role } = await callFor(id, user);
  const from = Number(after);
  const [theirs, messages, pictures] = await Promise.all([
    theirNotes(c, role),
    messagesOf(c, Number.isSafeInteger(from) && from > 0 ? from : 0),
    documentModel.forCall(c.id),
  ]);
  return { theirs, messages: messages.map(messageDTO), pictures: pictures.map(pictureDTO) };
}

/* ------------------------------------------------------------- pictures */

const pictureDTO = (d) => ({
  id: d.id,
  sender: d.uploadedBy === 'mother' ? 'mother' : 'doctor',
  kind: d.kind,
  title: d.title,
  takenOn: d.takenOn,
  addedAt: d.uploadedAt,
  url: d.url,
  available: d.available,
});

/**
 * A photo, or the whiteboard, added by either side: during the call or from
 * its summary afterwards. A prescription or report goes on her record under
 * its date; 'note' keeps it with the notes of this call only.
 */
async function addPicture(id, user, { image, kind = 'note', takenOn, board = false } = {}) {
  const { c, role } = await callFor(id, user);
  if (!c.answered_at) throw new CallError('This call was not answered', 'NOT_ACTIVE', 409);
  if (!c.notes_shared) throw new CallError('Pictures cannot be added to a call this old', 'TOO_OLD', 409);
  if (!PICTURE_KINDS.includes(kind)) throw new CallError('Choose where to save the picture', 'BAD_KIND');
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(String(image || ''))) {
    throw new CallError('Add a photo or a picture', 'BAD_TYPE');
  }
  if (image.length * 0.75 > MAX_PICTURE_BYTES) throw new CallError('That picture is too large', 'TOO_LARGE');
  // the board carries the clinician's name at its top, so only they may file it as theirs
  if (board && role !== 'doctor' && kind !== 'note') {
    throw new CallError('Only the doctor can file the whiteboard as a prescription', 'DOCTOR_ONLY', 403);
  }
  if (role === 'doctor' && !(await patientModel.existsForDoctor(c.mother_id, c.doctor_id))) {
    throw new CallError('This patient is no longer under your care', 'NOT_YOUR_PATIENT', 403);
  }
  if ((await documentModel.forCall(c.id)).length >= MAX_PICTURES) {
    throw new CallError(`A call can hold ${MAX_PICTURES} pictures`, 'TOO_MANY', 409);
  }
  const what = { prescription: 'Prescription', report: 'Report', note: board ? 'Whiteboard' : 'Picture' }[kind];
  try {
    return pictureDTO(await documentModel.create(c.mother_id, {
      kind,
      title: `${what} · ${c.kind} call with ${c.doctor_name}`.slice(0, 160),
      dataUrl: image,
      takenOn,
      uploadedBy: role === 'doctor' ? String(c.doctor_name).slice(0, 80) : 'mother',
    }, { callId: c.id }));
  } catch (err) {
    if (err instanceof documentModel.DocumentError) throw new CallError(err.message, err.code);
    throw err;
  }
}

/** Take back one's own picture, while the call is on and for a day after. */
async function removePicture(id, user, pictureId) {
  const { c, role } = await callFor(id, user);
  const found = (await documentModel.forCall(c.id)).map(pictureDTO).find((p) => p.id === String(pictureId));
  if (!found || found.sender !== role) throw new CallError('Picture not found', 'NOT_FOUND', 404);
  if (c.ended_at && Date.now() - Date.parse(c.ended_at) > REMOVE_HOURS * 3_600_000) {
    throw new CallError('This can no longer be removed from the call', 'TOO_LATE', 409);
  }
  await documentModel.remove(found.id, c.mother_id);
}

/** One message in the conversation tab. Only while both are on the call. */
async function say(id, user, body) {
  const { c, role } = await callFor(id, user);
  if (c.status !== 'active') throw new CallError('This call is not open', 'NOT_ACTIVE', 409);
  const text = String(body ?? '').trim();
  if (!text) throw new CallError('A message cannot be empty', 'EMPTY');
  if (text.length > MAX_MESSAGE) throw new CallError(`Messages must be ${MAX_MESSAGE.toLocaleString('en')} characters or fewer`, 'TOO_LONG');
  const r = await db.one(
    'INSERT INTO video_call_messages (call_id, sender, body) VALUES ($1, $2, $3) RETURNING *',
    [c.id, role, text],
  );
  return messageDTO(r);
}

/* --------------------------------------------------------------- speech */

/** Speech is taken while the call is open and briefly after, for the last words. */
async function speakingOn(id, user) {
  const { c, role } = await callFor(id, user);
  const late = c.status === 'ended' && c.answered_at && c.ended_at
    && Date.now() - Date.parse(c.ended_at) < LATE_SPEECH_MIN * 60_000;
  if (c.status !== 'active' && !late) throw new CallError('This call is not open', 'NOT_ACTIVE', 409);
  const { auto, state } = await analysisOf(c, role);
  if (!auto) throw notAnalysed(state === 'limit' ? 'limit' : 'plan');
  return { c, role };
}

async function addLine(c, role, body, agoMs) {
  const text = String(body ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LINE);
  if (!text) return null;
  // how long ago, not what time: the phone's clock may be wrong
  const ago = Math.min(Math.max(Number(agoMs) || 0, 0), 10 * 60_000);
  return db.one(
    `INSERT INTO video_call_transcript (call_id, speaker, body, said_at)
     SELECT $1, $2, $3, GREATEST(now() - make_interval(secs => $4), $5::timestamptz)
      WHERE (SELECT COALESCE(sum(length(body)), 0) FROM video_call_transcript WHERE call_id = $1) < $6
     RETURNING id`,
    [c.id, role, text, ago / 1000, c.answered_at, MAX_TRANSCRIPT],
  );
}

/** Words this person's own browser recognised. */
async function addSpeechText(id, user, { text, ago }) {
  const { c, role } = await speakingOn(id, user);
  return { text: (await addLine(c, role, text, ago)) ? String(text).trim() : '' };
}

/** A few seconds of this person's own microphone: turned into text, then dropped. */
async function addSpeechAudio(id, user, { audio, ago, lang }) {
  const { c, role } = await speakingOn(id, user);
  const { text } = await voiceModel.transcribe(audio, lang === 'en' ? 'en' : 'bn', { about: 'consultation', people: peopleOf(c) });
  await addLine(c, role, text, ago);
  return { text };
}

/**
 * Save her own notes and/or summary. Either field may be left out to keep
 * what is there, so the in-call autosave (notes only) never wipes a summary.
 */
async function saveNotes(id, user, body = {}) {
  const { c } = await callFor(id, user);
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined;
  const text = (v, max, label) => {
    const s = String(v ?? '');
    if (s.length > max) throw new CallError(`${label} must be ${max.toLocaleString('en')} characters or fewer`, 'TOO_LONG');
    return s;
  };
  const noteText = has('notes') ? text(body.notes, MAX_NOTES, 'Notes') : null;
  const summaryText = has('summary') ? text(body.summary, MAX_SUMMARY, 'The summary') : null;
  const source = has('summary')
    ? (['ai', 'draft', 'own'].includes(body.summarySource) ? body.summarySource : 'own')
    : null;

  const r = await db.one(
    `INSERT INTO video_call_notes (call_id, user_id, notes, summary, summary_source)
     VALUES ($1, $2, COALESCE($3, ''), COALESCE($4, ''), $5)
     ON CONFLICT (call_id, user_id) DO UPDATE SET
       notes = COALESCE($3, video_call_notes.notes),
       summary = COALESCE($4, video_call_notes.summary),
       summary_source = CASE WHEN $4 IS NULL THEN video_call_notes.summary_source ELSE $5 END,
       updated_at = now()
     RETURNING *`,
    [c.id, user.id, noteText, summaryText, source],
  );
  return notesDTO(r);
}

/* ------------------------------------------------------------ summaries */

/** The line a summary opens with: who, when, how long. */
function metaLine(c, role, lang) {
  const when = new Date(c.answered_at || c.created_at);
  const mins = Math.round((seconds(c.answered_at, c.ended_at ?? new Date().toISOString()) ?? 0) / 60);
  const other = role === 'doctor' ? c.mother_name : c.doctor_name;
  if (lang === 'bn') {
    const length = mins < 1 ? '১ মিনিটের কম' : `${String(mins).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d])} মিনিট`;
    return `${other}-এর সাথে ${c.kind === 'audio' ? 'অডিও' : 'ভিডিও'} পরামর্শ · ${when.toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' })}${c.answered_at ? ` · ${length}` : ''}`;
  }
  const length = mins < 1 ? 'under 1 min' : `${mins} min`;
  return `${c.kind === 'audio' ? 'Audio' : 'Video'} consultation with ${other} · ${when.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}${c.answered_at ? ` · ${length}` : ''}`;
}

/** Whose names to take out before an AI reads the call, or null when it may not: she is under 18. */
async function aiIdentity(c) {
  return isMinor(c) ? null : identityOf(c.mother_id, [c.doctor_name]);
}

/**
 * This person's summary from the whole call: what was said, both people's
 * notes and their messages, with how much of each there was to work from.
 * Null when there was nothing. Refused when her plan does not include it, or
 * that month's are used. `asked`: this person pressed the button for it.
 */
async function compose(c, role, user, lang, asked = false) {
  const [own, theirs, messages, lines] = await Promise.all([
    db.one('SELECT notes FROM video_call_notes WHERE call_id = $1 AND user_id = $2', [c.id, user.id]),
    theirNotes(c, role),
    messagesOf(c),
    transcriptOf(c),
  ]);
  const material = {
    mine: (own?.notes || '').trim(),
    theirs: (theirs?.notes || '').trim(),
    chat: messages.map((m) => ({ by: m.sender, text: m.body })),
    speech: lines.map((l) => ({ by: l.speaker, text: l.body })),
  };
  if (!material.mine && !material.theirs && !messages.length && !lines.length) return null;
  const state = await plans.takeCall(c.id, c.mother_id, asked && role === 'mother');
  if (state !== 'ok') throw notAnalysed(state, lang);
  const written = await callSummary.write(role, material, {
    lang, meta: metaLine(c, role, lang), who: await aiIdentity(c), people: peopleOf(c),
  });
  return {
    ...written,
    from: {
      speech: lines.length,
      messages: messages.length,
      notes: Number(Boolean(material.mine)) + Number(Boolean(material.theirs)),
    },
  };
}

/** Calls just ended, whose summaries are written in a moment, and those being written now. */
const soon = new Set();
const writing = new Map();
const jobKey = (callId, userId) => `${callId}:${userId}`;
const notWritten = (id) => (err) => {
  // her plan does not have it: nothing went wrong
  if (!['NOT_IN_PLAN', 'CALL_LIMIT'].includes(err.code)) console.warn(`  [calls] summary of call #${id} not written: ${err.message}`);
};

/**
 * Write and keep this person's summary, unless they have one, or emptied it
 * themselves. Asked for twice at once, it is written once. Null when there
 * was nothing to write it from.
 */
function writeMissing(c, user, lang) {
  const key = jobKey(c.id, user.id);
  if (!writing.has(key)) {
    writing.set(key, (async () => {
      const own = () => db.one('SELECT summary, summary_source FROM video_call_notes WHERE call_id = $1 AND user_id = $2', [c.id, user.id]);
      const theirs = (r) => ({ summary: r?.summary ?? '', source: r?.summary_source ?? null, from: null });
      const had = await own();
      if (had?.summary || had?.summary_source) return theirs(had);
      const inLang = lang || (await db.one('SELECT language FROM users WHERE id = $1', [user.id]))?.language || 'en';
      const made = await compose(c, roleOf(c, user), user, inLang);
      if (!made) return null;
      const kept = await db.one(
        `INSERT INTO video_call_notes (call_id, user_id, summary, summary_source) VALUES ($1, $2, $3, $4)
         ON CONFLICT (call_id, user_id) DO UPDATE SET summary = $3, summary_source = $4
           WHERE video_call_notes.summary = '' AND video_call_notes.summary_source IS NULL
         RETURNING call_id`,
        [c.id, user.id, made.summary, made.source],
      );
      // they wrote their own while this one was being made: theirs stands
      return kept ? made : theirs(await own());
    })().finally(() => writing.delete(key)));
  }
  return writing.get(key);
}

/** Both people's summaries, a moment after hanging up, whoever still has the app open. */
function summariseSoon(c, wait = AUTO_SUMMARY_MS) {
  const id = Number(c.id);
  soon.add(id);
  setTimeout(async () => {
    const people = [{ id: c.mother_id, role: 'mother' }, { id: c.doctor_user_id, role: 'clinician' }];
    const jobs = people.map((p) => writeMissing(c, p).catch(notWritten(id)));
    soon.delete(id);
    await Promise.all(jobs);
  }, wait).unref();
}

/**
 * The summary, asked for from the call's own screen. Their notes are saved
 * first when sent along, so it matches what is stored. `missing` is the screen
 * asking by itself: it gets the one there is, or is being written, before a
 * new one. `save` keeps what was written, so closing the screen loses nothing.
 */
async function draftSummary(id, user, { notes: latest, lang = 'en', save = false, missing = false } = {}) {
  const { c, role } = await callFor(id, user);
  if (latest !== undefined) await saveNotes(id, user, { notes: latest });
  const made = missing ? await writeMissing(c, user, lang) : await compose(c, role, user, lang, true);
  if (!made) {
    throw new CallError(
      lang === 'bn' ? 'এই কলে কোনো কথা, নোট বা মেসেজ সংরক্ষিত হয়নি' : 'Nothing was said, written or sent on this call that could be summarised',
      'NO_NOTES',
    );
  }
  if (save && !missing) await saveNotes(id, user, { summary: made.summary, summarySource: made.source });
  return made;
}

module.exports = {
  RING_SECONDS,
  CallError,
  start,
  incoming,
  live,
  answer,
  rejoin,
  hangUp,
  motherOf,
  status,
  history,
  notes,
  shared,
  say,
  addPicture,
  removePicture,
  addSpeechText,
  addSpeechAudio,
  saveNotes,
  draftSummary,
  summariseSoon,
  plainDraft: callSummary.plainDraft,
};
