/**
 * Report readings API — reading her test reports, and keeping what she confirmed.
 *
 *   GET    /report-readings              may one be read for her, and those waiting for her
 *   POST   /report-readings              { documentIds } → reading begins; it goes on without her
 *   POST   /report-readings/:id/again    one that did not work out, once more
 *   POST   /report-readings/:id/confirm  { on, results, findings }: what she left on the list
 *   DELETE /report-readings/:id          not wanted; the papers stay
 *   PUT    /report-readings/consent      { yes }
 *   GET    /report-readings/of/:documentId  what was taken from one paper, or null
 */
const aiPlanModel = require('../../models/aiPlanModel');
const readings = require('../../models/reportReadingModel');
const { DocumentError } = require('../../models/documentModel');

const isId = (v) => /^\d{1,9}$/.test(v);
const handled = (fn) => async (req, res, next) => {
  try { return await fn(req, res); } catch (err) {
    return err instanceof DocumentError ? res.status(400).json({ error: err.message, code: err.code }) : next(err);
  }
};
const gone = (res) => res.status(404).json({ error: 'This is not here any more' });

exports.state = handled(async (req, res) => res.json({ data: await readings.state(req.user) }));
exports.start = handled(async (req, res) => res.status(202).json({ data: await readings.start(req.user, req.body?.documentIds) }));
exports.again = handled(async (req, res) => (isId(req.params.id) ? res.status(202).json({ data: await readings.again(req.user, req.params.id) }) : gone(res)));
exports.confirm = handled(async (req, res) => {
  const data = isId(req.params.id) ? await readings.confirm(req.user, req.params.id, req.body || {}) : null;
  return data ? res.json({ data }) : gone(res);
});
exports.dismiss = handled(async (req, res) => {
  if (isId(req.params.id)) await readings.dismiss(req.user, req.params.id);
  return res.status(204).end();
});
exports.consent = handled(async (req, res) => {
  if (typeof req.body?.yes !== 'boolean') return res.status(400).json({ error: 'Expected { yes: true or false }' });
  await aiPlanModel.setReportConsent(req.user.id, req.body.yes);
  return res.json({ data: await aiPlanModel.overview(req.user) });
});
exports.of = handled(async (req, res) => res.json({ data: isId(req.params.id) ? await readings.of(req.params.id, req.user.id) : null }));
