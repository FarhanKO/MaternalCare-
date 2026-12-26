/**
 * Feedback API Controller — anyone signed in can send it, only an admin
 * can read it (the role check is on the routes).
 */
const feedbackModel = require('../../models/feedbackModel');
const { badRequest } = require('../respond');

exports.create = async (req, res, next) => {
  try {
    return res.status(201).json({ data: await feedbackModel.create(req.user.id, req.body || {}) });
  } catch (err) { return badRequest(res, err, next); }
};

/** Unread by default; every one with ?state=all. */
exports.index = async (req, res, next) => {
  try {
    const [data, unread] = await Promise.all([
      feedbackModel.list({ unread: req.query.state !== 'all' }),
      feedbackModel.unreadCount(),
    ]);
    return res.json({ data, meta: { unread } });
  } catch (err) { return next(err); }
};

exports.markRead = async (req, res, next) => {
  try {
    if (!(await feedbackModel.markRead(req.params.id, req.user.id))) {
      return res.status(404).json({ error: 'Feedback not found' });
    }
    return res.status(204).end();
  } catch (err) { return next(err); }
};
