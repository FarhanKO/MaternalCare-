/**
 * Conduct Model — hidden ratings between a mother and her doctor.
 *
 * Either may rate the other after a visit or a call. Nobody but an admin
 * reads them: honest feedback about the person who treats you, or the person
 * you treat, is only given when it cannot come back to you.
 */
const db = require('../config/db');

const MAX_COMMENT = 1000;
/** The most one admin page load returns, newest first. */
const LIST_LIMIT = 200;

/**
 * What can be ticked, and by whom. `violation` marks behaviour an admin has
 * to look at, as opposed to a visit that merely went badly.
 */
const CONCERNS = {
  disrespectful: { label: 'Rude or disrespectful', violation: true, by: ['mother', 'doctor'] },
  harassment: { label: 'Threats or harassment', violation: true, by: ['mother', 'doctor'] },
  privacy: { label: 'Shared private information', violation: true, by: ['mother', 'doctor'] },
  unsafe: { label: 'Careless or unsafe advice', violation: true, by: ['mother'] },
  misuse: { label: 'Misused messages or bookings', violation: true, by: ['doctor'] },
  'no-show': { label: 'Did not attend', violation: false, by: ['mother', 'doctor'] },
};

const invalid = (field, message) => Object.assign(new Error(message), {
  code: 'INVALID_RATING', field,
});

const isViolation = (r) => r.concerns.some((c) => CONCERNS[c]?.violation);

/** Something an admin should look at: a violation, or a very low rating. */
const NEEDS_REVIEW = `(r.stars <= 2 OR r.concerns && ARRAY[${
  Object.entries(CONCERNS).filter(([, c]) => c.violation).map(([key]) => `'${key}'`).join(', ')
}]::text[])`;

const toDTO = (r) => ({
  id: String(r.id),
  author: r.author,
  from: r.author === 'mother' ? r.mother_name : r.doctor_name,
  about: r.author === 'mother' ? r.doctor_name : r.mother_name,
  stars: r.stars,
  concerns: r.concerns.map((key) => ({ key, label: CONCERNS[key]?.label ?? key, violation: Boolean(CONCERNS[key]?.violation) })),
  violation: isViolation(r),
  comment: r.comment || '',
  createdAt: r.created_at,
  reviewedAt: r.reviewed_at ?? null,
  reviewedBy: r.reviewer_name ?? null,
  reviewNote: r.review_note ?? null,
});

/**
 * Whether these two have met: a visit that was accepted or held, or a call
 * that was answered. Without it anyone could rate any doctor on the list.
 */
async function haveMet(motherId, doctorId) {
  return Boolean(await db.one(
    `SELECT 1 WHERE EXISTS (
       SELECT 1 FROM appointments
        WHERE user_id = $1 AND doctor_id = $2 AND status IN ('accepted', 'completed'))
     OR EXISTS (
       SELECT 1 FROM video_calls
        WHERE mother_id = $1 AND doctor_id = $2 AND answered_at IS NOT NULL)`,
    [motherId, doctorId],
  ));
}

module.exports = {
  CONCERNS,

  /** What the rating form needs: may they, what can be ticked, their last one. */
  async form(author, { motherId, doctorId }) {
    const [met, last] = await Promise.all([
      haveMet(motherId, doctorId),
      db.one(
        `SELECT stars, created_at FROM conduct_ratings
          WHERE author = $1 AND mother_id = $2 AND doctor_id = $3
          ORDER BY created_at DESC, id DESC LIMIT 1`,
        [author, motherId, doctorId],
      ),
    ]);
    return {
      mayRate: met,
      concerns: Object.keys(CONCERNS).filter((key) => CONCERNS[key].by.includes(author)),
      last: last ? { stars: last.stars, createdAt: last.created_at } : null,
    };
  },

  async create(author, { motherId, doctorId }, { stars, concerns = [], comment } = {}) {
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw invalid('stars', 'Choose from one to five stars');
    }
    if (!Array.isArray(concerns)
      || concerns.some((c) => !Object.hasOwn(CONCERNS, c) || !CONCERNS[c].by.includes(author))) {
      throw invalid('concerns', 'Choose from the list');
    }
    const text = typeof comment === 'string' ? comment.trim() : '';
    if (text.length > MAX_COMMENT) {
      throw invalid('comment', `Please keep it under ${MAX_COMMENT} characters`);
    }
    if (!await haveMet(motherId, doctorId)) {
      throw invalid('stars', 'You can rate each other after an accepted visit or a call');
    }
    const row = await db.insert(
      `INSERT INTO conduct_ratings (author, mother_id, doctor_id, stars, concerns, comment)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at`,
      [author, motherId, doctorId, stars, [...new Set(concerns)], text || null],
    );
    return { id: String(row.id), createdAt: row.created_at };
  },

  /* --------------------------------------------------- admin only */

  /** Newest first. `open` narrows it to what still needs an admin. */
  async list({ open = true } = {}) {
    const rows = await db.sql(
      `SELECT r.*, m.name AS mother_name, d.name AS doctor_name, a.name AS reviewer_name
         FROM conduct_ratings r
         JOIN users m   ON m.id = r.mother_id
         JOIN doctors d ON d.id = r.doctor_id
         LEFT JOIN users a ON a.id = r.reviewed_by
        ${open ? `WHERE r.reviewed_at IS NULL AND ${NEEDS_REVIEW}` : ''}
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT ${LIST_LIMIT}`,
    );
    return rows.map(toDTO);
  },

  async openCount() {
    const row = await db.one(
      `SELECT count(*) AS n FROM conduct_ratings r WHERE r.reviewed_at IS NULL AND ${NEEDS_REVIEW}`,
    );
    return row.n;
  },

  /** Everyone who has been rated, lowest average first. */
  async people() {
    const rows = await db.sql(
      `WITH newest AS (
         SELECT DISTINCT ON (author, mother_id, doctor_id) author, mother_id, doctor_id, stars
           FROM conduct_ratings ORDER BY author, mother_id, doctor_id, created_at DESC, id DESC
       ), about AS (
         SELECT CASE author WHEN 'mother' THEN 'doctor' ELSE 'mother' END AS role,
                CASE author WHEN 'mother' THEN doctor_id ELSE mother_id END AS person_id,
                round(avg(stars), 1)::float AS average, count(*) AS raters
           FROM newest GROUP BY 1, 2
       )
       SELECT p.*, COALESCE(d.name, u.name) AS name,
              (SELECT count(*) FROM conduct_ratings r
                WHERE r.author <> p.role
                  AND (CASE p.role WHEN 'doctor' THEN r.doctor_id ELSE r.mother_id END) = p.person_id
                  AND ${NEEDS_REVIEW}) AS concerns
         FROM about p
         LEFT JOIN doctors d ON p.role = 'doctor' AND d.id = p.person_id
         LEFT JOIN users u   ON p.role = 'mother' AND u.id = p.person_id
        ORDER BY p.average, concerns DESC, name
        LIMIT ${LIST_LIMIT}`,
    );
    return rows.map((r) => ({
      key: `${r.role}:${r.person_id}`, role: r.role, name: r.name,
      average: r.average, raters: r.raters, concerns: r.concerns,
    }));
  },

  /** False when there is no such rating, or an admin has already dealt with it. */
  async review(id, adminId, note) {
    const n = await db.run(
      `UPDATE conduct_ratings SET reviewed_at = now(), reviewed_by = $2, review_note = $3
        WHERE id = $1 AND reviewed_at IS NULL`,
      [id, adminId, String(note || '').trim().slice(0, 500) || null],
    );
    return n > 0;
  },
};
