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
const callSummary = require('../../models/callSummary');
const voiceModel = require('../../models/voiceModel');
const aiPlanModel = require('../../models/aiPlanModel');
const { badRequest } = require('../respond');

const { CallError } = videoCallModel;

function fail(res, err, next) {
  if (err instanceof CallError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  return badRequest(res, err, next);
}

/** Whether calls are on here, so a screen can say so rather than offer a dead button. */
exports.capability = async (req, res, next) => {
  try {
    const me = req.user?.email ? [req.user.email] : [];
    res.json({
      data: {
        enabled: livekit.available(),
        ringSeconds: videoCallModel.RING_SECONDS,
        aiSummary: callSummary.available(me),
        // whether her next call is analysed; for a doctor it goes by the patient, so it comes with the call
        analysis: req.user?.role === 'mother' ? await aiPlanModel.nextCall(req.user.id) : null,
        // speech is turned into text here; without a service the browser does it, where it can
        speech: voiceModel.available(),
        // a test account: on a call with another one, a free service that keeps the sound does it.
        // Whether this call is one comes with the call (videoCallModel.tokenFor)
        speechTest: voiceModel.isTest(me),
      },
    });
  } catch (err) { next(err); }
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
      // for the app's own call panel
      callId: raw.id,
      name: raw.doctor_name,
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
    const { calls, more } = await videoCallModel.history(req.user, {
      patientId: req.query.patientId || null,
      limit: req.query.limit,
      before: req.query.before,
    });
    res.json({ data: calls, meta: { more } });
  } catch (err) { fail(res, err, next); }
};

exports.show = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await videoCallModel.status(req.params.id, req.user) });
  } catch (err) { fail(res, err, next); }
};

/** Answered or given up: the notification on her phone stops ringing. The browser's goes by itself. */
const stopRinging = (id) => void videoCallModel.motherOf(id)
  .then((mother) => mother && pushModel.sendToApp(mother, { kind: 'call-end', callId: id }))
  .catch((err) => console.warn(`  [calls] call #${id} may ring on: ${err.message}`));

exports.answer = async (req, res, next) => {
  try { const data = await videoCallModel.answer(req.params.id, req.user); stopRinging(req.params.id); res.json({ data }); } catch (err) { fail(res, err, next); }
};

exports.rejoin = async (req, res, next) => {
  try { res.json({ data: await videoCallModel.rejoin(req.params.id, req.user) }); } catch (err) { fail(res, err, next); }
};

exports.end = async (req, res, next) => {
  try { const data = await videoCallModel.hangUp(req.params.id, req.user); stopRinging(req.params.id); res.json({ data }); } catch (err) { fail(res, err, next); }
};

exports.notes = async (req, res, next) => {
  try { res.json({ data: await videoCallModel.notes(req.params.id, req.user) }); } catch (err) { fail(res, err, next); }
};

/** What the other side has written since: polled during a call, so never cached. */
exports.shared = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await videoCallModel.shared(req.params.id, req.user, { after: req.query.after }) });
  } catch (err) { fail(res, err, next); }
};

exports.say = async (req, res, next) => {
  try {
    res.status(201).json({ data: await videoCallModel.say(req.params.id, req.user, req.body?.body) });
  } catch (err) { fail(res, err, next); }
};

exports.addPicture = async (req, res, next) => {
  try {
    res.status(201).json({ data: await videoCallModel.addPicture(req.params.id, req.user, req.body || {}) });
  } catch (err) { fail(res, err, next); }
};

exports.removePicture = async (req, res, next) => {
  try {
    await videoCallModel.removePicture(req.params.id, req.user, req.params.pictureId);
    res.status(204).end();
  } catch (err) { fail(res, err, next); }
};

/** Words from this person's own microphone: as text, or as a few seconds of sound to turn into it. */
exports.speech = async (req, res, next) => {
  const { audio, text, ago, lang } = req.body || {};
  try {
    const data = audio
      ? await videoCallModel.addSpeechAudio(req.params.id, req.user, { audio, ago, lang })
      : await videoCallModel.addSpeechText(req.params.id, req.user, { text, ago });
    res.status(201).json({ data });
  } catch (err) {
    if (err.code === 'NOT_CONFIGURED') return res.status(503).json({ error: err.message, code: err.code });
    if (err.code === 'UPSTREAM' || err.code === 'TIMEOUT') {
      console.error('[calls] speech to text:', err.message, err.detail || '');
      return res.status(502).json({ error: err.message, code: err.code });
    }
    return fail(res, err, next);
  }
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
        missing: req.body?.missing === true,
        save: true,
      }),
    });
  } catch (err) { fail(res, err, next); }
};
