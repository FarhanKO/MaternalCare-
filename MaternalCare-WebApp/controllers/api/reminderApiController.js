/**
 * Reminder API Controller
 * Appointments & reminders for the React dashboard.
 */
const userModel = require('../../models/userModel');
const reminderModel = require('../../models/reminderModel');
const careEndingModel = require('../../models/careEndingModel');
const { badRequest } = require('../respond');

exports.index = async (req, res, next) => {
  try {
    const user = await userModel.current();
    const [list, upNext, ended, done] = await Promise.all([
      req.query.upcoming === 'true' ? reminderModel.upcoming(user.id) : reminderModel.all(user.id),
      reminderModel.next(user.id),
      careEndingModel.endedFor(user.id),
      reminderModel.lastDone(user.id),
    ]);
    // the same rule destroy() enforces, so the screen offers delete exactly when it will work
    const mark = (r) => r && ({
      ...r,
      doneAt: done.get(r.id),
      locked: Boolean(r.assignedBy && r.assignedDoctorId && !ended.has(r.assignedDoctorId)),
    });
    res.json({ data: list.map(mark), next: mark(upNext) });
  } catch (err) { next(err); }
};

/** "Taken" or "Done", pressed on the notification: { at, undo }. */
exports.done = async (req, res) => {
  try {
    const ok = /^\d+$/.test(req.params.id) && await reminderModel.done(req.params.id, req.user.id, req.body?.at, req.body?.undo === true);
    if (!ok) return res.status(404).json({ error: 'Reminder not found' });
    return res.status(204).end();
  } catch (err) { return badRequest(res, err); }
};

exports.create = async (req, res) => {
  try {
    const user = await userModel.current();
    const created = await reminderModel.create(user.id, req.body || {});
    res.status(201).json({ data: created });
  } catch (err) {
    return badRequest(res, err);
  }
};

/** The same reminder on several days: { kind, title, note, seriesId, times: [iso…] }. */
exports.createSeries = async (req, res) => {
  try {
    const user = await userModel.current();
    const created = await reminderModel.createSeries(user.id, req.body || {});
    res.status(201).json({ data: created });
  } catch (err) {
    return badRequest(res, err);
  }
};

/** Remove every day of one of her series. */
exports.destroySeries = async (req, res, next) => {
  try {
    const user = await userModel.current();
    const n = await reminderModel.removeSeries(req.params.seriesId, user.id);
    if (!n) return res.status(404).json({ error: 'Reminder not found' });
    res.status(204).end();
  } catch (err) { next(err); }
};

/**
 * A mother can clear her own reminders, but not care a clinician scheduled for
 * her while that clinician is still caring for her — the assign screen promises
 * exactly that, so it is enforced here rather than only hidden in the UI.
 *
 * Once that care has ended, or the clinician's account is gone, nobody else is
 * left who could take it off her schedule, so it becomes hers to remove.
 */
exports.destroy = async (req, res, next) => {
  try {
    const user = await userModel.current();
    // scoped to her: another mother's reminder answered 204 and named its doctor
    if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'Reminder not found' });
    const row = await reminderModel.findRow(req.params.id, user.id);
    if (!row) return res.status(404).json({ error: 'Reminder not found' });
    if (row.assigned_by && row.assigned_doctor_id != null
        && !(await careEndingModel.active(user.id, row.assigned_doctor_id))) {
      return res.status(403).json({ error: `Only ${row.assigned_by} can remove this` });
    }
    await reminderModel.remove(req.params.id, user.id);
    res.status(204).end();
  } catch (err) { next(err); }
};
