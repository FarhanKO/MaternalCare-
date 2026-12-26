/**
 * Video Call API — clinician-started consultations over LiveKit.
 *
 * Starting a call is routed through session.requireRole('clinician'); every
 * other action checks, in the model, that the signed-in person is on that
 * call and on which side. See models/videoCallModel for the rules.
 */
const videoCallModel = require('../../models/videoCallModel');
const pushModel = require('../../models/pushModel');
const livekit = require('../../config/livekit');
const medgemma = require('../../models/ai/medgemmaClient');
const { badRequest } = require('../respond');

const { CallError } = videoCallModel;

function fail(res, err, next) {
  if (err instanceof CallError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  return badRequest(res, err, next);
}

/** Whether calls are on here, so a screen can say so rather than offer a dead button. */
exports.capability = (req, res) => {
  res.json({
    data: {
      enabled: livekit.available(),
      ringSeconds: videoCallModel.RING_SECONDS,
      aiSummary: medgemma.available(),
    },
  });
};

/** A clinician rings a patient. */
exports.start = async (req, res, next) => {
  try {
    const { call, join, raw } = await videoCallModel.start(req.user, {
      patientId: req.body?.patientId,
      appointmentId: req.body?.appointmentId ?? null,
      kind: req.body?.kind ?? 'video',
    });
    // her phone, if she has let this site notify her; the dashboard also
    // polls, so a failed or missing push only costs the closed-app case
    pushModel.sendToUser(raw.mother_id, {
      title: `${raw.doctor_name} is calling`,
      body: `${raw.kind === 'audio' ? 'Audio' : 'Video'} consultation · tap to answer`,
      kind: 'call',
      tag: `call-${raw.id}`,
      url: `/mother?call=${raw.id}`,
    }).catch((err) => console.warn(`  [calls] push for call #${raw.id} failed: ${err.message}`));
    res.status(201).json({ data: { call, join } });
  } catch (err) { fail(res, err, next); }
};

exports.incoming = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await videoCallModel.incoming(req.user) });
  } catch (err) { fail(res, err, next); }
};

exports.live = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await videoCallModel.live(req.user) });
  } catch (err) { fail(res, err, next); }
};

exports.history = async (req, res, next) => {
  try {
    res.json({
      data: await videoCallModel.history(req.user, {
        patientId: req.query.patientId || null,
        limit: req.query.limit,
      }),
    });
  } catch (err) { fail(res, err, next); }
};

exports.show = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await videoCallModel.status(req.params.id, req.user) });
  } catch (err) { fail(res, err, next); }
};

exports.answer = async (req, res, next) => {
  try { res.json({ data: await videoCallModel.answer(req.params.id, req.user) }); } catch (err) { fail(res, err, next); }
};

exports.rejoin = async (req, res, next) => {
  try { res.json({ data: await videoCallModel.rejoin(req.params.id, req.user) }); } catch (err) { fail(res, err, next); }
};

exports.end = async (req, res, next) => {
  try { res.json({ data: await videoCallModel.hangUp(req.params.id, req.user) }); } catch (err) { fail(res, err, next); }
};

exports.notes = async (req, res, next) => {
  try { res.json({ data: await videoCallModel.notes(req.params.id, req.user) }); } catch (err) { fail(res, err, next); }
};

exports.saveNotes = async (req, res, next) => {
  try {
    res.json({ data: await videoCallModel.saveNotes(req.params.id, req.user, req.body || {}) });
  } catch (err) { fail(res, err, next); }
};

exports.draftSummary = async (req, res, next) => {
  try {
    res.json({
      data: await videoCallModel.draftSummary(req.params.id, req.user, {
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
        lang: req.body?.lang === 'bn' ? 'bn' : 'en',
      }),
    });
  } catch (err) { fail(res, err, next); }
};
