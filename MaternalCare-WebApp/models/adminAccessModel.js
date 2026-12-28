/**
 * Admin Access Model — who is an admin, and how somebody becomes one.
 *
 * There are two ways, and no third:
 *   - db/create-admin.js, by whoever holds the database address: the first
 *     admin, and the way back in when every admin is locked out;
 *   - an invitation from an admin, accepted here.
 *
 * An invitation always makes a new account. It never raises an existing one:
 * addresses are not verified at sign-up, so an account under somebody's email
 * may belong to whoever typed that email first.
 *
 * The database holds the same line (migration 0044): a role never changes, and
 * an admin row is refused unless its email was named in the same transaction.
 */
const { randomBytes } = require('crypto');
const db = require('../config/db');
const authModel = require('./authModel');
const mail = require('../config/mail');
const adminNoticeModel = require('./adminNoticeModel');

const HOURS = 48;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** Open, and sent by somebody who is still an admin. `i` is the invitation, `a` the sender. */
const OPEN = `i.used_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at > now()
          AND a.role = 'admin' AND a.deleted_at IS NULL AND a.suspended_at IS NULL`;

const refuse = (message, field, code = 'INVALID_ACTION') => { throw Object.assign(new Error(message), { code, field }); };
const GONE = 'This invitation has expired, was cancelled or was already used. Ask an admin for a new one.';

const find = (token, on = db, lock = '') => (typeof token === 'string' && token.length >= 20 && token.length <= 100
  ? on.one(`SELECT i.id, i.email FROM admin_invites i JOIN users a ON a.id = i.invited_by WHERE i.token_hash = $1 AND ${OPEN} ${lock}`, [authModel.sessionKey(token)])
  : null);

module.exports = {
  HOURS,

  async list() {
    const [admins, invites] = await Promise.all([
      db.sql(
        `SELECT u.id, u.name, u.email, u.created_at, u.last_login_at, u.suspended_at, b.name AS added_by
           FROM users u LEFT JOIN admin_invites i ON i.user_id = u.id LEFT JOIN users b ON b.id = i.invited_by
          WHERE u.role = 'admin' AND u.deleted_at IS NULL ORDER BY u.suspended_at NULLS FIRST, u.id`,
      ),
      db.sql(`SELECT i.id, i.email, i.expires_at, a.name AS invited_by FROM admin_invites i JOIN users a ON a.id = i.invited_by WHERE ${OPEN} ORDER BY i.id DESC`),
    ]);
    return {
      admins: admins.map((a) => ({
        id: String(a.id), name: a.name, email: a.email, addedAt: a.created_at, addedBy: a.added_by, lastLoginAt: a.last_login_at, removedAt: a.suspended_at,
      })),
      invites: invites.map((i) => ({ id: String(i.id), email: i.email, expiresAt: i.expires_at, invitedBy: i.invited_by })),
    };
  },

  /** The admin asking types their password again: an open screen is not enough. */
  async confirmPassword(admin, password) {
    try {
      const user = await authModel.authenticate(admin.email, password);
      if (Number(user.id) === Number(admin.id)) return;
    } catch (err) {
      if (!(err instanceof authModel.AuthError)) throw err;
    }
    refuse('Your password is not right', 'password', 'BAD_PASSWORD');
  },

  /** @returns {{ sent: boolean, link: string }} the link once; it cannot be read back later */
  async invite(admin, address, baseUrl) {
    const email = String(address || '').trim().toLowerCase();
    if (email.length > 254 || !EMAIL.test(email)) refuse('That does not look like an email address', 'email');
    const taken = await db.one('SELECT role FROM users WHERE lower(email) = $1', [email]);
    if (taken?.role === 'admin') refuse('This person is already on the list of admins', 'email');
    if (taken) refuse('This email already has a mother or doctor account, and an account cannot be turned into an admin. Use another email.', 'email');

    const token = randomBytes(32).toString('base64url');
    const { id } = await db.tx(async (t) => {
      // only the newest link works
      await t.run('UPDATE admin_invites SET cancelled_at = now() WHERE email = $1 AND used_at IS NULL AND cancelled_at IS NULL', [email]);
      return t.one(
        `INSERT INTO admin_invites (email, token_hash, invited_by, expires_at) VALUES ($1, $2, $3, now() + ($4 || ' hours')::interval) RETURNING id`,
        [email, authModel.sessionKey(token), admin.id, String(HOURS)],
      );
    });
    // after the #, so the token never reaches a server log on the way
    const link = `${baseUrl.replace(/\/+$/, '')}/reset-password#invite=${token}`;
    const sent = await mail.send({
      to: email,
      subject: 'You are invited to be a MaternalCare+ admin',
      text: `An admin of MaternalCare+ invited you to help run it.\n\nChoose your password here. The link works once, for ${HOURS} hours:\n${link}\n\nDo not pass this link on: whoever opens it first becomes the admin. If you did not expect it, ignore this email.\n`,
      html: `<p>An admin of MaternalCare+ invited you to help run it.</p><p><a href="${link}">Choose your password</a>. The link works once, for ${HOURS} hours.</p><p>Do not pass this link on: whoever opens it first becomes the admin. If you did not expect it, ignore this email.</p>`,
    });
    adminNoticeModel.tell('admins', `invited:${id}`);
    return { sent, link };
  },

  /** The address an open invitation is for, or null. */
  async check(token) {
    return (await find(token))?.email ?? null;
  },

  async accept(token, name, password) {
    if (!(await find(token))) refuse(GONE, undefined, 'BAD_TOKEN');
    const label = String(name || '').trim();
    if (label.length < 2 || label.length > 60) refuse('Please give your full name', 'name');
    const hash = await authModel.hash(password, 'admin'); // throws AuthError when too weak
    let made;
    try {
      made = await db.tx(async (t) => {
        // locked and looked at again: two people opening one link make one admin
        const invite = await find(token, t, 'FOR UPDATE OF i');
        if (!invite) return null;
        await t.run("SELECT set_config('app.new_admin', $1, true)", [invite.email]);
        const user = await t.one(
          "INSERT INTO users (name, role, email, stage, password_hash) VALUES ($1, 'admin', $2, 'general', $3) RETURNING id", [label, invite.email, hash],
        );
        await t.run('UPDATE admin_invites SET used_at = now(), user_id = $2 WHERE id = $1', [invite.id, user.id]);
        return { id: user.id, email: invite.email };
      });
    } catch (err) {
      if (err.code === '23505') refuse('An account was made with this email in the meantime. Ask the admin to invite another address.');
      throw err;
    }
    if (!made) refuse(GONE, undefined, 'BAD_TOKEN');
    adminNoticeModel.tell('admins', `joined:${made.id}`);
    return made;
  },

  async cancel(id) {
    return Boolean(await db.run('UPDATE admin_invites SET cancelled_at = now() WHERE id = $1 AND used_at IS NULL AND cancelled_at IS NULL', [id]));
  },

  /**
   * Takes an admin's access away: signed out, cannot sign in, and what they
   * invited stops working. Never your own, and every admin is locked first, so
   * two admins removing each other at once cannot leave nobody.
   */
  async remove(id, admin) {
    if (Number(id) === Number(admin.id)) refuse('You cannot remove yourself. Ask another admin.');
    const done = await db.tx(async (t) => {
      const all = await t.sql("SELECT id, suspended_at, deleted_at FROM users WHERE role = 'admin' ORDER BY id FOR UPDATE");
      const here = (who) => all.some((a) => Number(a.id) === Number(who) && !a.suspended_at && !a.deleted_at);
      if (!here(admin.id) || !here(id)) return false;
      await t.run("UPDATE users SET suspended_at = now(), suspended_reason = 'Admin access taken away', suspended_by = $2 WHERE id = $1", [id, admin.id]);
      await t.run('DELETE FROM sessions WHERE user_id = $1', [id]);
      return true;
    });
    if (done) adminNoticeModel.tell('admins', `removed:${id}:${Date.now()}`);
    return done;
  },

  async restore(id) {
    const done = Boolean(await db.run(
      "UPDATE users SET suspended_at = NULL, suspended_reason = NULL, suspended_by = NULL WHERE id = $1 AND role = 'admin' AND suspended_at IS NOT NULL AND deleted_at IS NULL", [id],
    ));
    if (done) adminNoticeModel.tell('admins', `restored:${id}:${Date.now()}`);
    return done;
  },
};
