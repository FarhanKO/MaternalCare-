/**
 * Vaccine Plan API — the tailored plan, its explanation, and a clinician's say.
 *
 *   GET  /vaccines/plan              the plan the rules produce for her
 *   GET  /vaccines/plan/explain      the AI explanation of that plan, if configured
 *   PATCH /vaccines/answers          her answers to the tailoring questions
 *
 *   GET  /patients/:id/vaccine-plan          a linked clinician reads it
 *   PUT  /patients/:id/vaccine-plan/decision a linked clinician overrules one item
 *
 * The explanation is a separate call on purpose: the plan is instant and must
 * never wait on, or fail with, an outside service.
 */
const vaccinePlanModel = require('../../models/vaccinePlanModel');
const vaccineAdviceModel = require('../../models/vaccineAdviceModel');
const aiPlanModel = require('../../models/aiPlanModel');
const userModel = require('../../models/userModel');
const patientModel = require('../../models/patientModel');
const doctorModel = require('../../models/doctorModel');
const db = require('../../config/db');

/** Her screen's language, or the one on her account. */
const langOf = (req, user) => ((req.query.lang || user.language) === 'bn' ? 'bn' : 'en');

exports.plan = async (req, res, next) => {
  try {
    const user = await userModel.current();
    if (!user) return res.status(401).json({ error: 'Sign in to see your vaccine plan' });
    return res.json({ data: await vaccinePlanModel.planFor(user.id, langOf(req, user)), meta: { ai: (await aiPlanModel.gate(user, 'vaccine')).ok } });
  } catch (err) { return next(err); }
};

exports.explain = async (req, res, next) => {
  try {
    const user = await userModel.current();
    if (!user) return res.status(401).json({ error: 'Sign in to see your vaccine plan' });
    if (!(await aiPlanModel.gate(user, 'vaccine')).ok) return res.json({ data: null, meta: { ai: 'off' } });

    const [plan, language] = await Promise.all([
      vaccinePlanModel.planFor(user.id), userModel.language(user.id),
    ]);
    try {
      const data = await vaccineAdviceModel.explain(user.id, plan, { language });
      return res.json({ data, meta: { ai: data ? 'ok' : 'off' } });
    } catch {
      // the rules' own reasons are still on screen; this is only the extra layer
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
    await vaccinePlanModel.saveAnswers(user.id, answers);
    return res.json({ data: await vaccinePlanModel.planFor(user.id, langOf(req, user)), meta: { ai: (await aiPlanModel.gate(user, 'vaccine')).ok } });
  } catch (err) { return next(err); }
};

/* -------------------------------------------------------- clinician */

async function linkedPatient(req) {
  const doctor = await doctorModel.forUser(req.user.id);
  if (!doctor) return null;
  return (await patientModel.existsForDoctor(req.params.id, doctor.id)) ? Number(req.params.id) : null;
}

exports.forPatient = async (req, res, next) => {
  try {
    const patientId = await linkedPatient(req);
    if (!patientId) return res.status(404).json({ error: 'Patient not found' });
    return res.json({ data: await vaccinePlanModel.planFor(patientId) });
  } catch (err) { return next(err); }
};

exports.decide = async (req, res, next) => {
  try {
    const patientId = await linkedPatient(req);
    if (!patientId) return res.status(404).json({ error: 'Patient not found' });

    const {
      vaccineId, childId = null, decision, note = null, until = null,
    } = req.body || {};

    if (![...vaccinePlanModel.DECISIONS, 'clear'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be recommend, not-needed, postpone, given or clear' });
    }
    if (childId !== null) {
      // the child has to be this patient's, or a clinician could write onto anybody's
      const child = /^\d{1,10}$/.test(String(childId))
        && await db.one('SELECT id FROM children WHERE id = $1 AND user_id = $2', [childId, patientId]);
      if (!child) return res.status(404).json({ error: 'Child not found' });
    }
    const ids = childId === null ? vaccinePlanModel.vaccineIds.mother : vaccinePlanModel.vaccineIds.child;
    if (!ids.includes(vaccineId)) return res.status(400).json({ error: 'Unknown vaccine for this person' });
    if (until !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(until))) {
      return res.status(400).json({ error: 'The date must be YYYY-MM-DD' });
    }
    if (decision === 'postpone' && !until) {
      return res.status(400).json({ error: 'A postponed vaccine needs a date to come back to' });
    }
    const cleanNote = note === null ? null : String(note).trim().slice(0, 280) || null;

    await vaccinePlanModel.decide(patientId, req.user.id, {
      vaccineId, childId: childId === null ? null : Number(childId), decision, note: cleanNote, until,
    });
    return res.json({ data: await vaccinePlanModel.planFor(patientId) });
  } catch (err) {
    if (err.code === '42P01') {
      return res.status(503).json({ error: 'Clinician decisions need migration 0026 applied to the database' });
    }
    return next(err);
  }
};
