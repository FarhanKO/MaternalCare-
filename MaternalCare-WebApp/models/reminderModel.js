/**
 * Reminder Model — appointments & reminders created by the mother, or
 * scheduled for her by a clinician.
 */
const { randomUUID } = require('crypto');
const db = require('../config/db');

const KINDS = ['medicine', 'doctor', 'test', 'exercise', 'vaccination'];
const REPEATS = ['once', 'daily', 'weekly'];
/** How many days one series may hold — four months of a daily routine. */
const SERIES_MAX = 120;
const SERIES_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** Postgres "undefined column": series_id before migration 0027 is applied. */
const NO_COLUMN = '42703';

const toDTO = (r) => ({
  id: String(r.id),
  kind: r.kind,
  title: r.title,
  note: r.note || undefined,
  at: r.due_at,
  repeat: r.repeat,
  // set when a clinician scheduled this for the mother
  assignedBy: r.assigned_by || undefined,
  // which clinician, as an id: decides who may remove it
  assignedDoctorId: r.assigned_doctor_id == null ? undefined : String(r.assigned_doctor_id),
  // the days of one multi-day reminder share this (migration 0027)
  seriesId: r.series_id || undefined,
});

/**
 * Checks everything a reminder carries and returns it cleaned up. Who assigned
 * it is never read from here: that comes from the signed-in clinician, so it
 * cannot be typed in by whoever is calling.
 */
function validate({ kind, title, note, at, repeat = 'once' }) {
  if (!KINDS.includes(kind)) throw new Error(`Unknown reminder kind: ${kind}`);
  if (!REPEATS.includes(repeat)) throw new Error(`Unknown repeat: ${repeat}`);
  const titleText = String(title || '').trim();
  // "   " passed the old check and saved a reminder with no title
  if (!titleText || !at) throw new Error('Reminder needs a title and a due time');
  const due = new Date(at);
  if (Number.isNaN(due.getTime())) throw new Error('That due time is not a real date and time');
  // a one-off in the past would never fire; a repeating one simply starts there
  if (repeat === 'once' && due.getTime() < Date.now() - 5 * 60 * 1000) {
    throw new Error('That time has already passed');
  }
  const noteText = String(note || '').trim();
  if (titleText.length > 160) throw new Error('Reminder titles must be 160 characters or fewer');
  if (noteText.length > 1000) throw new Error('Reminder notes must be 1,000 characters or fewer');
  return {
    kind, title: titleText, note: noteText || null, at: due.toISOString(), repeat,
  };
}

module.exports = {
  KINDS,
  SERIES_MAX,

  /** Soonest first — the ordering the dashboard card relies on. */
  async all(userId) {
    const rows = await db.sql(
      'SELECT * FROM reminders WHERE user_id = $1 ORDER BY due_at ASC', [userId],
    );
    return rows.map(toDTO);
  },

  /** She pressed "Taken" or "Done" for the time `at`; `undo` takes it back. */
  async done(id, userId, at, undo = false) {
    const when = new Date(at);
    if (Number.isNaN(when.getTime()) || when.getTime() > Date.now() + 86_400_000) throw new Error('That is not a time this reminder was due');
    if (!(await this.find(id, userId))) return false;
    if (undo) await db.run('DELETE FROM reminder_done WHERE reminder_id = $1 AND occurrence_at = $2', [id, when]);
    else await db.run('INSERT INTO reminder_done (reminder_id, occurrence_at) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, when]);
    return true;
  },

  /** When each of hers was last marked done, by reminder id. */
  async lastDone(userId) {
    try {
      const rows = await db.sql(
        `SELECT d.reminder_id, max(d.done_at) AS at FROM reminder_done d JOIN reminders r ON r.id = d.reminder_id
          WHERE r.user_id = $1 GROUP BY d.reminder_id`, [userId],
      );
      return new Map(rows.map((r) => [String(r.reminder_id), r.at]));
    } catch (err) {
      if (err.code === '42P01') return new Map();      // before migration 0052
      throw err;
    }
  },

  /** Only what is still ahead, keeping the last hour visible. */
  async upcoming(userId) {
    const rows = await db.sql(
      `SELECT * FROM reminders
       WHERE user_id = $1 AND due_at >= now() - interval '1 hour'
       ORDER BY due_at ASC`,
      [userId],
    );
    return rows.map(toDTO);
  },

  /** With `userId`, only her own — another account's reminder is "not found". */
  async find(id, userId) {
    const row = userId === undefined
      ? await db.one('SELECT * FROM reminders WHERE id = $1', [id])
      : await db.one('SELECT * FROM reminders WHERE id = $1 AND user_id = $2', [id, userId]);
    return row ? toDTO(row) : null;
  },

  /**
   * One she sets for herself. Anything else in the body — `assignedBy`
   * included — is ignored: a reminder only carries a clinician's name when a
   * clinician assigned it.
   */
  async create(userId, item) {
    const r = validate(item || {});
    const row = await db.insert(
      `INSERT INTO reminders (user_id, kind, title, note, due_at, repeat)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [userId, r.kind, r.title, r.note, r.at, r.repeat],
    );
    return toDTO(row);
  },

  /**
   * The same reminder on several days — days she picked, or every chosen
   * weekday in a range. Each day is its own one-off row, so push delivery and
   * the clinician's view treat it like any other reminder; `seriesId` ties
   * them together so the app shows one entry and can remove them together.
   * All of them land, or none.
   */
  async createSeries(userId, {
    kind, title, note, times, seriesId,
  }) {
    if (!Array.isArray(times) || times.length === 0) throw new Error('Pick at least one day');
    if (times.length > SERIES_MAX) throw new Error(`A reminder can repeat on at most ${SERIES_MAX} days`);
    const id = String(seriesId || '');
    if (!SERIES_ID.test(id)) throw new Error('That reminder series has an invalid id');
    const days = times.map((at) => validate({ kind, title, note, at, repeat: 'once' }));
    const dues = [...new Set(days.map((d) => d.at))].sort();
    const r = days[0];

    const insertAll = (withSeries) => db.tx(async (t) => {
      const rows = [];
      for (const due of dues) {
        const [row] = withSeries
          ? await t.sql(
            `INSERT INTO reminders (user_id, kind, title, note, due_at, repeat, series_id)
             VALUES ($1,$2,$3,$4,$5,'once',$6) RETURNING *`,
            [userId, r.kind, r.title, r.note, due, id],
          )
          : await t.sql(
            `INSERT INTO reminders (user_id, kind, title, note, due_at, repeat)
             VALUES ($1,$2,$3,$4,$5,'once') RETURNING *`,
            [userId, r.kind, r.title, r.note, due],
          );
        rows.push(toDTO(row));
      }
      return rows;
    });

    try {
      return await insertAll(true);
    } catch (err) {
      // before 0027 is applied the days are still saved, just not grouped
      if (err.code !== NO_COLUMN) throw err;
      return insertAll(false);
    }
  },

  /**
   * Several at once, inside the caller's transaction: what a prescription sets
   * (prescriptionModel). `list` is { kind, title, note, repeat, times }. More
   * than one time makes a series. One she already has is not added again.
   */
  async addAll(t, userId, list) {
    for (const item of list) {
      const days = item.times.map((at) => validate({ ...item, at }));
      const series = days.length > 1 ? `p${randomUUID()}` : null;
      const [r] = days;
      await t.run(
        `INSERT INTO reminders (user_id, kind, title, note, due_at, repeat, series_id)
         SELECT $1, $2, $3, $4, due, $5, $6 FROM unnest($7::timestamptz[]) AS due
          WHERE NOT EXISTS (SELECT 1 FROM reminders x WHERE x.user_id = $1 AND x.kind = $2 AND lower(x.title) = lower($3) AND x.due_at = due)`,
        [userId, r.kind, r.title, r.note, r.repeat, series, days.map((d) => d.at)],
      );
    }
  },

  /**
   * Every day of a series she made. A series is always her own — clinicians
   * assign single reminders — so assigned rows are never touched here.
   */
  async removeSeries(seriesId, userId) {
    if (!SERIES_ID.test(String(seriesId || ''))) return 0;
    try {
      return await db.run(
        'DELETE FROM reminders WHERE series_id = $1 AND user_id = $2 AND assigned_by IS NULL',
        [seriesId, userId],
      );
    } catch (err) {
      if (err.code === NO_COLUMN) return 0;
      throw err;
    }
  },

  /**
   * One a clinician puts on her schedule. The name and id are the signed-in
   * clinician's own, taken from their profile by the caller.
   */
  async assign(userId, doctor, item) {
    if (!doctor || !doctor.id || !doctor.name) throw new Error('No clinician to assign this from');
    const r = validate(item || {});
    const row = await db.insert(
      `INSERT INTO reminders (user_id, kind, title, note, due_at, repeat, assigned_by, assigned_doctor_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [userId, r.kind, r.title, r.note, r.at, r.repeat, String(doctor.name).slice(0, 80), doctor.id],
    );
    return toDTO(row);
  },

  /**
   * What clinicians have put on her schedule and is still ahead — the
   * clinician's view. Her own reminders are hers and are not shown to them.
   */
  async assignedFor(userId) {
    const rows = await db.sql(
      `SELECT * FROM reminders
       WHERE user_id = $1 AND assigned_by IS NOT NULL
         AND (repeat <> 'once' OR due_at >= now() - interval '1 hour')
       ORDER BY due_at ASC`,
      [userId],
    );
    return rows.map(toDTO);
  },

  /** The raw row, for deciding who may remove it. Scoped to her. */
  async findRow(id, userId) {
    return db.one('SELECT * FROM reminders WHERE id = $1 AND user_id = $2', [id, userId]);
  },

  /** A clinician removing one they assigned — never anyone else's. */
  async removeAssigned(id, userId, doctorId) {
    const n = await db.run(
      'DELETE FROM reminders WHERE id = $1 AND user_id = $2 AND assigned_doctor_id = $3',
      [id, userId, doctorId],
    );
    return n > 0;
  },

  /** Scoped to the owner so one account cannot delete another's reminders. */
  async remove(id, userId) {
    if (userId === undefined) {
      await db.run('DELETE FROM reminders WHERE id = $1', [id]);
      return;
    }
    await db.run('DELETE FROM reminders WHERE id = $1 AND user_id = $2', [id, userId]);
  },

  /** The single next thing due — surfaced on the dashboard card. */
  async next(userId) {
    const [first] = await this.upcoming(userId);
    return first || null;
  },
};
