/**
 * Prescription API — reading a prescription, and keeping what she confirmed.
 *
 *   GET  /prescriptions        may one be read for her, and what she has not looked at yet
 *   POST /prescriptions/read   { dataUrl, takenOn } → a list to check; nothing is stored
 *   POST /prescriptions        the paper, with `taken`: what she left on the list
 *   POST /prescriptions/seen   she has opened the notification
 *   PUT  /prescriptions/consent { yes }
 *   GET  /prescriptions/:id    what was taken from one paper, or null
 */
const aiPlanModel = require('../../models/aiPlanModel');
const prescriptionModel = require('../../models/prescriptionModel');
const { DocumentError } = require('../../models/documentModel');

const refuse = (res, err, next) => (err instanceof DocumentError ? res.status(400).json({ error: err.message, code: err.code }) : next(err));

exports.state = async (req, res, next) => {
  try { return res.json({ data: await prescriptionModel.state(req.user) }); } catch (err) { return next(err); }
};
exports.read = async (req, res, next) => {
  try { return res.json({ data: await prescriptionModel.read(req.user, req.body || {}) }); } catch (err) { return refuse(res, err, next); }
};
exports.save = async (req, res, next) => {
  try { return res.status(201).json({ data: await prescriptionModel.save(req.user, req.body || {}) }); } catch (err) { return refuse(res, err, next); }
};
exports.seen = async (req, res, next) => {
  try { await prescriptionModel.seen(req.user.id); return res.status(204).end(); } catch (err) { return next(err); }
};
exports.consent = async (req, res, next) => {
  try {
    if (typeof req.body?.yes !== 'boolean') return res.status(400).json({ error: 'Expected { yes: true or false }' });
    await aiPlanModel.setPrescriptionConsent(req.user.id, req.body.yes);
    return res.json({ data: await aiPlanModel.overview(req.user) });
  } catch (err) { return next(err); }
};
exports.show = async (req, res, next) => {
  try {
    const found = /^\d{1,9}$/.test(req.params.id) ? await prescriptionModel.of(req.params.id, req.user.id) : null;
    return res.json({ data: found });
  } catch (err) { return next(err); }
};
