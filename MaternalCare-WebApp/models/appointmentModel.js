/**
 * Appointment Model — a mother asks, a doctor answers.
 *
 * An appointment is never created as a settled fact. It starts as a request
 * the doctor can accept or decline, so the mother's screen can honestly show
 * "waiting for Dr. X" rather than implying a booking that nobody agreed to.
 *
 * Lifecycle: requested → accepted | declined
 *                     → cancelled (by the mother, before an answer)
 *            accepted → completed
 */
const crypto = require('crypto');
const db = require('../config/db');
const doctorModel = require('./doctorModel');
const careEndingModel = require('./careEndingModel');
const aiPlanModel = require('./aiPlanModel');
const { discountOn } = require('../config/plans');

const OPEN = ['requested', 'accepted'];

/**
 * SQL for a mother's last and next visit, read from her bookings. `mother`
 * and `doctor` are SQL expressions; without a doctor it covers all of them.
 * A request nobody has accepted is not a visit yet, and one accepted for
 * today is still to come until it is marked completed.
 */
const visitDates = (mother, doctor = null) => `
    SELECT max(a.date) FILTER (WHERE (a.status = 'completed' AND a.date <= d.today)
                                  OR (a.status = 'accepted' AND a.date < d.today)) AS last_visit,
           min(a.date) FILTER (WHERE a.status = 'accepted' AND a.date >= d.today) AS next_visit
      FROM appointments a, (SELECT (now() AT TIME ZONE 'Asia/Dhaka')::date AS today) d
     WHERE a.user_id = ${mother}${doctor ? ` AND a.doctor_id = ${doctor}` : ''}`;
/**
 * How many times a mother may move one appointment before she has to speak to
 * the clinic. Without a limit an appointment can be pushed indefinitely while
 * holding a queue position everybody behind it is waiting on.
 */
const MOVE_LIMIT = 3;
const MAX_REASON = 500;
const DAY = 86400000;

// Calendar dates are local to the clinic. toISOString() would shift the day in
// any timezone ahead of UTC, which silently offered slots in the past.
const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayISO = () => iso(new Date());

function cleanReason(value, fallback) {
  const text = String(value || fallback).trim();
  if (text.length > MAX_REASON) throw new Error('Appointment reasons must be 500 characters or fewer');
  return text || fallback;
}

/** Thrown when the chosen time has gone; carries what is still free. */
class SlotTakenError extends Error {
  constructor(alternatives) {
    super('That time has just been taken');
    this.code = 'SLOT_TAKEN';
    this.alternatives = alternatives;
  }
}

class NotBookableError extends Error {
  constructor(reason) {
    super(reason);
    this.code = 'NOT_BOOKABLE';
  }
}

/** The price is no longer the one on her screen: she is shown the new one before she pays. */
class PriceChangedError extends Error {
  constructor(priceBdt) {
    super(`The price is now ৳${priceBdt.toLocaleString('en-US')}. Please check it and confirm again.`);
    this.code = 'PRICE_CHANGED';
  }
}

async function takenTimes(doctorId, date) {
  const rows = await db.sql(
    `SELECT time FROM appointments
     WHERE doctor_id = $1 AND date = $2 AND status IN ('requested','accepted')`,
    [doctorId, date],
  );
  return new Set(rows.map((r) => r.time));
}

/** Slots still free on a day, with today's already-passed times removed. */
async function freeSlots(doctorId, date) {
  const taken = await takenTimes(doctorId, date);
  const isToday = date === todayISO();
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  return doctorModel.SLOT_TIMES.filter((t) => {
    if (taken.has(t)) return false;
    if (!isToday) return true;
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m > nowMins + 30; // half an hour's notice
  });
}

/**
 * The next few working days that still have room — used to offer a way out.
 *
 * Every taken slot in the window comes back in one query, rather than one
 * query per day as before.
 */
async function nextOpenings(doctorId, fromDate, days = 14, limit = 6) {
  const start = new Date(`${fromDate}T00:00:00`);
  const end = new Date(start.getTime() + days * DAY);

  const rows = await db.sql(
    `SELECT date, time FROM appointments
     WHERE doctor_id = $1 AND status IN ('requested','accepted')
       AND date >= $2 AND date < $3`,
    [doctorId, iso(start), iso(end)],
  );
  const taken = new Set(rows.map((r) => `${r.date} ${r.time}`));

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const out = [];

  for (let i = 0; i < days && out.length < limit; i += 1) {
    const d = new Date(start.getTime() + i * DAY);
    if (d.getDay() === 0) continue;                 // clinic closed Sunday
    const date = iso(d);
    for (const time of doctorModel.SLOT_TIMES) {
      if (taken.has(`${date} ${time}`)) continue;
      if (date === todayISO()) {
        const [h, m] = time.split(':').map(Number);
        if (h * 60 + m <= nowMins + 30) continue;
      }
      out.push({ date, time });
      if (out.length >= limit) break;
    }
  }
  return out;
}

/**
 * Everything that has to be true before a slot can be taken, whether it is
 * being requested or paid for. Returns the clinician so the caller does not
 * look them up again.
 */
async function ensureSlotFree(doctorId, date, time) {
  const doctor = await doctorModel.find(doctorId);
  if (!doctor || doctor.verification !== 'verified') throw new NotBookableError('That clinician is no longer listed');
  if (doctor.status === 'away') throw new NotBookableError(`${doctor.name} is on leave right now`);
  if (!doctor.bookable) throw new NotBookableError(`${doctor.name}'s list is full`);
  if (!date || !time) throw new Error('A booking needs a date and a time');
  // "25:99" or "3am" used to be told "That time has just been taken"
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('That is not a valid date');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time))) throw new Error('That is not a valid time');
  if (date < todayISO()) throw new Error('That date has passed');

  const free = await freeSlots(doctorId, date);
  if (!free.includes(time)) throw new SlotTakenError(await nextOpenings(doctorId, date));
  return doctor;
}

/**
 * Who has this slot, asked while holding it: two people paying for the same
 * hour in the same second take turns here, so the second finds it taken.
 * The check above cannot promise that, because time passes between looking
 * and saving.
 */
async function holdSlot(t, doctorId, date, time) {
  await t.run('SELECT pg_advisory_xact_lock(41, hashtext($1))', [`${doctorId} ${date} ${time}`]);
  return t.one(
    `SELECT id FROM appointments WHERE doctor_id = $1 AND date = $2 AND time = $3
        AND status IN ('requested','accepted') LIMIT 1`,
    [doctorId, date, time],
  );
}

/**
 * The booking she made a moment ago for this very slot, if this is the same
 * press again. She is shown that booking; "just been taken", about her own
 * visit, would send her off to pay for another.
 */
async function justBooked(userId, doctorId, date, time, paid) {
  const row = await db.one(
    `SELECT id FROM appointments WHERE user_id = $1 AND doctor_id = $2 AND date = $3 AND time = $4
        AND status = $5 AND (paid_at IS NOT NULL) = $6 AND requested_at > now() - interval '10 minutes'`,
    [userId, doctorId, date, time, paid ? 'accepted' : 'requested', paid],
  );
  return row?.id ?? null;
}

/** How many unanswered requests this doctor received before this one. */
async function queuePosition(row) {
  if (row.status !== 'requested') return 0;
  const r = await db.one(
    `SELECT count(*) AS c FROM appointments
     WHERE doctor_id = $1 AND status = 'requested' AND requested_at < $2`,
    [row.doctor_id, row.requested_at],
  );
  return r.c + 1;
}

/** Days a request has gone unanswered — drives the "still waiting" nudge. */
function waitingDays(row) {
  if (row.status !== 'requested' || !row.requested_at) return 0;
  return Math.floor((Date.now() - new Date(row.requested_at).getTime()) / DAY);
}

/**
 * Rows are selected with the doctor joined and the queue position computed in
 * SQL, so building the DTO needs no further queries.
 */
const WITH_DOCTOR = `
  SELECT a.*, d.name AS doctor_name, d.specialty, d.qualification,
         (d.user_id IS NOT NULL AND d.verified_at IS NOT NULL) AS doctor_can_call,
         CASE WHEN a.status = 'requested' THEN
           (SELECT count(*) + 1 FROM appointments q
             WHERE q.doctor_id = a.doctor_id AND q.status = 'requested'
               AND q.requested_at < a.requested_at)
         ELSE 0 END AS queue_position,
         (SELECT count(*) FROM appointment_changes ch
           WHERE ch.appointment_id = a.id)                AS move_count,
         (SELECT ch.from_date || ' ' || COALESCE(ch.from_time, '')
            FROM appointment_changes ch
           WHERE ch.appointment_id = a.id
           ORDER BY ch.created_at DESC LIMIT 1)           AS last_moved_from
  FROM appointments a
  JOIN doctors d ON d.id = a.doctor_id
`;

function toDTO(row) {
  return {
    id: String(row.id),
    doctorId: String(row.doctor_id),
    doctorName: row.doctor_name ?? 'Unknown clinician',
    specialty: row.specialty ?? '',
    qualification: row.qualification ?? '',
    /** false for a clinician with no account here: there is nobody to press Call */
    doctorCanCall: Boolean(row.doctor_can_call),
    patientId: String(row.user_id),
    date: row.date,
    time: row.time,
    reason: row.reason,
    status: row.status,
    note: row.note || undefined,
    requestedAt: row.requested_at || undefined,
    respondedAt: row.responded_at || undefined,
    queuePosition: row.queue_position ?? 0,
    waitingDays: waitingDays(row),
    plan: row.plan || undefined,
    /** how long the visit she paid for is, when the clinician said */
    visitMinutes: row.visit_minutes || undefined,
    /** the date her messaging runs out, on a chat plan */
    chatUntil: row.chat_until || undefined,
    /*
     * Why it was cancelled, and by whom. `status = 'cancelled'` on its own is
     * the difference between "she found it too expensive" and "she went into
     * labour", and the clinic used to see only the empty slot.
     */
    cancellation: row.cancelled_at
      ? {
        by: row.cancelled_by,
        reason: row.cancel_reason,
        reasonLabel: CANCEL_REASONS[row.cancelled_by]?.[row.cancel_reason] ?? row.cancel_reason,
        note: row.cancel_note || undefined,
        at: row.cancelled_at,
      }
      : undefined,
    /** how many times it has been moved, and where from */
    moves: Number(row.move_count ?? 0),
    movedFrom: row.last_moved_from || undefined,
    payment: row.paid_at
      ? {
        /** what she pays, with the discount already off */
        feeBdt: row.fee_bdt,
        discountBdt: row.discount_bdt || undefined,
        method: row.payment_method,
        reference: row.payment_ref,
        paidAt: row.paid_at,
      }
      : undefined,
  };
}

/**
 * Why an appointment is being cancelled.
 *
 * Two vocabularies, because the two sides are not cancelling for the same
 * kinds of reason and offering a mother "clinic emergency" would be noise.
 * Free text is always available underneath; these exist so the clinic can
 * count something, which a text box alone never gives you.
 */
const CANCEL_REASONS = {
  mother: {
    unwell: 'I am unwell or in hospital',
    clash: 'Something clashed — work, childcare, travel',
    'no-transport': 'I cannot get there',
    cost: 'The cost is too much right now',
    'seen-elsewhere': 'I have been seen somewhere else',
    'no-longer-needed': 'I no longer need this appointment',
    other: 'Another reason',
  },
  doctor: {
    emergency: 'Called to an emergency',
    unwell: 'I am unwell',
    'clinic-closed': 'The clinic is closed that day',
    'wrong-specialty': 'This needs a different specialty',
    'needs-sooner': 'This should be seen sooner',
    other: 'Another reason',
  },
};

/** Payment rails a Bangladeshi clinic actually takes. */
const PAY_METHODS = ['bkash', 'nagad', 'card'];

/** The consultation alone, or the consultation plus some days of messaging. */
const PLANS = ['visit', 'visit-plus-chat'];

/**
 * A reference the mother can quote back to the clinic. Deliberately not
 * sequential — a guessable one would let anybody name somebody else's receipt.
 */
function paymentReference() {
  return `MC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

module.exports = {
  SlotTakenError,
  NotBookableError,
  freeSlots,
  nextOpenings,

  /* ------------------------------------------------ server-rendered views
   * The EJS pages (routes/web.js) render raw joined rows. They predate the
   * request flow and are kept working alongside it.
   */

  /*
   * `doctors({ specialty, availableOnly })` and `specialties()` lived here to
   * fill a dropdown and a checkbox on the EJS directory, and ordered what
   * came back by rating alone. Both pages rank through doctorModel.recommend
   * now, which reads the same four things those controls exposed and weighs
   * them against each other, so there is nothing left for a filter to do.
   */

  async forUser(userId) {
    return db.sql(`
      SELECT a.*, d.name AS doctor_name, d.specialty, d.qualification
      FROM appointments a JOIN doctors d ON d.id = a.doctor_id
      WHERE a.user_id = $1
      ORDER BY CASE a.status WHEN 'requested' THEN 0 WHEN 'accepted' THEN 1
                             WHEN 'completed' THEN 2 ELSE 3 END, a.date ASC
    `, [userId]);
  },

  visitDates,

  /** { last_visit, next_visit } with any doctor; null where there is none. */
  async lastAndNext(userId) {
    return db.one(visitDates('$1'), [userId]);
  },

  async upcoming(userId, limit = 3) {
    return db.sql(`
      SELECT a.*, d.name AS doctor_name, d.specialty, d.qualification
      FROM appointments a JOIN doctors d ON d.id = a.doctor_id
      WHERE a.user_id = $1 AND a.status = 'accepted'
      ORDER BY a.date ASC LIMIT $2
    `, [userId, limit]);
  },

  /** Booked at the desk, so it is confirmed the moment it is written. */
  async book(userId, { doctor_id, date, time, reason }) {
    const reasonText = cleanReason(reason, 'Antenatal appointment');
    await db.run(
      `INSERT INTO appointments (user_id, doctor_id, date, time, reason, status, requested_at)
       VALUES ($1,$2,$3,$4,$5,'accepted',now())`,
      [userId, doctor_id, date, time, reasonText],
    );
  },

  async cancel(id) {
    await db.run("UPDATE appointments SET status = 'cancelled' WHERE id = $1", [id]);
  },

  /* --------------------------------------------------- the request flow */

  /** Free times for a doctor on a given day. */
  async slots(doctorId, date) {
    return { date, times: await freeSlots(doctorId, date) };
  },

  /** The mother's own requests, shaped for the React client. */
  async requestsFor(userId) {
    const rows = await db.sql(`${WITH_DOCTOR} WHERE a.user_id = $1 ORDER BY a.date ASC, a.time ASC`,
      [userId]);
    return rows.map(toDTO);
  },

  /** A doctor's inbox — oldest unanswered request first. */
  async forDoctor(doctorId) {
    const rows = await db.sql(
      `${WITH_DOCTOR} WHERE a.doctor_id = $1
       ORDER BY CASE a.status WHEN 'requested' THEN 0 ELSE 1 END, a.requested_at ASC`,
      [doctorId],
    );
    return rows.map(toDTO);
  },

  async find(id) {
    const row = await db.one(`${WITH_DOCTOR} WHERE a.id = $1`, [id]);
    return row ? toDTO(row) : null;
  },

  /**
   * Send a request. Refuses when the doctor cannot take her at all, and when
   * the slot went while she was choosing — in both cases with somewhere to go
   * next, because a bare error leaves her stuck.
   */
  async request(userId, doctorId, { date, time, reason }) {
    const reasonText = cleanReason(reason, 'Antenatal appointment');
    let doctor;
    try { doctor = await ensureSlotFree(doctorId, date, time); }
    catch (err) {
      const again = err.code === 'SLOT_TAKEN' && await justBooked(userId, doctorId, date, time, false);
      if (again) return this.find(again);
      throw err;
    }

    // one open request per doctor keeps the queue honest
    const dup = await db.one(
      "SELECT 1 FROM appointments WHERE user_id = $1 AND doctor_id = $2 AND status = 'requested'",
      [userId, doctorId],
    );
    if (dup) throw new NotBookableError(`You already have a request waiting with ${doctor.name}`);

    const row = await db.tx(async (t) => (await holdSlot(t, doctorId, date, time) ? null : t.one(
      `INSERT INTO appointments (user_id, doctor_id, date, time, reason, status, requested_at)
       VALUES ($1,$2,$3,$4,$5,'requested',$6) RETURNING id`,
      [userId, doctorId, date, time, reasonText, new Date().toISOString()],
    )));
    if (!row) {
      const again = await justBooked(userId, doctorId, date, time, false);
      if (again) return this.find(again);
      throw new SlotTakenError(await nextOpenings(doctorId, date));
    }
    // booking with someone she previously left resumes that pairing rather
    // than leaving an ended relationship sitting under an active appointment
    await careEndingModel.resume(userId, doctorId);
    return this.find(row.id);
  },

  /**
   * A paid booking. Unlike {@link request}, this comes back confirmed: the
   * consultation fee buys the slot outright, so there is no queue to sit in
   * and no acceptance to wait for.
   *
   * NOTE: no payment gateway is connected. This records the method and issues
   * a reference so the appointment and the clinician's diary are real, but no
   * money moves and no card details are taken anywhere in this flow. The fee
   * is read from the clinician rather than from the request, so a tampered
   * body cannot buy a consultant's slot at a junior's price.
   *
   * Care Plus takes something off the visit. `expectBdt` is the price her
   * screen showed; if the real one differs (the plan ended, or another tab
   * used the last discount) nothing is booked and she is told the new price.
   */
  async bookPaid(userId, doctorId, {
    date, time, reason, method, plan, expectBdt,
  }) {
    const reasonText = cleanReason(reason, 'Paid consultation');
    const pay = String(method || '').toLowerCase();
    if (!PAY_METHODS.includes(pay)) throw new Error('Choose how you want to pay');

    const chosen = String(plan || 'visit');
    if (!PLANS.includes(chosen)) throw new Error('Choose what you are booking');

    let doctor;
    try { doctor = await ensureSlotFree(doctorId, date, time); }
    catch (err) {
      // the first press may have taken the slot, or the last place on the list
      const again = ['SLOT_TAKEN', 'NOT_BOOKABLE'].includes(err.code) && /^\d{4}-\d{2}-\d{2}$/.test(String(date))
        && await justBooked(userId, doctorId, date, time, true);
      if (again) return this.find(again);
      throw err;
    }
    // priced from the clinician, never from the request body
    const prices = doctorModel.plansFor(doctor);
    const now = new Date().toISOString();

    // the days of chat run from the visit, not from the moment she paid —
    // the point of it is the questions that come *after* being seen
    const chatUntil = chosen === 'visit-plus-chat'
      ? iso(new Date(new Date(`${date}T00:00:00`).getTime() + doctor.chatDays * DAY))
      : null;

    const write = async (q, off) => {
      if (await holdSlot(q, doctorId, date, time)) return { taken: true };
      const price = prices[chosen].priceBdt - off;
      if (expectBdt !== undefined && expectBdt !== null && Number(expectBdt) !== price) return { price };
      return q.one(
        `INSERT INTO appointments
           (user_id, doctor_id, date, time, reason, status,
            requested_at, responded_at, note,
            fee_bdt, payment_method, payment_ref, paid_at, plan, chat_until, visit_minutes${off ? ', discount_bdt' : ''})
         VALUES ($1,$2,$3,$4,$5,'accepted',$6,$6,$7,$8,$9,$10,$6,$11,$12,$13${off ? ',$14' : ''})
         RETURNING id`,
        [userId, doctorId, date, time, reasonText, now,
          'Confirmed on payment of the consultation fee',
          price, pay, paymentReference(), chosen, chatUntil, doctor.visitMinutes, ...(off ? [off] : [])],
      );
    };
    // with a discount, her bookings wait for each other here, so two a month is two
    const row = await aiPlanModel.visitDiscount(userId)
      ? await db.tx(async (t) => {
        await t.run('SELECT pg_advisory_xact_lock(40, $1)', [userId]);
        const rule = await aiPlanModel.visitDiscount(userId, t);
        return write(t, rule?.left ? discountOn(rule, prices.visit.priceBdt) : 0);
      })
      : await db.tx((t) => write(t, 0));
    if (row.taken) {
      const again = await justBooked(userId, doctorId, date, time, true);
      if (again) return this.find(again);
      throw new SlotTakenError(await nextOpenings(doctorId, date));
    }
    if (!row.id) throw new PriceChangedError(row.price);
    await careEndingModel.resume(userId, doctorId);
    return this.find(row.id);
  },

  /**
   * Is her chat with this clinician live right now?
   *
   * True while any 'visit-plus-chat' booking with them still has days on it.
   * Read on every message she sends, so it is one indexed lookup.
   */
  async chatOpen(userId, doctorId) {
    const row = await db.one(
      `SELECT max(chat_until) AS until FROM appointments
       WHERE user_id = $1 AND doctor_id = $2
         AND plan = 'visit-plus-chat' AND chat_until >= ${careEndingModel.TODAY}
         AND status IN ('accepted','completed')`,
      [userId, doctorId],
    );
    return row && row.until ? { open: true, until: row.until } : { open: false, until: null };
  },

  /**
   * Confirmed visits starting within the next `minutes`, for the clinician's
   * "ready your meeting link" nudge. Ordered soonest first.
   */
  async imminentForDoctor(doctorId, minutes = 60) {
    const rows = await db.sql(`
      SELECT a.*, u.name AS patient_name,
             d.name AS doctor_name, d.specialty, d.qualification,
             0 AS queue_position
      FROM appointments a
      JOIN users u   ON u.id = a.user_id
      JOIN doctors d ON d.id = a.doctor_id
      WHERE a.doctor_id = $1 AND a.status = 'accepted' AND a.time IS NOT NULL
        AND (a.date + a.time::time) BETWEEN now() - interval '15 minutes'
                                        AND now() + ($2 || ' minutes')::interval
      ORDER BY a.date, a.time
    `, [doctorId, String(minutes)]);

    return rows.map((r) => ({
      ...toDTO(r),
      patientName: r.patient_name,
      startsAt: `${r.date}T${r.time}`,
    }));
  },

  /** The doctor answers. A decline carries a reason the mother will read. */
  async respond(id, status, note, doctorId) {
    if (!['accepted', 'declined'].includes(status)) throw new Error(`Cannot set status ${status}`);
    const row = await db.one(
      `SELECT * FROM appointments WHERE id = $1${doctorId ? ' AND doctor_id = $2' : ''}`,
      doctorId ? [id, doctorId] : [id],
    );
    if (!row) return null;
    if (row.status !== 'requested') throw new Error('That request has already been answered');

    await db.run(
      'UPDATE appointments SET status = $2, note = $3, responded_at = now() WHERE id = $1',
      [id, status, note || null],
    );
    return this.find(id);
  },

  /** The mother withdraws, which frees the slot again. */
  async withdraw(id, userId) {
    return this.cancelWithReason(id, {
      by: 'mother', userId, reason: 'other', note: null,
    });
  },

  /* ------------------------------------------ rescheduling & cancelling */

  CANCEL_REASONS,
  MOVE_LIMIT,

  /** The reason list for one side, shaped for a client to render. */
  cancelReasons(side) {
    const set = CANCEL_REASONS[side] || CANCEL_REASONS.mother;
    return Object.entries(set).map(([key, label]) => ({ key, label }));
  },

  /**
   * Move an appointment to a different slot.
   *
   * Both sides can do it, and the rules are almost the same — the difference
   * is that a mother is limited to MOVE_LIMIT moves before she has to talk to
   * the clinic, and a clinician is not. Without that, an appointment can be
   * pushed indefinitely and the queue position it holds becomes meaningless
   * to everybody behind it.
   *
   * A paid, confirmed booking stays confirmed through a move: she has already
   * paid for the consultation, and making her pay again to change the day
   * would be a charge for the clinic's convenience.
   */
  async reschedule(id, {
    by, userId, doctorId, date, time, reason,
  }) {
    if (!['mother', 'doctor'].includes(by)) throw new Error(`Unknown side: ${by}`);

    const row = by === 'mother'
      ? await db.one('SELECT * FROM appointments WHERE id = $1 AND user_id = $2', [id, userId])
      : await db.one('SELECT * FROM appointments WHERE id = $1 AND doctor_id = $2', [id, doctorId]);
    if (!row) return null;

    if (!OPEN.includes(row.status)) {
      throw new NotBookableError('Only an open appointment can be moved');
    }
    if (row.date === date && row.time === time) {
      throw new NotBookableError('That is the slot it is already in');
    }

    if (by === 'mother') {
      const { c } = await db.one(
        'SELECT count(*) AS c FROM appointment_changes WHERE appointment_id = $1 AND moved_by = $2',
        [id, 'mother'],
      );
      if (Number(c) >= MOVE_LIMIT) {
        throw new NotBookableError(
          `This appointment has already been moved ${MOVE_LIMIT} times — please message the clinic instead`,
        );
      }
    }

    // the same check a new booking gets: the clinician must still be taking
    // people, the date must not have passed, and the slot must be free
    await ensureSlotFree(row.doctor_id, date, time);

    const moved = await db.tx(async (t) => {
      if (await holdSlot(t, row.doctor_id, date, time)) return false;
      await t.run(
        `INSERT INTO appointment_changes
           (appointment_id, moved_by, from_date, from_time, to_date, to_time, reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, by, row.date, row.time, date, time,
          String(reason || '').trim().slice(0, 500) || null],
      );
      /*
       * A clinician moving a confirmed visit puts it back to 'requested': the
       * mother agreed to a time, and a different time is a different
       * agreement. She sees it as something to confirm rather than finding
       * out at the door.
       */
      const status = by === 'doctor' && row.status === 'accepted' && !row.paid_at
        ? 'requested'
        : row.status;
      await t.run(
        'UPDATE appointments SET date = $2, time = $3, status = $4 WHERE id = $1',
        [id, date, time, status],
      );
      return true;
    });
    if (!moved) {
      const now = await db.one('SELECT date, time FROM appointments WHERE id = $1', [id]);
      if (now?.date !== date || now?.time !== time) throw new SlotTakenError(await nextOpenings(row.doctor_id, date));
    }
    return this.find(id);
  },

  /**
   * Cancel with a reason, from either side.
   *
   * Replaces a bare `status = 'cancelled'` that recorded nothing at all. The
   * reason has to come from that side's list so it can be counted; the note
   * is free text and optional.
   */
  async cancelWithReason(id, {
    by, userId, doctorId, reason, note,
  }) {
    if (!['mother', 'doctor'].includes(by)) throw new Error(`Unknown side: ${by}`);
    if (!CANCEL_REASONS[by][reason]) {
      throw new NotBookableError('Choose a reason for the cancellation');
    }

    const row = by === 'mother'
      ? await db.one('SELECT * FROM appointments WHERE id = $1 AND user_id = $2', [id, userId])
      : await db.one('SELECT * FROM appointments WHERE id = $1 AND doctor_id = $2', [id, doctorId]);
    if (!row) return null;
    if (!OPEN.includes(row.status)) throw new NotBookableError('That appointment is already closed');

    await db.run(
      `UPDATE appointments
          SET status = 'cancelled', responded_at = now(), cancelled_at = now(),
              cancelled_by = $2, cancel_reason = $3, cancel_note = $4
        WHERE id = $1`,
      [id, by, reason, String(note || '').trim().slice(0, 1000) || null],
    );
    return this.find(id);
  },

  /** Every move an appointment has been through, oldest first. */
  async changes(id) {
    const rows = await db.sql(
      'SELECT * FROM appointment_changes WHERE appointment_id = $1 ORDER BY created_at ASC',
      [id],
    );
    return rows.map((r) => ({
      id: String(r.id),
      movedBy: r.moved_by,
      from: { date: r.from_date, time: r.from_time },
      to: { date: r.to_date, time: r.to_time },
      reason: r.reason || undefined,
      at: r.created_at,
    }));
  },
};
