/**
 * Care API Controller — finding a doctor and requesting or buying an
 * appointment. Thin: every rule about who is bookable, which slots are free
 * and what a visit costs lives in the models.
 */
const adminNoticeModel = require('../../models/adminNoticeModel');
const doctorCheckModel = require('../../models/doctorCheckModel');
const doctorModel = require('../../models/doctorModel');
const appointmentModel = require('../../models/appointmentModel');
const feeGuideModel = require('../../models/feeGuideModel');
const userModel = require('../../models/userModel');
const { REGISTERS } = require('../../config/registers');
const { badRequest } = require('../respond');

/** The countries a clinician can register from, for the sign-up form. */
exports.registers = (req, res) => res.json({
  data: REGISTERS.map(({ code, country, council, label, example, check }) => ({ code, country, council, label, example, check })),
});

/** What similar doctors charge, for a doctor choosing a price. Ranges only, never one doctor's. */
exports.feeGuide = async (req, res, next) => {
  try {
    const q = req.query;
    const whole = (v, max) => Math.min(max, Math.max(0, Math.trunc(Number(v)) || 0));
    res.json({ data: await feeGuideModel.forDoctor({
      specialty: String(q.specialty || '').slice(0, 120),
      country: String(q.country || 'BD').slice(0, 2),
      years: whole(q.years, 70), minutes: whole(q.minutes, 1000), days: whole(q.days, 1000),
      asking: req.user?.role === 'clinician' ? req.user.id : null,
    }) });
  } catch (err) { next(err); }
};

/** The register look-up takes seconds, so nobody waits for it. */
const lookUpLater = (doctorId) => {
  doctorCheckModel.lookUp(doctorId).catch((err) => console.warn(`  [licence] look-up not kept: ${err.message}`));
};

exports.me = async (req, res, next) => {
  try {
    const doctor = await doctorModel.withDetails(req.user.id);
    if (!doctor) return res.status(404).json({ error: 'No clinician profile is linked to this account' });
    return res.json({ data: doctor });
  } catch (err) { return next(err); }
};

/** The clinician editing her own entry — see doctorModel.updateForUser. */
exports.updateMe = async (req, res, next) => {
  try {
    const saved = await doctorModel.updateForUser(req.user.id, req.body || {});
    if (!saved) return res.status(404).json({ error: 'No clinician profile is linked to this account' });
    if (saved.verification !== 'verified' && !saved.registerCheck) lookUpLater(saved.id);
    if (saved.proposed || req.body?.licenseNo || req.body?.resubmit) void adminNoticeModel.tell('doctor', saved.id);
    return res.json({ data: await doctorModel.withDetails(req.user.id) });
  } catch (err) {
    if (err.code === 'INVALID_REGISTRATION') {
      return res.status(400).json({ error: err.message, field: err.field });
    }
    return next(err);
  }
};

/** Runs `act` on the asking clinician's own entry and answers with it as it is now. */
const onMine = (act) => async (req, res, next) => {
  try {
    const mine = await doctorModel.forUser(req.user.id);
    if (!mine) return res.status(404).json({ error: 'No clinician profile is linked to this account' });
    if (await act(Number(mine.id), req) === false) return res.status(404).json({ error: 'That is no longer there. Reload the page.' });
    return res.json({ data: await doctorModel.withDetails(req.user.id) });
  } catch (err) { return badRequest(res, err, next); }
};
exports.addDegree = onMine(async (id, req) => { await doctorCheckModel.addDegree(id, req.body || {}); void adminNoticeModel.tell('doctor', id); });
exports.removeDegree = onMine((id, req) => doctorCheckModel.removeDegree(id, Number(req.params.id)));
exports.addProof = onMine((id, req) => doctorCheckModel.addProof(id, req.body || {}));
exports.removeProof = onMine((id, req) => doctorCheckModel.removeProof(id, Number(req.params.id)));

/** A picture sent for the check: its owner and the admins, and no copy is kept on the way. */
exports.proofFile = async (req, res, next) => {
  try {
    const file = await doctorCheckModel.proofFor(Number(req.params.id), req.user);
    if (!file) return res.status(404).json({ error: 'File not found' });
    res.setHeader('Content-Type', file.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.end(file.bytes);
  } catch (err) { return next(err); }
};

exports.doctors = async (req, res, next) => {
  try {
    res.json({ data: await doctorModel.all() });
  } catch (err) { next(err); }
};

/**
 * Ranked recommendations for the signed-in mother. `bookable` tells the client
 * whether anyone can actually see her, so it can show the empty state instead
 * of a list she cannot use.
 */
exports.recommended = async (req, res, next) => {
  try {
    const user = await userModel.current();
    const stage = req.query.stage || user.stage;
    const ranked = await doctorModel.recommend({ stage });
    res.json({
      data: ranked,
      meta: { stage, bookable: ranked.filter((d) => d.bookable).length },
    });
  } catch (err) { next(err); }
};

/**
 * A clinician registering themselves.
 *
 * 201 with the row they will appear as, so the client can show them what a
 * mother will see rather than a success message. A field that failed
 * validation comes back named, because "check your details" on a form of
 * eight is not help.
 */
exports.registerDoctor = async (req, res, next) => {
  try {
    const doctor = await doctorModel.register(req.body || {});
    void adminNoticeModel.tell('licence', doctor.id);
    lookUpLater(doctor.id);
    return res.status(201).json({ data: doctor });
  } catch (err) {
    if (err.code === 'INVALID_REGISTRATION') {
      return res.status(400).json({ error: err.message, field: err.field, ...(err.emailTaken ? { code: 'EMAIL_TAKEN' } : {}) });
    }
    return next(err);
  }
};

exports.slots = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!(await doctorModel.exists(id))) return res.status(404).json({ error: 'Clinician not found' });
    const now = new Date();
    const date = req.query.date
      || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    res.json({ data: await appointmentModel.slots(id, date) });
  } catch (err) { next(err); }
};

/** What this clinician charges: the visit alone, or the visit plus messaging. */
exports.plans = async (req, res, next) => {
  try {
    const doctor = await doctorModel.find(req.params.id);
    if (!doctor) return res.status(404).json({ error: 'Clinician not found' });
    return res.json({
      data: doctorModel.plansFor(doctor),
      meta: { chatDays: doctor.chatDays },
    });
  } catch (err) { return next(err); }
};

/** The doctor's request inbox. */
exports.doctorAppointments = async (req, res, next) => {
  try {
    const { id } = req.params;
    const mine = await doctorModel.forUser(req.user.id);
    if (!mine || String(mine.id) !== String(id)) return res.status(403).json({ error: 'You can only open your own clinic inbox' });
    res.json({ data: await appointmentModel.forDoctor(id) });
  } catch (err) { next(err); }
};

exports.myAppointments = async (req, res, next) => {
  try {
    const user = await userModel.current();
    res.json({ data: await appointmentModel.requestsFor(user.id) });
  } catch (err) { next(err); }
};

/** Her care team, for the profile — the same list the chat uses. */
exports.myCareTeam = async (req, res, next) => {
  try {
    const user = await userModel.current();
    const rows = await doctorModel.careTeamFor(user.id);
    res.json({
      data: rows.map((d) => ({
        id: String(d.id),
        name: d.name,
        role: d.specialty || 'Clinician',
        careOpen: Boolean(d.care_open),
      })),
    });
  } catch (err) { next(err); }
};

exports.requestAppointment = async (req, res) => {
  const { doctorId, date, time, reason } = req.body || {};
  try {
    const user = await userModel.current();
    const created = await appointmentModel.request(user.id, doctorId, { date, time, reason });
    res.status(201).json({ data: created });
  } catch (err) {
    // a taken slot is not a failure the mother caused — hand back a way forward
    if (err.code === 'SLOT_TAKEN') {
      return res.status(409).json({ error: err.message, code: err.code, alternatives: err.alternatives });
    }
    if (err.code === 'NOT_BOOKABLE') {
      return res.status(409).json({ error: err.message, code: err.code });
    }
    return badRequest(res, err);
  }
};

/**
 * Buy a slot outright. The fee is never read from the request body — the model
 * takes it from the clinician — so the client cannot name its own price.
 */
exports.payAndBook = async (req, res) => {
  const {
    doctorId, date, time, reason, method, plan, expectBdt,
  } = req.body || {};
  try {
    const user = await userModel.current();
    const booked = await appointmentModel.bookPaid(user.id, doctorId, {
      date, time, reason, method, plan, expectBdt,
    });
    res.status(201).json({ data: booked });
  } catch (err) {
    if (err.code === 'SLOT_TAKEN') {
      return res.status(409).json({ error: err.message, code: err.code, alternatives: err.alternatives });
    }
    if (err.code === 'NOT_BOOKABLE' || err.code === 'PRICE_CHANGED') {
      return res.status(409).json({ error: err.message, code: err.code });
    }
    return badRequest(res, err);
  }
};

/** Doctor accepts or declines. */
exports.respond = async (req, res) => {
  const { status, note } = req.body || {};
  try {
    const doctor = await doctorModel.forUser(req.user.id);
    if (!doctor) return res.status(403).json({ error: 'No clinician profile is linked to this account' });
    const updated = await appointmentModel.respond(req.params.id, status, note, doctor.id);
    if (!updated) return res.status(404).json({ error: 'Request not found' });
    res.json({ data: updated });
  } catch (err) {
    return badRequest(res, err);
  }
};

/**
 * Cancel, with a reason.
 *
 * `side` says who is doing it — the mother from her own list, the clinician
 * from the inbox. The reason has to come from that side's vocabulary, so the
 * clinic can count cancellations by cause instead of only seeing empty slots.
 */
exports.cancel = async (req, res, next) => {
  const side = req.body?.side === 'doctor' ? 'doctor' : 'mother';
  try {
    const user = await userModel.current();
    const doctor = side === 'doctor' ? await doctorModel.forUser(req.user.id) : null;
    if (side === 'doctor' && (!doctor || String(doctor.id) !== String(req.body?.doctorId))) {
      return res.status(403).json({ error: 'You can only cancel appointments from your own clinic' });
    }
    const cancelled = await appointmentModel.cancelWithReason(req.params.id, {
      by: side,
      userId: user.id,
      doctorId: doctor?.id,
      reason: req.body?.reason || 'other',
      note: req.body?.note,
    });
    if (!cancelled) return res.status(404).json({ error: 'Appointment not found' });
    return res.json({ data: cancelled });
  } catch (err) {
    if (err instanceof appointmentModel.NotBookableError) {
      return res.status(400).json({ error: err.message });
    }
    // "That date has passed" and friends are the caller's to fix: 400, not 500
    return badRequest(res, err, next);
  }
};

/** The reasons one side may give for cancelling. */
exports.cancelReasons = async (req, res) => {
  const side = req.query.side === 'doctor' ? 'doctor' : 'mother';
  res.json({ data: appointmentModel.cancelReasons(side), meta: { side } });
};

/**
 * Move an appointment to another slot.
 *
 * The whole of F11's "rescheduling" — until now a mother whose Tuesday stopped
 * working could only cancel and rejoin the queue at the back, behind everyone
 * who had not had to change anything.
 */
exports.reschedule = async (req, res, next) => {
  const side = req.body?.side === 'doctor' ? 'doctor' : 'mother';
  try {
    const user = await userModel.current();
    const doctor = side === 'doctor' ? await doctorModel.forUser(req.user.id) : null;
    if (side === 'doctor' && (!doctor || String(doctor.id) !== String(req.body?.doctorId))) {
      return res.status(403).json({ error: 'You can only move appointments from your own clinic' });
    }
    const moved = await appointmentModel.reschedule(req.params.id, {
      by: side,
      userId: user.id,
      doctorId: doctor?.id,
      date: req.body?.date,
      time: req.body?.time,
      reason: req.body?.reason,
    });
    if (!moved) return res.status(404).json({ error: 'Appointment not found' });
    return res.json({ data: moved, meta: { changes: await appointmentModel.changes(req.params.id) } });
  } catch (err) {
    // a taken slot is not the caller's fault — hand back somewhere else to go
    if (err.code === 'SLOT_TAKEN') {
      return res.status(409).json({
        error: 'Somebody took that time while you were choosing',
        code: 'SLOT_TAKEN',
        alternatives: err.alternatives,
      });
    }
    if (err instanceof appointmentModel.NotBookableError) {
      return res.status(400).json({ error: err.message });
    }
    // "That date has passed" is hers to fix: 400 with the message, not a 500
    return badRequest(res, err, next);
  }
};

/**
 * Everywhere an appointment has been moved from.
 *
 * Only for the two people in it — the mother it belongs to, or the
 * clinician whose diary it sits in. The history carries the reason each
 * side gave for moving it, and appointment ids are small integers.
 */
exports.changes = async (req, res, next) => {
  try {
    const appointment = await appointmentModel.find(req.params.id);
    if (!appointment) return res.status(404).json({ error: 'Appointment not found' });
    const doctor = req.user.role === 'clinician' ? await doctorModel.forUser(req.user.id) : null;
    const hers = appointment.patientId === String(req.user.id);
    const theirs = doctor && appointment.doctorId === String(doctor.id);
    if (!hers && !theirs) return res.status(404).json({ error: 'Appointment not found' });
    return res.json({ data: await appointmentModel.changes(req.params.id) });
  } catch (err) { return next(err); }
};
