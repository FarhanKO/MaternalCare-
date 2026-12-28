/**
 * Risk API Controller — the one assessment card, and what is behind it.
 *
 * `card` is what screens show: how much risk, what to do, and the topics it
 * was judged from (see assessmentModel). `rules` is the same judgement in the
 * shape older installs of the app read.
 *
 * The trained forest is a second opinion for the clinician, who gets it with
 * `comparison`. She is not sent it: it cannot say why, and it reads some
 * high-risk women as low.
 */
const riskModel = require('../../models/riskModel');
const mlRiskModel = require('../../models/mlRiskModel');
const userModel = require('../../models/userModel');
const pregnancyModel = require('../../models/pregnancyModel');
const vitalModel = require('../../models/vitalModel');
const patientModel = require('../../models/patientModel');
const doctorModel = require('../../models/doctorModel');
const intakeModel = require('../../models/intakeModel');
const careAlertModel = require('../../models/careAlertModel');
const childModel = require('../../models/childModel');
const assessmentModel = require('../../models/assessmentModel');

/**
 * Everything the card needs for one person, from her newest value of each measurement.
 *
 * The rules used to read the newest row alone, so a row holding only a weight
 * scored a mother "low" with a blood pressure of null/null, and nobody but a
 * pregnant woman was assessed at all: 170/115 a week after a birth said
 * nothing. The rules now answer for everyone; the classifier only knows
 * pregnancies, so it is asked about nobody else.
 */
async function assess(user, { lang = user?.language || 'en', forDoctor = false } = {}) {
  const pregnancy = await pregnancyModel.ongoing(user);
  const [current, child] = await Promise.all([
    vitalModel.current(user.id),
    childModel.shownFor(user) ? childModel.forUser(user.id).catch(() => null) : null,
  ]);
  const { raw, ...rules } = await riskModel.forUser(user, { pregnancy, lang, vitals: current || {} });

  // a reading too old to count for the rules is too old for the model as well
  const fresh = (id, value) => (raw.vitals.find((v) => v.id === id)?.band === 'missing' ? null : value ?? null);
  const readings = {
    age: user.age,
    systolic: fresh('bp', current?.systolic),
    diastolic: fresh('bp', current?.diastolic),
    sugar: fresh('sugar', current?.sugar),
    tempC: current?.temp_c ?? null,
    heartBpm: current?.heart_bpm ?? null,
    week: pregnancy?.week ?? null,
  };
  const model = forDoctor && pregnancy ? mlRiskModel.predict(readings) : null;
  const care = child ? await careAlertModel.forChild(user, child, lang).catch(() => null) : null;

  return {
    rules,
    model,
    comparison: mlRiskModel.compare(rules, model),
    readings,
    stage: raw.stage,
    child: care,
    card: assessmentModel.build({
      raw,
      rules,
      history: intakeModel.historyFor(user),
      child: care ? await assessmentModel.childFor(user, child, care) : null,
      lang,
      forDoctor,
    }),
  };
}

/** Her own assessment. */
exports.mine = async (req, res, next) => {
  try {
    const user = await userModel.current();
    // ?lang= overrides her stored preference, which is what the audit and a
    // reviewer checking the translation both need
    const result = await assess(user, { lang: req.query.lang || user.language || 'en' });
    // an app installed before the card reads `service`, and shows no model
    return res.json({ data: result, meta: { service: { up: false, trainedOnRows: null } } });
  } catch (err) { return next(err); }
};

/** A patient's, for the clinician portal. */
exports.forPatient = async (req, res, next) => {
  try {
    const doctor = await doctorModel.forUser(req.user.id);
    const patient = doctor && await patientModel.findForDoctor(req.params.id, doctor.id);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    const user = await userModel.find(req.params.id);
    // the clinician portal is in English whatever language she reads
    const result = await assess(user, { lang: 'en', forDoctor: true });
    return res.json({ data: result, meta: { service: mlRiskModel.health() } });
  } catch (err) { return next(err); }
};

/**
 * The model card — what it was trained on and how well it scores, including
 * the gap between its honest number and the inflated one this dataset's
 * duplicate rows produce. Served rather than hidden, because a model quoted
 * without its limitations is being oversold.
 */
exports.modelCard = (req, res, next) => {
  try {
    return res.json({ data: mlRiskModel.card() });
  } catch (err) { return next(err); }
};

/**
 * "What if my numbers were these" — the same hypothetical the server-rendered
 * page offers, now available to the React app and to the clinician.
 */
exports.simulate = async (req, res, next) => {
  try {
    const user = await userModel.current();
    const pregnancy = await pregnancyModel.ongoing(user);
    const num = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    const body = req.body || {};
    const what = Object.fromEntries(['systolic', 'diastolic', 'sugar', 'tempC', 'heartBpm'].map((k) => [k, num(body[k])]));
    const age = num(body.age) ?? user.age;

    // the hypothetical changes her readings, not her history
    const rules = riskModel.assess({
      ...what,
      temp: what.tempC,
      age,
      week: pregnancy ? pregnancy.week : undefined,
      stage: user.stage || 'pregnant',
      history: intakeModel.historyFor(user),
      conditions: user.conditions,
      bloodGroup: user.blood_group,
    }, user.language || 'en');
    return res.json({ data: { rules } });
  } catch (err) { return next(err); }
};
