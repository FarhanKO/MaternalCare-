/**
 * Insights API — the dashboard's suggestion panels, rules then AI.
 *
 *   POST /insights/ai   { rules: { you, other, goodToKnow } }
 *                       → the same panels with the AI's suggestions added,
 *                         and in `meta.ai` how that went
 *
 * The app shows the rules at once and never waits for this.
 */
const insightsAiModel = require('../../models/insightsAiModel');
const aiReviewModel = require('../../models/aiReviewModel');
const userModel = require('../../models/userModel');

exports.ai = async (req, res, next) => {
  try {
    const user = await userModel.current();
    if (!user) return res.status(401).json({ error: 'Sign in to see suggestions' });
    const [{ status, infermedica, noDoctor, ...data }, reviews] = await Promise.all([
      insightsAiModel.forUser(user, req.body?.rules), aiReviewModel.forMother(user.id),
    ]);
    return res.json({ data, meta: { ai: status, infermedica, noDoctor, reviews } });
  } catch (err) { return next(err); }
};
