/**
 * Reminder Model — appointments & reminders created by the mother, or
 * scheduled for her by a clinician.
 */
const db = require('../config/db');

const KINDS = ['medicine', 'doctor', 'test', 'exercise', 'vaccination'];
const REPEATS = ['once', 'daily', 'weekly'];

const toDTO = (r) => ({
  id: String(r.id),
  kind: r.kind,
  title: r.title,
  note: r.note || undefined,
  at: r.due_at,
  repeat: r.repeat,
  // set when a clinician scheduled this for the mother
  assignedBy: r.assigned_by || undefined,
});

module.exports = {
  KINDS,

  /** Soonest first — the ordering the dashboard card relies on. */
  async all(userId) {
    const rows = await db.sql(
      'SELECT * FROM reminders WHERE user_id = $1 ORDER BY due_at ASC', [userId],
    );
    return rows.map(toDTO);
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

  async create(userId, { kind, title, note, at, repeat = 'once', assignedBy = null }) {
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
    const assignedText = String(assignedBy || '').trim();
    if (assignedText.length > 80) throw new Error('The assigning clinician name is too long');

    const row = await db.insert(
      `INSERT INTO reminders (user_id, kind, title, note, due_at, repeat, assigned_by, assigned_doctor_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [userId, r.kind, r.title, r.note, r.at, r.repeat, String(doctor.name).slice(0, 80), doctor.id],
    );
    return toDTO(row);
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
  /**
   * One a clinician puts on her schedule. The name and id are the signed-in
   * clinician's own, taken from their profile by the caller.
   */
  async assign(userId, doctor, item) {
    if (!doctor || !doctor.id || !doctor.name) throw new Error('No clinician to assign this from');
    const r = validate(item || {});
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

