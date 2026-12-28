/**
 * Admin Users Model — who has an account, for the admin page.
 *
 * Account details, dates, plans, payments and counts. What somebody logged,
 * wrote or uploaded is not read here: a number of entries is enough to answer
 * a support question, and the entries are between her and her doctor.
 */
const db = require('../config/db');
const { counted, LAST_SEEN, RUNNING } = require('./adminStatsModel');

const PAGE = 25;
const ROLES = ['mother', 'clinician', 'admin'];
const STAGES = ['planning', 'pregnant', 'new-mother', 'parent', 'loss', 'general'];
const STATES = {
  active: `u.deleted_at IS NULL AND u.suspended_at IS NULL AND ${LAST_SEEN} >= now() - interval '14 days'`,
  quiet: `u.deleted_at IS NULL AND u.suspended_at IS NULL AND COALESCE(${LAST_SEEN}, 'epoch') < now() - interval '14 days'`,
  suspended: 'u.suspended_at IS NOT NULL AND u.deleted_at IS NULL',
  leaving: 'u.deleted_at IS NOT NULL',
};
const SORTS = {
  newest: 'u.created_at DESC NULLS LAST, u.id DESC', seen: 'last_seen DESC NULLS LAST, u.id DESC', name: 'lower(u.name), u.id',
};
const PLAN = `(SELECT s.plan FROM subscriptions s WHERE s.user_id = u.id AND ${RUNNING} LIMIT 1)`;

const refuse = (message, field) => { throw Object.assign(new Error(message), { code: 'INVALID_ACTION', field }); };
const stateOf = (u) => (u.deleted_at ? 'leaving' : u.suspended_at ? 'suspended' : 'ok');
const toRow = (u) => ({
  id: String(u.id), name: u.name, email: u.email, phone: u.phone, role: u.role, stage: u.stage, language: u.language,
  joinedAt: u.created_at, lastSeenAt: u.last_seen, plan: u.plan ?? null, state: stateOf(u),
});

module.exports = {
  PAGE,

  async list({
    q = '', role, stage, plan, state, sort = 'newest', page = 1, demo = false,
  } = {}) {
    const args = [];
    const where = [counted('u', demo)];
    const add = (sql, value) => { args.push(value); where.push(sql.replaceAll('?', `$${args.length}`)); };
    // searching for a person finds them whether or not they are a demo account
    const words = String(q).trim().slice(0, 100);
    if (words) {
      where.shift();
      const like = `%${words.replace(/[\\%_]/g, '\\$&')}%`;
      add("(u.name ILIKE ? OR u.email ILIKE ? OR regexp_replace(COALESCE(u.phone, ''), '[^0-9+]', '', 'g') LIKE regexp_replace(?, '[ ()-]', '', 'g'))", like);
    }
    if (ROLES.includes(role)) add('u.role = ?', role);
    if (STAGES.includes(stage)) add('u.stage = ?', stage);
    if (plan === 'free') where.push(`u.role = 'mother' AND ${PLAN} IS NULL`);
    else if (plan === 'care' || plan === 'care-plus') add(`${PLAN} = ?`, plan);
    if (Object.hasOwn(STATES, state ?? '')) where.push(STATES[state]);
    const filter = where.join(' AND ') || 'TRUE';
    const at = Math.max(1, Math.min(10000, Math.trunc(Number(page)) || 1));
    const [rows, total] = await Promise.all([
      db.sql(
        `SELECT u.id, u.name, u.email, u.phone, u.role, u.stage, u.language, u.created_at, u.deleted_at, u.suspended_at, ${LAST_SEEN} AS last_seen, ${PLAN} AS plan
           FROM users u WHERE ${filter} ORDER BY ${Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.newest} LIMIT ${PAGE} OFFSET ${(at - 1) * PAGE}`, args,
      ),
      db.one(`SELECT count(*) AS n FROM users u WHERE ${filter}`, args),
    ]);
    return { users: rows.map(toRow), total: total.n, page: at, pages: Math.max(1, Math.ceil(total.n / PAGE)) };
  },

  async find(id) {
    const u = await db.one(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.stage, u.language, u.created_at, u.deleted_at, u.suspended_at, u.suspended_reason, u.purge_after, u.terms_version, u.terms_accepted_at,
              ${LAST_SEEN} AS last_seen, ${PLAN} AS plan, d.id AS doctor_id, d.specialty, d.verified_at, d.rejected_at
         FROM users u LEFT JOIN doctors d ON d.user_id = u.id WHERE u.id = $1`, [id],
    );
    if (!u) return null;
    const [counts, visits, plans, payments, devices] = await Promise.all([
      db.one(
        `SELECT (SELECT count(DISTINCT day) FROM active_days WHERE user_id = $1 AND day > CURRENT_DATE - 30) AS days,
                (SELECT count(*) FROM daily_logs WHERE user_id = $1) + (SELECT count(*) FROM vitals WHERE user_id = $1) + (SELECT count(*) FROM symptom_days WHERE user_id = $1)
                  + (SELECT count(*) FROM child_logs l JOIN children c ON c.id = l.child_id WHERE c.user_id = $1) AS entries,
                (SELECT count(*) FROM messages m LEFT JOIN doctors d ON d.id = m.doctor_id WHERE (m.sender = 'mother' AND m.user_id = $1) OR (m.sender = 'doctor' AND d.user_id = $1)) AS messages,
                (SELECT count(*) FROM posts WHERE user_id = $1) + (SELECT count(*) FROM post_comments WHERE user_id = $1) AS posts,
                (SELECT count(*) FROM documents WHERE user_id = $1) AS documents,
                (SELECT count(*) FROM feedback WHERE user_id = $1) AS feedback,
                (SELECT count(*) FROM content_reports r LEFT JOIN posts p ON p.id = r.post_id LEFT JOIN post_comments c ON c.id = r.comment_id WHERE COALESCE(p.user_id, c.user_id) = $1 AND r.state <> 'dismissed') AS reports`, [id],
      ),
      db.sql(
        `SELECT a.id, a.date, a.time, a.status, a.fee_bdt, a.payment_method, a.payment_ref, CASE WHEN a.user_id = $1 THEN d.name ELSE m.name END AS with
           FROM appointments a JOIN doctors d ON d.id = a.doctor_id JOIN users m ON m.id = a.user_id
          WHERE a.user_id = $1 OR d.user_id = $1 ORDER BY a.date DESC, a.id DESC LIMIT 10`, [id],
      ),
      db.sql('SELECT id, plan, status, requested_at, starts_at, ends_at FROM subscriptions WHERE user_id = $1 ORDER BY id DESC LIMIT 10', [id]),
      db.sql('SELECT id, paid_at, plan, months, amount_bdt, note FROM plan_payments WHERE user_id = $1 ORDER BY paid_at DESC LIMIT 20', [id]),
      db.one('SELECT count(*) AS n FROM sessions WHERE user_id = $1 AND expires_at > now()', [id]),
    ]);
    return {
      ...toRow(u),
      suspendedAt: u.suspended_at, suspendedReason: u.suspended_reason, purgeAfter: u.purge_after,
      termsVersion: u.terms_version, termsAcceptedAt: u.terms_accepted_at,
      doctor: u.doctor_id ? { id: String(u.doctor_id), specialty: u.specialty, verification: u.verified_at ? 'verified' : u.rejected_at ? 'rejected' : 'pending' } : null,
      counts,
      devices: devices.n,
      visits: visits.map((v) => ({
        id: String(v.id), date: v.date, time: v.time, status: v.status, feeBdt: v.fee_bdt, method: v.payment_method, ref: v.payment_ref, with: v.with,
      })),
      plans: plans.map((p) => ({
        id: String(p.id), plan: p.plan, status: p.status, requestedAt: p.requested_at, startsAt: p.starts_at, endsAt: p.ends_at,
      })),
      payments: payments.map((p) => ({
        id: String(p.id), paidAt: p.paid_at, plan: p.plan, months: p.months, amountBdt: p.amount_bdt, note: p.note,
      })),
    };
  },

  /** No sign-in, no open session, and for a doctor no new bookings, until restored. */
  async suspend(id, adminId, reason) {
    const why = String(reason || '').trim().slice(0, 300);
    if (why.length < 5) refuse('Write why, so another admin can understand it later', 'reason');
    await this.notAdmin(id);
    return db.tx(async (t) => {
      const u = await t.one('SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
      if (!u) return false;
      await t.run('UPDATE users SET suspended_at = now(), suspended_reason = $2, suspended_by = $3 WHERE id = $1', [id, why, adminId]);
      await t.run('DELETE FROM sessions WHERE user_id = $1', [id]);
      return true;
    });
  },

  /** Admins are added, removed and brought back in adminAccessModel, which asks for a password. */
  async notAdmin(id) {
    if ((await db.one('SELECT role FROM users WHERE id = $1', [id]))?.role === 'admin') refuse('Admins are managed under Admins');
  },

  async restore(id) {
    await this.notAdmin(id);
    return Boolean(await db.run('UPDATE users SET suspended_at = NULL, suspended_reason = NULL, suspended_by = NULL WHERE id = $1 AND suspended_at IS NOT NULL', [id]));
  },

  /** Signs them out everywhere, for a lost phone. Not another admin. */
  async signOut(id) {
    await this.notAdmin(id);
    if (!(await db.one('SELECT id FROM users WHERE id = $1', [id]))) return null;
    return db.run('DELETE FROM sessions WHERE user_id = $1', [id]);
  },
};
