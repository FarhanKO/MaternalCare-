/**
 * Admin API Controller — the figures, the accounts, and checking clinicians
 * before mothers can book them.
 *
 *   GET  /admin/stats/:section     overview | revenue | behaviour | visits | system
 *                                  ?range=7d|30d|90d|12m  &demo=1 to count demo accounts
 *   GET  /admin/waiting            how much waits in each list
 *   GET  /admin/users              ?q &role &stage &plan &state &sort &page
 *   GET  /admin/users/:id
 *   POST /admin/users/:id/suspend  { reason }
 *   POST /admin/users/:id/restore
 *   POST /admin/users/:id/signout  ends every session of theirs
 *   POST /admin/test-email         to the admin asking
 *   GET  /admin/admins             who is an admin, and open invitations
 *   POST /admin/admins/invite      { email, password }  the asking admin's own password
 *   POST /admin/admins/:id/remove  { password }
 *   POST /admin/admins/:id/restore { password }
 *   POST /admin/invites/:id/cancel
 *
 *   GET  /admin/doctors            ?state=pending | verified | rejected | all
 *   POST /admin/doctors/:id/verify { onRegister, sameName, identity, expiresOn, note }
 *   POST /admin/doctors/:id/reject { note }
 *   POST /admin/doctors/:id/lookup  asks the register again, where one answers programs
 *   POST /admin/doctors/:id/degrees/:degreeId  { confirm, level, note }
 *   POST /admin/doctors/:id/change { accept, note }  a new name, specialty or years
 *
 * A clinician who registers is "pending": not in the directory and not
 * bookable, until an admin has checked the licence here.
 */
const adminAccessModel = require('../../models/adminAccessModel');
const adminNoticeModel = require('../../models/adminNoticeModel');
const adminStatsModel = require('../../models/adminStatsModel');
const adminUsersModel = require('../../models/adminUsersModel');
const doctorCheckModel = require('../../models/doctorCheckModel');
const doctorModel = require('../../models/doctorModel');
const mail = require('../../config/mail');
const { siteUrl } = require('./authApiController');
const { badRequest } = require('../respond');

const SECTIONS = ['overview', 'revenue', 'behaviour', 'visits', 'system'];
const idOf = (req) => (/^\d{1,9}$/.test(String(req.params.id)) ? req.params.id : null);
const demoOf = (req) => req.query.demo === '1';

/** A table or column of migration 0043 or 0044 that is not there yet. */
const fail = (res, err, next) => (['42P01', '42703'].includes(err.code || err.cause?.code)
  ? res.status(503).json({ error: 'The admin page is not ready: migrations 0043 and 0044 have not both been applied to the database' })
  : badRequest(res, err, next));

exports.stats = async (req, res, next) => {
  try {
    if (!SECTIONS.includes(req.params.section)) return res.status(404).json({ error: 'No such section' });
    return res.json({ data: await adminStatsModel[req.params.section]({ range: req.query.range, demo: demoOf(req) }) });
  } catch (err) { return fail(res, err, next); }
};
exports.waiting = async (req, res, next) => {
  try { return res.json({ data: await adminStatsModel.waiting() }); } catch (err) { return fail(res, err, next); }
};

/* ------------------------------------------------------------- accounts */

exports.users = async (req, res, next) => {
  try { return res.json({ data: await adminUsersModel.list({ ...req.query, demo: demoOf(req) }) }); } catch (err) { return fail(res, err, next); }
};

/** Runs `act` on the account in the path and answers with the account as it is now. */
const onUser = (act) => async (req, res, next) => {
  try {
    const id = idOf(req);
    const done = id && await act(id, req);
    const user = done !== null && done !== false && id ? await adminUsersModel.find(id) : null;
    if (!user) return res.status(404).json({ error: 'Account not found' });
    return res.json({ data: user });
  } catch (err) { return fail(res, err, next); }
};
exports.user = onUser(() => true);
exports.suspend = onUser((id, req) => adminUsersModel.suspend(id, req.user.id, req.body?.reason));
exports.restore = onUser((id) => adminUsersModel.restore(id));
exports.signOut = onUser((id) => adminUsersModel.signOut(id));

exports.testEmail = async (req, res, next) => {
  try {
    if (!mail.configured()) return res.status(409).json({ error: 'Email is not set up: RESEND_API_KEY and MAIL_FROM are missing on the server' });
    if (!(await adminNoticeModel.test(req.user))) return res.status(502).json({ error: 'The email service did not accept it. Check the key and the sender address.' });
    return res.json({ data: { sent: true } });
  } catch (err) { return next(err); }
};

/* --------------------------------------------------------------- admins */

/** Does `act`, then answers with the list as it is now. */
const onAdmins = (act, { password = true } = {}) => async (req, res, next) => {
  try {
    if (password) await adminAccessModel.confirmPassword(req.user, req.body?.password);
    const meta = await act(req);
    if (meta === false) return res.status(404).json({ error: 'That is no longer there. Reload the page.' });
    return res.json({ data: await adminAccessModel.list(), ...(meta && meta !== true ? { meta } : {}) });
  } catch (err) { return fail(res, err, next); }
};
exports.admins = onAdmins(() => true, { password: false });
exports.inviteAdmin = onAdmins(async (req) => {
  const base = siteUrl(req);
  if (!base) throw new Error('PUBLIC_URL is not set on the server, so no link can be made');
  const { sent, link } = await adminAccessModel.invite(req.user, req.body?.email, base);
  // shown only when no email went out, for the admin to hand over in person
  return sent ? { sent } : { sent, link };
});
exports.removeAdmin = onAdmins(async (req) => Boolean(idOf(req)) && adminAccessModel.remove(idOf(req), req.user));
exports.restoreAdmin = onAdmins(async (req) => Boolean(idOf(req)) && adminAccessModel.restore(idOf(req)));
exports.cancelInvite = onAdmins(async (req) => Boolean(idOf(req)) && adminAccessModel.cancel(idOf(req)), { password: false });

/* ------------------------------------------------------------- licences */

const STATES = ['pending', 'verified', 'rejected', 'all'];

/** The clinicians waiting on a decision (or every one, with ?state=all). */
exports.doctors = async (req, res, next) => {
  try {
    const state = STATES.includes(req.query.state) ? req.query.state : 'pending';
    const [list, pending] = await Promise.all([
      doctorModel.forReview({ state }),
      state === 'pending' ? null : doctorModel.forReview({ state: 'pending' }),
    ]);
    return res.json({ data: list, meta: { state, pending: (pending ?? list).length } });
  } catch (err) { return next(err); }
};

/** Runs `act` on the clinician in the path and answers with everything there is to check, as it is now. */
const onDoctor = (act) => async (req, res, next) => {
  try {
    const id = idOf(req);
    if (!id || await act(Number(id), req) === false) return res.status(404).json({ error: 'That is no longer waiting. Reload the page.' });
    const doctor = await doctorModel.reviewed(id);
    return doctor ? res.json({ data: doctor }) : res.status(404).json({ error: 'Clinician not found' });
  } catch (err) { return badRequest(res, err, next); }
};
exports.verify = onDoctor((id, req) => doctorCheckModel.verify(id, req.user.id, req.body || {}));
exports.reject = onDoctor((id, req) => doctorCheckModel.reject(id, req.user.id, req.body?.note));
exports.lookUp = onDoctor((id) => doctorCheckModel.lookUp(id));
exports.decideDegree = onDoctor((id, req) => doctorCheckModel.decideDegree(id, Number(req.params.degreeId), req.user.id, req.body || {}));
exports.decideChange = onDoctor((id, req) => doctorCheckModel.decideChange(id, req.user.id, req.body || {}));
