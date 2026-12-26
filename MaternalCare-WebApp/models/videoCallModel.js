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
 * Notes are per person. Each side writes their own during and after the call
 * and keeps their own summary; neither reads the other's.
 */
const crypto = require('crypto');
const db = require('../config/db');
const livekit = require('../config/livekit');
const doctorModel = require('./doctorModel');
const patientModel = require('./patientModel');
const medgemma = require('./ai/medgemmaClient');

const RING_SECONDS = 45;
const MAX_ACTIVE_HOURS = 4;
const MAX_NOTES = 20000;
const MAX_SUMMARY = 8000;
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
         u.name AS mother_name
    FROM video_calls c
    JOIN doctors d ON d.id = c.doctor_id
    JOIN users u ON u.id = c.mother_id`;

const seconds = (from, to) => (from && to ? Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000)) : null);

/** The call as one side sees it: who the other person is, never their notes. */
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

/* -------------------------------------------------------------- tokens */

function tokenFor(c, role) {
  const doctor = role === 'doctor';
  return {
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
  return { call: toDTO(c, user), join: tokenFor(c, 'doctor'), raw: c };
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
  return { call: toDTO(fresh, user), join: tokenFor(fresh, 'mother') };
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
  return { call: toDTO(c, user), join: tokenFor(c, role) };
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
  return toDTO(await find(c.id), user);
}

async function status(id, user) {
  const c = await forUser(id, user);
  if (!c) throw new CallError('Call not found', 'NOT_FOUND', 404);
  return toDTO(c, user);
}

/* -------------------------------------------------------------- history */

/**
 * This user's calls, newest first, each with whether they have written
 * notes or a summary — never the text, which is fetched one call at a time.
 * A clinician may narrow it to one patient.
 */
async function history(user, { patientId = null, limit = 30 } = {}) {
  await settleStale();
  const n = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const mine = user.role === 'clinician' ? 'd.user_id = $1' : 'c.mother_id = $1';
  const params = [user.id, n];
  let narrow = '';
  if (user.role === 'clinician' && patientId) {
    params.push(Number(patientId));
    narrow = 'AND c.mother_id = $3';
  }
  const rows = await db.sql(
    `SELECT c.*, d.name AS doctor_name, d.specialty AS doctor_specialty, d.user_id AS doctor_user_id,
            u.name AS mother_name,
            COALESCE(n.notes <> '', false) AS has_notes,
            COALESCE(n.summary <> '', false) AS has_summary
       FROM video_calls c
       JOIN doctors d ON d.id = c.doctor_id
       JOIN users u ON u.id = c.mother_id
       LEFT JOIN video_call_notes n ON n.call_id = c.id AND n.user_id = $1
      WHERE ${mine} ${narrow}
      ORDER BY c.created_at DESC LIMIT $2`,
    params,
  );
  return rows.map((r) => ({ ...toDTO(r, user), hasNotes: Boolean(r.has_notes), hasSummary: Boolean(r.has_summary) }));
}

/* ---------------------------------------------------------------- notes */

const notesDTO = (r) => ({
  notes: r?.notes ?? '',
  summary: r?.summary ?? '',
  summarySource: r?.summary_source ?? null,
  updatedAt: r?.updated_at ?? null,
});

async function notes(id, user) {
  const c = await forUser(id, user);
  if (!c) throw new CallError('Call not found', 'NOT_FOUND', 404);
  const r = await db.one('SELECT * FROM video_call_notes WHERE call_id = $1 AND user_id = $2', [c.id, user.id]);
  return { call: toDTO(c, user), ...notesDTO(r) };
}

/**
 * Save her own notes and/or summary. Either field may be left out to keep
 * what is there, so the in-call autosave (notes only) never wipes a summary.
 */
async function saveNotes(id, user, body = {}) {
  const c = await forUser(id, user);
  if (!c) throw new CallError('Call not found', 'NOT_FOUND', 404);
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

const HEADINGS = {
  doctor: {
    en: ['Reason for the call', 'Findings', 'Advice given', 'Follow-up'],
  },
  mother: {
    en: ['What the doctor said', 'What I need to do', 'Questions for next time'],
    bn: ['ডাক্তার যা বললেন', 'আমার যা করতে হবে', 'পরের বার যা জিজ্ঞেস করব'],
  },
};

// A clinician's line about what happens next: a date, a test, a referral.
const FOLLOW_UP = /\b(follow[- ]?up|review|re-?check|recheck|next (visit|week|appointment|call)|in \d+ (days?|weeks?|months?)|return|repeat|book|refer\w*|scan|ultrasound|usg|test|investigations?)\b/i;
// What was told to her: rest, a medicine, something to avoid.
const ADVICE = /\b(advis\w*|advice|recommend\w*|prescrib\w*|counsel\w*|told|(?<!with )rest|drink|eat|avoid|take|start|stop|continue|increase|reduce|tablets?|medicines?|dose|\d+\s?mg)\b/i;
const ADVICE_FIRST = /^\s*(advis|advice|recommend|prescrib|counsel|told)/i;
// What was seen or measured.
const FINDINGS = /\b(bp|blood pressure|\d{2,3}\/\d{2,3}|pulse|heart rate|fhr|weight|temp\w*|fever|o?edema|swelling|bleed\w*|exam\w*|found|noted|normal|abnormal|hb|sugar|glucose|mov(?:es?|ing|ements?)|kicks?|better|worse|easing|improv\w*|resolved)\b/i;
// What would bring her back sooner. It names symptoms she does not have, so it is not a finding.
const SAFETY_NET = /\b(come|call|return|go|visit)\b.*\bif\b|\bif\b.*\b(come|call|return|go|visit)\b/i;
// Her line about something she has to do.
const TO_DO = /\b(take|start|stop|continue|book|test|scan|drink|eat|rest|avoid|check|come|go|call|follow|walk|sleep)\b|পরের|আবার|ওষুধ|খাব|খেতে|পরীক্ষা|টেস্ট|বিশ্রাম|নিতে হবে|করতে হবে/i;
const QUESTION = /\?|জিজ্ঞেস|প্রশ্ন|\bask\b/i;

/** Which heading a clinician's note line most likely belongs under. */
function doctorBucket(line) {
  if (SAFETY_NET.test(line)) return 3;
  if (ADVICE_FIRST.test(line)) return 2;
  if (FOLLOW_UP.test(line)) return 3;
  if (ADVICE.test(line)) return 2;
  if (FINDINGS.test(line)) return 1;
  return 0;
}

/** "Tab. Iron" and "Dr. Ahmed" are not the end of a sentence. */
const ABBREVIATED = /(?:^|\s)(?:dr|mr|mrs|ms|prof|tab|cap|inj|syp|syr|no|approx|wt|ht|e\.g|i\.e|vs)\.$/i;

/** Notes as separate points: by line, then by sentence, since many people type one paragraph. */
function points(notesText) {
  const out = [];
  for (const line of notesText.split(/\r?\n/)) {
    let open = '';
    for (const piece of line.replace(/^[-*•\s]+/, '').trim().split(/(?<=[.!?।])\s+(?=[A-Z0-9\u0980-\u09FF])/)) {
      open = open ? `${open} ${piece}` : piece;
      if (ABBREVIATED.test(open)) continue;
      if (open) out.push(open);
      open = '';
    }
    if (open) out.push(open);
  }
  return out;
}

/**
 * A summary drafted from the notes alone, no AI: each point goes under
 * the heading it most likely belongs to. Nothing is invented — a line that
 * fits nowhere stays under the first heading.
 */
function plainDraft(role, notesText, lang, meta) {
  const heads = (HEADINGS[role][lang] || HEADINGS[role].en);
  const lines = points(notesText);
  const buckets = heads.map(() => []);
  for (const line of lines) {
    if (role === 'doctor') buckets[doctorBucket(line)].push(line);
    else if (QUESTION.test(line)) buckets[2].push(line);
    else if (TO_DO.test(line)) buckets[1].push(line);
    else buckets[0].push(line);
  }
  const intro = meta;
  const parts = heads
    .map((h, i) => (buckets[i].length ? `${h}\n${buckets[i].map((l) => `• ${l}`).join('\n')}` : null))
    .filter(Boolean);
  return [intro, ...parts].join('\n\n');
}

function aiPrompt(role, notesText, lang, meta) {
  if (role === 'doctor') {
    return [
      'You are helping a clinician tidy their own notes from a consultation call with a pregnant or postpartum patient.',
      'Rewrite the notes below as a short clinical summary with these headings, each followed by bullet points:',
      HEADINGS.doctor.en.join(' / '),
      'Use only what is in the notes. Do not add diagnoses, doses, findings or advice that are not written there.',
      'If a heading has nothing in the notes, leave that heading out. Plain text, no markdown symbols other than "•".',
      `Context: ${meta}`,
      '',
      'Notes:',
      notesText,
    ].join('\n');
  }
  const heads = (HEADINGS.mother[lang] || HEADINGS.mother.en).join(' / ');
  return [
    'You are helping a mother tidy the notes she took during a consultation call with her doctor.',
    `Rewrite them as a short, warm, plain-language summary for her, in ${lang === 'bn' ? 'Bangla' : 'English'}, with these headings, each followed by bullet points:`,
    heads,
    'Use only what is in her notes. Do not add medical advice, doses or diagnoses that are not written there.',
    'If a heading has nothing in the notes, leave it out. Plain text, no markdown symbols other than "•".',
    `Context: ${meta}`,
    '',
    'Her notes:',
    notesText,
  ].join('\n');
}

/**
 * Draft a summary from this person's own notes (saved first, so the draft
 * matches what is stored). MedGemma when it is configured; otherwise the
 * plain sort above. The draft is returned, not saved: they read it, change
 * what they like, and save.
 */
async function draftSummary(id, user, { notes: latest, lang = 'en' } = {}) {
  const c = await forUser(id, user);
  const role = c && roleOf(c, user);
  if (!role) throw new CallError('Call not found', 'NOT_FOUND', 404);
  if (latest !== undefined) await saveNotes(id, user, { notes: latest });
  const r = await db.one('SELECT notes FROM video_call_notes WHERE call_id = $1 AND user_id = $2', [c.id, user.id]);
  const notesText = (r?.notes || '').trim();
  if (!notesText) throw new CallError(lang === 'bn' ? 'আগে কিছু নোট লিখুন' : 'Write a few notes first', 'NO_NOTES');

  const when = new Date(c.answered_at || c.created_at);
  const secs = seconds(c.answered_at, c.ended_at ?? new Date().toISOString()) ?? 0;
  const mins = Math.round(secs / 60);
  const bnDigits = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
  const length = lang === 'bn' && role === 'mother'
    ? (mins < 1 ? '১ মিনিটের কম' : `${bnDigits(mins)} মিনিট`)
    : (mins < 1 ? 'under 1 min' : `${mins} min`);
  const other = role === 'doctor' ? c.mother_name : c.doctor_name;
  const meta = role === 'mother' && lang === 'bn'
    ? `${other}-এর সাথে ${c.kind === 'audio' ? 'অডিও' : 'ভিডিও'} পরামর্শ · ${when.toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' })}${c.answered_at ? ` · ${length}` : ''}`
    : `${c.kind === 'audio' ? 'Audio' : 'Video'} consultation with ${other} · ${when.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}${c.answered_at ? ` · ${length}` : ''}`;
  const useLang = role === 'doctor' ? 'en' : lang;

  if (medgemma.available()) {
    try {
      const text = (await medgemma.complete(aiPrompt(role, notesText, useLang, meta), { maxTokens: 700 })).trim();
      if (text) return { summary: `${meta}\n\n${text}`.slice(0, MAX_SUMMARY), source: 'ai' };
    } catch (err) {
      console.warn(`  [calls] AI summary unavailable, using the plain draft: ${err.message}`);
    }
  }
  return { summary: plainDraft(role, notesText, useLang, meta).slice(0, MAX_SUMMARY), source: 'draft' };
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
  status,
  history,
  notes,
  saveNotes,
  draftSummary,
  plainDraft,
};
