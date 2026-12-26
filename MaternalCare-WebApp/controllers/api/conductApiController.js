/**
 * Conduct API Controller — hidden ratings between a mother and her doctor.
 * Both sides send them; only an admin reads them (the role check is on the
 * routes).
 */
const conductModel = require('../../models/conductModel');
const doctorModel = require('../../models/doctorModel');
const { badRequest } = require('../respond');

/** Who is rating whom. `:personId` is the other one: a doctor's id for her, hers for a doctor. */
async function pair(req) {
  if (req.user.role === 'mother') {
    return { author: 'mother', ids: { motherId: req.user.id, doctorId: Number(req.params.personId) } };
  }
  const doctor = await doctorModel.forUser(req.user.id);
  return doctor && { author: 'doctor', ids: { motherId: Number(req.params.personId), doctorId: Number(doctor.id) } };
}

exports.form = async (req, res, next) => {
  try {
    const p = await pair(req);
    if (!p) return res.status(404).json({ error: 'No clinician profile on this account' });
    return res.json({ data: await conductModel.form(p.author, p.ids) });
  } catch (err) { return next(err); }
};

exports.create = async (req, res, next) => {
  try {
    const p = await pair(req);
    if (!p) return res.status(404).json({ error: 'No clinician profile on this account' });
    return res.status(201).json({ data: await conductModel.create(p.author, p.ids, req.body || {}) });
  } catch (err) { return badRequest(res, err, next); }
};

/** What needs an admin by default; every rating with ?state=all. */
exports.index = async (req, res, next) => {
  try {
    const [ratings, people, open] = await Promise.all([
      conductModel.list({ open: req.query.state !== 'all' }),
      conductModel.people(),
      conductModel.openCount(),
    ]);
    return res.json({ data: { ratings, people }, meta: { open } });
  } catch (err) { return next(err); }
};

exports.review = async (req, res, next) => {
  try {
    if (!(await conductModel.review(req.params.id, req.user.id, req.body?.note))) {
      return res.status(404).json({ error: 'Rating not found, or already reviewed' });
    }
    return res.status(204).end();
  } catch (err) { return next(err); }
};
