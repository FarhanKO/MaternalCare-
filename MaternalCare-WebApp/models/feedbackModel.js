/**
 * Feedback Model — what users say about the app, for the admin to read.
 *
 * Separate from messages (those go to a clinician) and from content_reports
 * (those are about somebody else's post). Only an admin reads this.
 */
const db = require('../config/db');

const KINDS = ['problem', 'idea', 'praise', 'other'];
const MIN_LENGTH = 10;
const MAX_LENGTH = 1000;
/** The most one admin page load returns, newest first. */
const LIST_LIMIT = 200;

const invalid = (field, message) => Object.assign(new Error(message), {
  code: 'INVALID_FEEDBACK', field,
});

const toDTO = (r) => ({
  id: String(r.id),
  kind: r.kind,
  message: r.message,
  createdAt: r.created_at,
  readAt: r.read_at ?? null,
  from: { name: r.name, email: r.email ?? null, role: r.role },
});

module.exports = {
  KINDS,

  async create(userId, { kind, message } = {}) {
    if (!KINDS.includes(kind)) throw invalid('kind', 'Choose what your feedback is about');
    const text = typeof message === 'string' ? message.trim() : '';
    if (text.length < MIN_LENGTH) throw invalid('message', 'Please write a little more');
    if (text.length > MAX_LENGTH) {
      throw invalid('message', `Please keep it under ${MAX_LENGTH} characters`);
    }
    const row = await db.insert(
      'INSERT INTO feedback (user_id, kind, message) VALUES ($1, $2, $3) RETURNING id, created_at',
      [userId, kind, text],
    );
    return { id: String(row.id), createdAt: row.created_at };
  },

  /** Newest first. `unread` narrows it to what no admin has marked read. */
  async list({ unread = false } = {}) {
    const rows = await db.sql(
      `SELECT f.id, f.kind, f.message, f.created_at, f.read_at,
              u.name, u.email, u.role
         FROM feedback f JOIN users u ON u.id = f.user_id
        ${unread ? 'WHERE f.read_at IS NULL' : ''}
        ORDER BY f.created_at DESC, f.id DESC
        LIMIT ${LIST_LIMIT}`,
    );
    return rows.map(toDTO);
  },

  async unreadCount() {
    const row = await db.one('SELECT count(*) AS n FROM feedback WHERE read_at IS NULL');
    return row.n;
  },

  /** False when there is no such feedback. Marking twice keeps the first reader. */
  async markRead(id, adminId) {
    const n = await db.run(
      `UPDATE feedback SET read_at = COALESCE(read_at, now()), read_by = COALESCE(read_by, $2)
        WHERE id = $1`,
      [id, adminId],
    );
    return n > 0;
  },
};
