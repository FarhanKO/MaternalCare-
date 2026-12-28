/**
 * AI API — her plan, her yes or no, what would be sent; the doctor's reviews;
 * the admin's plan requests.
 *
 *   GET    /ai/plan                 her plan, what is left of it, and the plans there are
 *   PUT    /ai/consent              { yes: true | false }
 *   GET    /ai/file                 the very files that would go to the AI now
 *   POST   /ai/plan/request         { plan }    she asks; an admin turns it on
 *   DELETE /ai/plan/request         she takes the request back
 *   GET    /plans                   the plans and prices, for anybody
 *   GET    /ai/companion            her chat, and whether she can write
 *   POST   /ai/companion            { text }
 *   DELETE /ai/companion            deletes the chat
 *   PUT    /ai/companion/consent    { yes: true | false }   no also deletes the chat
 *   GET    /ai/reviews              a clinician's cases to review
 *   POST   /ai/reviews/:id/decide   { action: 'share' | 'close', message }
 *   GET    /admin/plans             requests, running plans, this month's cost
 *   POST   /admin/plans/:id/activate { months, note, amountBdt }
 *   POST   /admin/plans/:id/end
 */
const adminNoticeModel = require('../../models/adminNoticeModel');
const aiPlanModel = require('../../models/aiPlanModel');
const aiReviewModel = require('../../models/aiReviewModel');
const companionModel = require('../../models/companionModel');
const insightsAiModel = require('../../models/insightsAiModel');
const record = require('../../models/ai/record');
const router = require('../../models/ai/router');
const claude = require('../../models/ai/claudeClient');
const { PLANS } = require('../../config/plans');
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
    // her plan decides whether there is a companion to send anything to
    const { plan } = await aiPlanModel.gate(req.user, 'companion');
    const companion = plan.companionPerDay && facts.stage !== 'loss' ? await companionModel.fileFor(req.user.id, facts) : null;
    return res.json({ data: { companion, everyday: why ? null : { ...file, topicsAlreadyCovered: 'the subjects above that the app’s own suggestions already cover today' }, why, reviews } });
  } catch (err) { return next(err); }
};

exports.request = async (req, res, next) => {
  try {
    await aiPlanModel.request(req.user.id, req.body?.plan, req.user.email);
    void adminNoticeModel.tell('plan', req.user.id);
    return res.status(201).json({ data: await aiPlanModel.overview(req.user) });
  } catch (err) { return fail(res, err, next); }
};
exports.withdraw = async (req, res, next) => {
  try {
    await aiPlanModel.withdraw(req.user.id);
    return res.json({ data: await aiPlanModel.overview(req.user) });
  } catch (err) { return fail(res, err, next); }
};

/** For the public Plans page. `open` is for somebody signed out: testers see their own on /ai/plan. */
exports.publicPlans = (req, res) => res.json({
  data: { ready: claude.available(), plans: Object.values(PLANS).map((p) => ({ ...p, open: p.priceBdt > 0 && !p.comingSoon })) },
});

/* ------------------------------------------------------------ companion */

exports.companion = async (req, res, next) => {
  try { return res.json({ data: await companionModel.state(req.user) }); } catch (err) { return next(err); }
};
exports.say = async (req, res, next) => {
  try { return res.json({ data: await companionModel.say(req.user, req.body?.text) }); } catch (err) { return fail(res, err, next); }
};
exports.clearCompanion = async (req, res, next) => {
  try {
    await companionModel.clear(req.user.id);
    return res.json({ data: await companionModel.state(req.user) });
  } catch (err) { return fail(res, err, next); }
};
exports.companionConsent = async (req, res, next) => {
  try {
    if (typeof req.body?.yes !== 'boolean') return res.status(400).json({ error: 'Expected { yes: true or false }' });
    await aiPlanModel.setCompanionConsent(req.user.id, req.body.yes);
    if (!req.body.yes) await companionModel.clear(req.user.id);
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

const board = async () => ({
  plans: await aiPlanModel.list(), month: await aiPlanModel.month(), prices: Object.fromEntries(Object.values(PLANS).map((p) => [p.id, p.priceBdt])),
});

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
