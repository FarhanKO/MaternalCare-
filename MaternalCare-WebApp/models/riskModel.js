/**
 * Risk Model — how closely someone needs watching, and what cannot wait.
 *
 * The rules themselves live in `clinical/`, which the app reads too, so the
 * score here, the alerts, the doctor's list, the guardian's summary and the
 * care plan are all one judgement. This file gathers what is on her record,
 * hands it over, and puts the factors into her language.
 *
 * Two answers come back and they are different questions:
 *
 *   level     how much watching this pregnancy or recovery needs, from
 *             everything on record. `unknown` when there is no recent blood
 *             pressure and nothing else to go on: not enough to call it low.
 *   urgency   how fast something needs a clinician: emergency, today, check,
 *             soon or none, with `findings` saying why.
 *
 * This model deliberately does not require guidanceModel: guidance depends on
 * risk, and a cycle between the two would be a worse problem than asking for
 * both.
 */
const db = require('../config/db');
const clinical = require('../clinical/index.mjs');
const vitalModel = require('./vitalModel');
const symptomModel = require('./symptomModel');
const intakeModel = require('./intakeModel');
const strings = require('./i18n/risk');

const DAY = 86400000;

/** The library's factors and findings, in words. */
function present(a, lang) {
  return {
    score: a.score,
    level: a.level,
    label: strings.level(a.level, lang),
    factors: a.factors.map((f) => ({
      id: f.id,
      band: f.band,
      name: f.name ?? strings.name(f.id, lang),
      points: f.points,
      detail: f.detail ?? strings.detail(`${f.id}.${f.band}`, f.vars, lang),
      ...(f.private ? { private: true } : {}),
    })),
    urgency: a.urgency,
    action: a.action,
    findings: a.findings.map(({
      id, kind, level, title, text, metric, value, private: hidden,
    }) => ({
      id, kind, level, title, text, metric, value, private: Boolean(hidden),
    })),
  };
}

/** Days since her youngest child was born, or null. */
async function postpartumDays(userId) {
  const row = await db.one('SELECT max(dob)::text AS dob FROM children WHERE user_id = $1', [userId]);
  if (!row?.dob) return null;
  const days = Math.floor((Date.now() - new Date(`${row.dob}T00:00:00`)) / DAY);
  return days >= 0 ? days : null;
}

/** A user row and what was logged → what the library reads. */
const inputFor = (user, {
  week = null, vitals, symptoms = [], sinceBirth = null, kicksToday = null, today,
} = {}) => ({
  stage: user.stage || 'pregnant',
  week,
  postpartumDays: sinceBirth,
  ageYears: user.age,
  vitals: vitals || {},
  symptoms,
  history: intakeModel.historyFor(user),
  conditions: user.conditions,
  bloodGroup: user.blood_group,
  kicksToday,
  today,
});

module.exports = {
  inputFor,
  postpartumDays,
  present,

  /**
   * One set of numbers, judged on its own: the "what if" tool, and callers
   * that already hold the readings.
   */
  assess({
    age, systolic, diastolic, sugar, temp, heartBpm, fetalBpm, week, history, stage = 'pregnant',
    symptoms = [], conditions = '', bloodGroup = '',
  }, lang = 'en') {
    return present(clinical.assessPerson({
      stage,
      week: Number.isFinite(week) ? week : null,
      ageYears: age,
      vitals: {
        systolic, diastolic, sugar, temp_c: temp, heart_bpm: heartBpm, fetal_bpm: fetalBpm,
      },
      symptoms,
      history: history || {},
      conditions,
      bloodGroup,
    }, lang), lang);
  },

  /**
   * Everything on her record, judged together. `raw` keeps the library's own
   * answer for the care plan, which needs the signs rather than the sentences.
   */
  async forUser(user, { pregnancy = null, lang = user?.language || 'en', vitals, symptoms } = {}) {
    const [v, s, sinceBirth, log] = await Promise.all([
      vitals ?? vitalModel.current(user.id),
      symptoms ?? symptomModel.all(user.id),
      user.stage && user.stage !== 'pregnant' ? postpartumDays(user.id) : null,
      pregnancy?.week >= 24 ? db.one('SELECT kicks FROM daily_logs WHERE user_id = $1 AND date = CURRENT_DATE', [user.id]) : null,
    ]);
    const raw = clinical.assessPerson(inputFor(user, {
      week: pregnancy?.week ?? null, vitals: v, symptoms: s, sinceBirth, kicksToday: log?.kicks ?? null,
    }), lang);
    return { ...present(raw, lang), raw };
  },

  /** The same without `raw`, which must not travel to a screen or a report. */
  async fromLatestVitals(user, pregnancy, lang = user?.language || 'en') {
    const { raw, ...risk } = await this.forUser(user, { pregnancy, lang });
    return risk;
  },
};
