/**
 * Insights API — the dashboard's suggestion panels, rules then AI.
 *
 *   POST /insights/ai   { rules: { you, other, goodToKnow } }
 *                       → the same panels merged with MedGemma's suggestions
 *                         (and Infermedica's triage, when its keys are set)
 *
 * The client renders the rules at once and never waits for this. A null
 * answer (no AI configured) or a provider being down just leaves the rules.
 */
const insightsAiModel = require('../../models/insightsAiModel');
const userModel = require('../../models/userModel');

exports.ai = async (req, res, next) => {
  try {
    const user = await userModel.current();
    if (!user) return res.status(401).json({ error: 'Sign in to see suggestions' });
    const on = insightsAiModel.available();
    if (!on.medgemma && !on.infermedica) {
      return res.json({ data: null, meta: { medgemma: 'off', infermedica: 'off' } });
    }
    const result = await insightsAiModel.forUser(user.id, req.body?.rules);
    if (!result) return res.json({ data: null, meta: { medgemma: 'off', infermedica: 'off' } });
    const { status, ...data } = result;
    return res.json({ data, meta: status });
  } catch (err) { return next(err); }
};
