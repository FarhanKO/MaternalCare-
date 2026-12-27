/**
 * AI Review Model — complex cases, from the rules to Sonnet to her doctor.
 *
 *   consider(userId)  runs behind a save. The rules have already answered her
 *                     and told her doctor about anything urgent; this only
 *                     looks at whether the case is one of the complex ones.
 *   her doctor        reads the review, changes the message, sends or drops it
 *   she               sees that a review is with her doctor, and later the
 *                     message the doctor sent. Never the AI's own text.
 *
 * The doctor step is not politeness. Anthropic's rules for health advice, and
 * common sense, want a qualified person to read it before the patient does.
 *
 * If Sonnet cannot be reached the case still goes on the doctor's list, with
 * the rules' reasons and no draft: being complex does not depend on the AI.
 */
const db = require('../config/db');
const claude = require('./ai/claudeClient');
const record = require('./ai/record');
const router = require('./ai/router');
const review = require('./ai/review');
const plans = require('./aiPlanModel');
const careAlertModel = require('./careAlertModel');
const pushModel = require('./pushModel');

const MAX_MESSAGE = 1200;

const lastFor = (userId, childId) => db.one(
  `SELECT id, status, reasons, urgency, created_at FROM ai_reviews
    WHERE user_id = $1 AND child_id IS NOT DISTINCT FROM $2::int AND status <> 'replaced' ORDER BY id DESC LIMIT 1`, [userId, childId],
);

/** What Sonnet is sent for one person. The same function makes the file she can look at. */
function fileFor(facts, who, decision) {
  return record.review(facts, { who, reasons: decision.reasons, urgency: decision.urgency });
}

async function write(facts, who, decision, reservation) {
  const input = fileFor(facts, who, decision);
  try {
    const { data, model } = await plans.spend(reservation.id, () => claude.ask('complex', {
      system: review.SYSTEM, input, schema: review.SCHEMA, who: facts.who, known: record.KNOWN,
    }));
    return { draft: review.validate(data, input), model };
  } catch {
    return { draft: null, model: null };
  }
}

async function open(facts, who, decision) {
  const childId = who === 'child' ? facts.child.id : null;
  if (!router.needsReview(decision, await lastFor(facts.user.id, childId))) return null;
  const doctors = await careAlertModel.cliniciansOf(facts.user.id);
  // nobody to read it: she is told to choose a doctor instead
  if (!doctors.length) return null;
  const reservation = await plans.reserve(facts.user.id, 'review');
  if (reservation.why) return null;

  const { draft, model } = await write(facts, who, decision, reservation);
  const row = await db.tx(async (t) => {
    await t.run(
      "UPDATE ai_reviews SET status = 'replaced' WHERE user_id = $1 AND child_id IS NOT DISTINCT FROM $2::int AND status = 'waiting'", [facts.user.id, childId],
    );
    return t.one(
      `INSERT INTO ai_reviews (user_id, child_id, reasons, signature, urgency, draft, model)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [facts.user.id, childId, JSON.stringify(decision.reasons), router.reasonKeys(decision.reasons).join('|'), decision.urgency, draft && JSON.stringify(draft), model],
    );
  });
  await Promise.allSettled(doctors.map((id) => pushModel.sendToUser(id, {
    title: 'A patient’s case is ready for you to review', body: 'Open your inbox to read it.', kind: 'care', at: new Date().toISOString(), tag: `review-${facts.user.id}`, url: '/doctor?tab=requests',
  })));
  return row.id;
}

/** One at a time for each mother: she can save five symptoms in five seconds. */
const busy = new Map();
const timers = new Map();

/** Which doctors' reviews she may see: those whose patient she is now. */
const LINKED = `EXISTS (SELECT 1 FROM doctors d WHERE d.user_id = $1
    AND EXISTS (SELECT 1 FROM appointments a WHERE a.user_id = r.user_id AND a.doctor_id = d.id AND a.status IN ('accepted', 'completed'))
    AND NOT EXISTS (SELECT 1 FROM care_terminations c WHERE c.user_id = r.user_id AND c.doctor_id = d.id AND c.resumed_at IS NULL))`;

const RECENT = "interval '14 days'";

module.exports = {
  MAX_MESSAGE,
  fileFor,

  /** Looks at both her and her child. Returns the ids of the reviews it opened. */
  async consider(user) {
    if (busy.has(user.id)) { busy.set(user.id, 'again'); return []; }
    busy.set(user.id, 'once');
    try {
      const gate = await plans.gate(user, 'review');
      if (!gate.ok) return [];
      const facts = await record.gather(user.id);
      const { mother, child } = router.routeAll(facts);
      const opened = [];
      for (const [who, decision] of [['mother', mother], ['child', child]]) {
        if (decision?.lane === 'complex') opened.push(await open(facts, who, decision));
      }
      return opened.filter(Boolean);
    } finally {
      const again = busy.get(user.id) === 'again';
      busy.delete(user.id);
      if (again) this.later(user);
    }
  },

  /** Behind a save: a few seconds for the rest of her entry to land, and never an error. */
  later(user, wait = 8000) {
    clearTimeout(timers.get(user.id));
    const timer = setTimeout(() => {
      timers.delete(user.id);
      this.consider(user).catch((err) => { if (!plans.missing(err)) console.error(`  [review] ${err.message}`); });
    }, wait);
    timer.unref();
    timers.set(user.id, timer);
  },

  /** For her screen: what is with her doctor, and what her doctor has sent. No AI text. */
  async forMother(userId) {
    try {
      const rows = await db.sql(
        `SELECT r.id, r.child_id, r.status, r.message, r.created_at, r.decided_at, u.name AS doctor
           FROM ai_reviews r LEFT JOIN users u ON u.id = r.decided_by
          WHERE r.user_id = $1 AND (r.status = 'waiting' OR (r.status = 'shared' AND r.decided_at > now() - ${RECENT}))
          ORDER BY r.id DESC LIMIT 6`, [userId],
      );
      return rows.map((r) => ({
        id: String(r.id), about: r.child_id ? 'child' : 'you', status: r.status, message: r.status === 'shared' ? r.message : null, doctor: r.status === 'shared' ? r.doctor : null, at: r.decided_at ?? r.created_at,
        // two days unread is too long to sit and wait for
        overdue: r.status === 'waiting' && Date.now() - new Date(r.created_at) > 2 * 86400000,
      }));
    } catch (err) {
      if (plans.missing(err)) return [];
      throw err;
    }
  },

  /** For her doctors: every case waiting, most urgent first. */
  async forDoctor(doctorUserId) {
    try {
      const rows = await db.sql(
        `SELECT r.id, r.user_id, r.child_id, r.status, r.reasons, r.urgency, r.draft, r.message, r.created_at, r.decided_at, u.name, u.stage, u.language
           FROM ai_reviews r JOIN users u ON u.id = r.user_id
          WHERE u.deleted_at IS NULL AND ${LINKED}
            AND (r.status = 'waiting' OR (r.status IN ('shared', 'closed') AND r.decided_by = $1 AND r.decided_at > now() - ${RECENT}))
          ORDER BY r.status = 'waiting' DESC, array_position(ARRAY['today', 'check', 'soon'], r.urgency), r.id DESC LIMIT 100`, [doctorUserId],
      );
      return rows.map((r) => ({
        id: String(r.id), patientId: String(r.user_id), patientName: r.name, stage: r.stage, about: r.child_id ? 'child' : 'mother', language: r.language === 'bn' ? 'bn' : 'en', status: r.status, urgency: r.urgency, urgencyText: record.LEVEL_WORDS[r.urgency], reasons: r.reasons.map((x) => x.text), draft: r.draft, message: r.message, createdAt: r.created_at, decidedAt: r.decided_at,
      }));
    } catch (err) {
      if (plans.missing(err)) return [];
      throw err;
    }
  },

  /** The doctor sends their message, or closes the case without one. */
  async decide(id, doctorUserId, { action, message } = {}) {
    if (!['share', 'close'].includes(action)) throw Object.assign(new Error('Choose to send it or to close it'), { code: 'INVALID_REVIEW' });
    const text = String(message || '').trim();
    if (action === 'share') {
      if (text.length < 10) throw Object.assign(new Error('Write the message she will read'), { code: 'INVALID_REVIEW', field: 'message' });
      if (text.length > MAX_MESSAGE) throw Object.assign(new Error(`Please keep it under ${MAX_MESSAGE} characters`), { code: 'INVALID_REVIEW', field: 'message' });
    }
    const row = await db.one(
      `UPDATE ai_reviews r SET status = $3, message = $4, decided_by = $1, decided_at = now()
        WHERE r.id = $2 AND r.status = 'waiting' AND ${LINKED} RETURNING r.user_id`,
      [doctorUserId, id, action === 'share' ? 'shared' : 'closed', action === 'share' ? text : null],
    );
    if (!row) return false;
    if (action === 'share') {
      pushModel.sendToUser(row.user_id, {
        title: 'MaternalCare+', body: 'Your doctor has sent you a message. Please open the app.', kind: 'care', at: new Date().toISOString(), tag: 'review', url: '/mother',
      }).catch((err) => console.error(`  [review] ${err.message}`));
    }
    return true;
  },
};
