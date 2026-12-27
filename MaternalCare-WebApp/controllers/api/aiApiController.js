/**
 * AI API — her plan, her yes or no, what would be sent; the doctor's reviews;
 * the admin's plan requests.
 *
 *   GET    /ai/plan                 her plan, what is left of it, and the plans there are
 *   PUT    /ai/consent              { yes: true | false }
 *   GET    /ai/file                 the very files that would go to the AI now
 *   POST   /ai/plan/request         { plan }    she asks; an admin turns it on
 *   DELETE /ai/plan/request         she takes the request back
 *   GET    /ai/reviews              a clinician's cases to review
 *   POST   /ai/reviews/:id/decide   { action: 'share' | 'close', message }
 *   GET    /admin/plans             requests, running plans, this month's cost
 *   POST   /admin/plans/:id/activate { months, note }
 *   POST   /admin/plans/:id/end
 */
const aiPlanModel = require('../../models/aiPlanModel');
const aiReviewModel = require('../../models/aiReviewModel');
const insightsAiModel = require('../../models/insightsAiModel');
const record = require('../../models/ai/record');
const router = require('../../models/ai/router');
const { badRequest } = require('../respond');

const NOT_READY = 'Plans are not ready yet: migration 0038 has not been applied to the database';
const fail = (res, err, next) => (aiPlanModel.missing(err) ? res.status(503).json({ error: NOT_READY }) : badRequest(res, err, next));
const idOf = (req) => (/^\d{1,9}$/.test(String(req.params.id)) ? Number(req.params.id) : null);

exports.plan = async (req, res, next) => {
  try { return res.json({ data: await aiPlanModel.overview(req.user) }); } catch (err) { return next(err); }
};

exports.consent = async (req, res, next) => {
  try {
    if (typeof req.body?.yes !== 'boolean') return res.status(400).json({ error: 'Expected { yes: true or false }' });
    await aiPlanModel.setConsent(req.user.id, req.body.yes);
    return res.json({ data: await aiPlanModel.overview(req.user) });
  } catch (err) { return fail(res, err, next); }
};

/**
 * Made by the same code that makes the real ones. The one thing not known here
 * is which subjects the app's own suggestions cover today: her screen works
 * those out, and the line says so.
 */
exports.file = async (req, res, next) => {
  try {
    const facts = await record.gather(req.user.id);
    const { file = null, why = null } = insightsAiModel.prepare(facts);
    const cases = router.routeAll(facts);
    const reviews = ['mother', 'child'].filter((w) => cases[w]?.lane === 'complex').map((w) => aiReviewModel.fileFor(facts, w, cases[w]));
    return res.json({ data: { everyday: why ? null : { ...file, topicsAlreadyCovered: 'the subjects above that the app’s own suggestions already cover today' }, why, reviews } });
  } catch (err) { return next(err); }
};

exports.request = async (req, res, next) => {
  try {
    await aiPlanModel.request(req.user.id, req.body?.plan);
    return res.status(201).json({ data: await aiPlanModel.overview(req.user) });
  } catch (err) { return fail(res, err, next); }
};
exports.withdraw = async (req, res, next) => {
  try {
    await aiPlanModel.withdraw(req.user.id);
    return res.json({ data: await aiPlanModel.overview(req.user) });
  } catch (err) { return fail(res, err, next); }
};

/* ------------------------------------------------------------ clinician */

exports.reviews = async (req, res, next) => {
  try { return res.json({ data: await aiReviewModel.forDoctor(req.user.id) }); } catch (err) { return next(err); }
};
exports.decide = async (req, res, next) => {
  try {
    const id = idOf(req);
    if (!id || !(await aiReviewModel.decide(id, req.user.id, req.body || {}))) {
      return res.status(404).json({ error: 'This case is no longer waiting' });
    }
    return res.json({ data: await aiReviewModel.forDoctor(req.user.id) });
  } catch (err) { return fail(res, err, next); }
};

/* ---------------------------------------------------------------- admin */

const board = async () => ({ plans: await aiPlanModel.list(), month: await aiPlanModel.month() });

exports.adminPlans = async (req, res, next) => {
  try { return res.json({ data: await board() }); } catch (err) { return fail(res, err, next); }
};
exports.activate = async (req, res, next) => {
  try {
    const id = idOf(req);
    if (!id || !(await aiPlanModel.activate(id, req.user.id, req.body || {}))) return res.status(404).json({ error: 'That request is no longer waiting' });
    return res.json({ data: await board() });
  } catch (err) { return fail(res, err, next); }
};
exports.end = async (req, res, next) => {
  try {
    const id = idOf(req);
    if (!id || !(await aiPlanModel.end(id, req.user.id))) return res.status(404).json({ error: 'That plan is not running' });
    return res.json({ data: await board() });
  } catch (err) { return fail(res, err, next); }
};
