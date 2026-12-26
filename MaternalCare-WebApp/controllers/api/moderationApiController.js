/**
 * Moderation API Controller — what members report on the community board.
 *
 * Reporting lives in the community controller because it is something a member
 * does. Deciding lives here because it is something an admin does (the role
 * check is on the routes).
 */
const moderationModel = require('../../models/moderationModel');

/** Everything waiting on a decision, grouped by the item reported. */
exports.queue = async (req, res, next) => {
  try {
    const state = ['open', 'upheld', 'dismissed', 'all'].includes(req.query.state)
      ? req.query.state
      : 'open';
    const [groups, open] = await Promise.all([
      moderationModel.queue({ state }),
      moderationModel.openCount(),
    ]);
    return res.json({
      data: groups,
      meta: { state, open, urgent: groups.filter((g) => g.urgent).length },
    });
  } catch (err) { return next(err); }
};

/** How many are waiting. */
exports.count = async (req, res, next) => {
  try {
    return res.json({ data: { open: await moderationModel.openCount() } });
  } catch (err) { return next(err); }
};

/** Uphold or dismiss every open report against one item. */
exports.resolve = async (req, res, next) => {
  try {
    const { action, note } = req.body || {};
    const result = await moderationModel.resolve({
      target: req.params.target === 'comments' ? 'comment' : 'post',
      id: req.params.id,
      action,
      note,
      adminId: req.user.id,
    });
    return res.json({ data: result });
  } catch (err) {
    if (err instanceof moderationModel.ReportError) {
      const status = err.code === 'NOT_FOUND' ? 404 : 400;
      return res.status(status).json({ error: err.message, code: err.code });
    }
    return next(err);
  }
};
