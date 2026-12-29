/**
 * Exercise Plan API — the tailored exercise suggestions and the AI's picks.
 *
 *   GET   /exercise/plan       what the rules suggest for her
 *   GET   /exercise/plan/ai    the AI's picks from what the rules allowed, if configured
 *   PATCH /exercise/answers    her answers to the tailoring questions
 *
 * The AI call is separate on purpose: the plan is instant and must never wait
 * on, or fail with, an outside service.
 */
const exercisePlanModel = require('../../models/exercisePlanModel');
const exerciseAiModel = require('../../models/exerciseAiModel');
const aiPlanModel = require('../../models/aiPlanModel');
const userModel = require('../../models/userModel');

/** Her screen's language, or the one on her account. */
const langOf = (req, user) => ((req.query.lang || user.language) === 'bn' ? 'bn' : 'en');

exports.plan = async (req, res, next) => {
  try {
    const user = await userModel.current();
    if (!user) return res.status(401).json({ error: 'Sign in to see your exercise plan' });
    return res.json({ data: await exercisePlanModel.planFor(user.id, langOf(req, user)), meta: { ai: (await aiPlanModel.gate(user, 'exercise')).ok } });
  } catch (err) { return next(err); }
};

exports.ai = async (req, res, next) => {
  try {
    const user = await userModel.current();
    if (!user) return res.status(401).json({ error: 'Sign in to see your exercise plan' });
    if (!(await aiPlanModel.gate(user, 'exercise')).ok) return res.json({ data: null, meta: { ai: 'off' } });

    const [plan, language] = await Promise.all([
      exercisePlanModel.planFor(user.id), userModel.language(user.id),
    ]);
    if (plan.status === 'paused') return res.json({ data: null, meta: { ai: 'paused' } });
    try {
      const data = await exerciseAiModel.suggest(user.id, plan, { language });
      return res.json({ data, meta: { ai: data ? 'ok' : 'off' } });
    } catch {
      // the rules' own suggestions are still on screen; this is only the extra layer
      return res.json({ data: null, meta: { ai: 'unavailable' } });
    }
  } catch (err) { return next(err); }
};

exports.saveAnswers = async (req, res, next) => {
  try {
    const user = await userModel.current();
    if (!user) return res.status(401).json({ error: 'Sign in first' });
    const answers = req.body?.answers;
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
      return res.status(400).json({ error: 'Expected { answers: { question: value } }' });
    }
    await exercisePlanModel.saveAnswers(user.id, answers);
    return res.json({ data: await exercisePlanModel.planFor(user.id, langOf(req, user)), meta: { ai: (await aiPlanModel.gate(user, 'exercise')).ok } });
  } catch (err) { return next(err); }
};
