/**
 * Patient API Controller — the clinician-facing endpoints.
 * Reads the caseload and writes care items onto a *specific* patient's account,
 * rather than the current session user.
 */
const patientModel = require('../../models/patientModel');
const analyticsModel = require('../../models/analyticsModel');
const pregnancyModel = require('../../models/pregnancyModel');
const reminderModel = require('../../models/reminderModel');
const symptomModel = require('../../models/symptomModel');
const timelineModel = require('../../models/timelineModel');
const doctorModel = require('../../models/doctorModel');
const { badRequest } = require('../respond');

async function myDoctor(req) { return doctorModel.forUser(req.user.id); }

exports.index = async (req, res, next) => {
  try {
    const doctor = await myDoctor(req);
    if (!doctor) return res.status(403).json({ error: 'No clinician profile is linked to this account' });
    res.json({ data: await patientModel.allForDoctor(doctor.id) });
  } catch (err) { next(err); }
};

exports.show = async (req, res, next) => {
  try {
    const doctor = await myDoctor(req);
    const patient = doctor && await patientModel.findForDoctor(req.params.id, doctor.id);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    res.json({ data: patient });
  } catch (err) { next(err); }
};

/**
 * Her whole record, a page of days at a time (?before, ?show, ?tz). The first
 * page also carries the figures beside it.
 */
exports.timeline = async (req, res, next) => {
  try {
    const doctor = await myDoctor(req);
    if (!doctor || !(await patientModel.existsForDoctor(req.params.id, doctor.id))) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    const { before, show, tz } = req.query;
    const who = { id: doctor.id, userId: req.user.id };
    const [page, overview] = await Promise.all([
      timelineModel.forPatient(req.params.id, who, { before, show, tz }),
      before ? null : timelineModel.overview(req.params.id, who, { tz }),
    ]);
    return res.json({ data: { ...page, overview } });
  } catch (err) { return next(err); }
};

/**
 * Why this clinician may not assign care right now, or null when they may.
 * Order matters: an unverified clinician is told about their own account
 * before anything about the patient.
 */
async function assignBlock(doctor, patientId, doing = 'assigning care') {
  if (doctor.verification !== 'verified') {
    return `Your account must be verified by an administrator before ${doing}`;
  }
  const { ok, reason } = await patientModel.assignability(patientId, doctor.id, doing);
  return ok ? null : reason;
}

/**
 * What clinicians have scheduled for this patient, which of it this clinician
 * may remove, and whether they may assign more — so the screen can say why
 * before they fill in the form, not after.
 */
exports.reminders = async (req, res, next) => {
  try {
    const doctor = await myDoctor(req);
    if (!doctor || !(await patientModel.existsForDoctor(req.params.id, doctor.id))) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    const [list, blocked] = await Promise.all([
      reminderModel.assignedFor(req.params.id),
      assignBlock(doctor, req.params.id),
    ]);
    res.json({
      data: list.map((r) => ({ ...r, mine: r.assignedDoctorId === String(doctor.id) })),
      canAssign: !blocked,
      reason: blocked,
    });
  } catch (err) { next(err); }
};

/**
 * Assign a test, medicine, appointment, vaccine or exercise to this patient.
 * Who it is from is the signed-in clinician — never a name in the body.
 */
exports.assign = async (req, res) => {
  const { id } = req.params;
  try {
    const doctor = await myDoctor(req);
    if (!doctor || !(await patientModel.existsForDoctor(id, doctor.id))) return res.status(404).json({ error: 'Patient not found' });
    const blocked = await assignBlock(doctor, id);
    if (blocked) return res.status(403).json({ error: blocked });
    const made = await reminderModel.assign(id, doctor, req.body);
    res.status(201).json({ data: { ...made, mine: true } });
  } catch (err) {
    return badRequest(res, err);
  }
};

/**
 * Remove one this clinician assigned. Another clinician's, or one she set
 * herself, is "not found" — the same answer as a reminder that does not exist,
 * so the endpoint tells nobody what is on her schedule.
 */
exports.unassign = async (req, res, next) => {
  try {
    const doctor = await myDoctor(req);
    if (!doctor || !(await patientModel.existsForDoctor(req.params.id, doctor.id))) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    // a non-number would reach Postgres as a cast error and answer 500
    if (!/^\d+$/.test(req.params.reminderId)) return res.status(404).json({ error: 'Reminder not found' });
    const removed = await reminderModel.removeAssigned(req.params.reminderId, req.params.id, doctor.id);
    if (!removed) return res.status(404).json({ error: 'Reminder not found' });
    res.status(204).end();
  } catch (err) { next(err); }
};

/**
 * Her expected delivery date: PUT sets or changes it, DELETE goes back to her
 * own. Pregnant patients only, and only by a doctor whose visit is agreed.
 */
const dueDate = (write) => async (req, res) => {
  const { id } = req.params;
  try {
    const doctor = await myDoctor(req);
    const patient = doctor && await patientModel.findForDoctor(id, doctor.id);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    const blocked = await assignBlock(doctor, id, 'setting her delivery date');
    if (blocked) return res.status(403).json({ error: blocked });
    if (patient.stage !== 'pregnant' || !(await write(id, doctor, req.body))) {
      return res.status(409).json({ error: 'Only a pregnant patient has a delivery date' });
    }
    return res.json({ data: await patientModel.findForDoctor(id, doctor.id) });
  } catch (err) {
    return badRequest(res, err);
  }
};
exports.setDueDate = dueDate((id, doctor, body) => pregnancyModel.setDueDate(id, doctor.id, body?.dueDate));
exports.clearDueDate = dueDate(async (id) => { await pregnancyModel.clearDueDate(id); return true; });

/** Her symptom journal, so the clinician sees what she has been logging. */
exports.symptoms = async (req, res, next) => {
  try {
    const doctor = await myDoctor(req);
    if (!doctor || !(await patientModel.existsForDoctor(req.params.id, doctor.id))) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    res.json({ data: await symptomModel.all(req.params.id) });
  } catch (err) { next(err); }
};

/**
 * Practice analytics for the signed-in clinician.
 *
 * Scoped to her own caseload — the insights tab used to render the same four
 * fixtures to every clinician who opened it.
 */
exports.analytics = async (req, res, next) => {
  try {
    const doctor = await doctorModel.forUser(req.user.id);
    if (!doctor) return res.status(404).json({ error: 'No clinician profile on this account' });
    return res.json({ data: await analyticsModel.forDoctor(doctor.id) });
  } catch (err) { return next(err); }
};
