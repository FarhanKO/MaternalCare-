/**
 * API routes — JSON interface consumed by the React client (frontend/).
 * routes → controllers → models; the guard below applies to every route.
 */
const express = require('express');
const router = express.Router();

const symptomApi = require('../controllers/api/symptomApiController');
const reminderApi = require('../controllers/api/reminderApiController');
const patientApi = require('../controllers/api/patientApiController');
const careApi = require('../controllers/api/careApiController');
const messageApi = require('../controllers/api/messageApiController');
const documentApi = require('../controllers/api/documentApiController');
const sosApi = require('../controllers/api/sosApiController');
const guardianApi = require('../controllers/api/guardianApiController');
const communityApi = require('../controllers/api/communityApiController');
const accountApi = require('../controllers/api/accountApiController');
const profileApi = require('../controllers/api/profileApiController');
const childApi = require('../controllers/api/childApiController');
const vaccinePlanApi = require('../controllers/api/vaccinePlanApiController');
const exercisePlanApi = require('../controllers/api/exercisePlanApiController');
const insightsApi = require('../controllers/api/insightsApiController');
const aiApi = require('../controllers/api/aiApiController');
const prescriptionApi = require('../controllers/api/prescriptionApiController');
const reportReadingApi = require('../controllers/api/reportReadingApiController');
const sessionApi = require('../controllers/api/sessionApiController');
const stageApi = require('../controllers/api/stageApiController');
const vitalApi = require('../controllers/api/vitalApiController');
const networkApi = require('../controllers/api/networkApiController');
const reportApi = require('../controllers/api/reportApiController');
const guidanceApi = require('../controllers/api/guidanceApiController');
const voiceApi = require('../controllers/api/voiceApiController');
const moderationApi = require('../controllers/api/moderationApiController');
const adminApi = require('../controllers/api/adminApiController');
const feedbackApi = require('../controllers/api/feedbackApiController');
const conductApi = require('../controllers/api/conductApiController');
const weatherApi = require('../controllers/api/weatherApiController');
const videoCallApi = require('../controllers/api/videoCallApiController');
const careEndingApi = require('../controllers/api/careEndingApiController');
const riskApi = require('../controllers/api/riskApiController');
const authApi = require('../controllers/api/authApiController');
const pushApi = require('../controllers/api/pushApiController');
const session = require('../middleware/session');
const rateLimit = require('../middleware/rateLimit');
const once = require('../middleware/once');

/*
 * Everything below this line needs a signed-in account.
 *
 * Listed as exceptions rather than applied route by route, because the
 * failure mode of the other arrangement is silent: a new endpoint added
 * without its guard serves patient records to anybody, and nothing complains.
 * This way a new route is protected by default and has to be argued out of it.
 *
 * The exceptions:
 *   /auth/*      you cannot sign in while signed in
 *   /guardian/*  carries its own capability token, held by a family member
 *                who has no account here
 *   /community/images  <img> tags cannot send credentials in every context,
 *                and these are already unguessable UUID filenames
 *   /community/news/pictures  <img> again; small pictures of public news,
 *                the same for everybody in a group
 *   /doctors/register  a clinician signing up has no account yet
 *   /doctors/registers the countries that form offers
 *   /doctors/fee-guide what similar doctors charge, shown on that form
 *
 * /network used to be here too. It lists this machine's private addresses
 * and interface names for the guardian pairing link — which only a signed-in
 * mother builds, so there was never a caller that needed it without a
 * session, and nothing else should learn the LAN layout from it.
 */
// GET /doctors is the public directory: the Consultants page showed its live
// panel only to signed-in users, i.e. never to the visitors it is written for
const PUBLIC = [/^\/auth\//, /^\/guardian\//, /^\/community\/images\//, /^\/community\/news\/pictures\//, /^\/doctors\/register$/, /^\/doctors\/registers$/, /^\/doctors\/fee-guide$/, /^\/doctors$/, /^\/plans$/];

/*
 * Every :id in these routes is a database integer. "abc" used to reach
 * Postgres and come back as a 500 quoting its own error text.
 */
for (const name of ['id', 'doctorId', 'patientId', 'personId', 'degreeId']) {
  router.param(name, (req, res, next, value) => {
    const v = String(value);
    // a signed-in device is named by a hex hash, not a number
    const sessionKey = req.path.startsWith('/auth/sessions/') && /^[a-f0-9]{16,128}$/.test(v);
    if (sessionKey || /^\d{1,10}$/.test(v)) return next();
    return res.status(404).json({ error: 'Not found', code: 'BAD_ID' });
  });
}

router.use((req, res, next) => {
  if (req.method === 'OPTIONS') return next();
  if (PUBLIC.some((rx) => rx.test(req.path))) return next();
  return session.requireUser(req, res, next);
});

// a button pressed twice does its work once
router.use(once());

/* the signed-in user + her pregnancy summary */
router.get('/me', sessionApi.show);

/* update the signed-in user's life stage (set at the end of onboarding) */
router.patch('/me', sessionApi.setStage);
/* the change with its dates, whether to ask today, "not yet", and taking it back */
router.get('/stage', session.requireRole('mother'), stageApi.check);
router.post('/stage', session.requireRole('mother'), stageApi.change);
router.post('/stage/later', session.requireRole('mother'), stageApi.later);
router.post('/stage/undo', session.requireRole('mother'), stageApi.undo);
router.get('/me/language', sessionApi.language);

/* ------------------------------------------------------------ auth */
/* the routes that check a password are the routes worth guessing at, so
   they are the ones that count attempts — see middleware/rateLimit */
router.post('/auth/login', rateLimit.login, authApi.login);
router.post('/auth/logout', authApi.logout);
router.post('/auth/forgot', rateLimit.forgot, authApi.forgotPassword);
router.get('/auth/reset', rateLimit.reset, authApi.checkReset);
router.post('/auth/reset', rateLimit.reset, authApi.resetPassword);
/* an invited admin chooses a password; the invitation's token is the credential */
router.post('/auth/admin-invite/check', rateLimit.reset, authApi.checkAdminInvite);
router.post('/auth/admin-invite', rateLimit.reset, authApi.acceptAdminInvite);
router.get('/auth/session', authApi.session);
router.post('/auth/register', rateLimit.register, authApi.register);
router.post('/auth/password', session.requireUser, rateLimit.password, authApi.changePassword);
/* where this account is signed in, and ending sessions that are not this one */
router.get('/auth/sessions', session.requireUser, authApi.sessions);
router.delete('/auth/sessions', session.requireUser, authApi.revokeOtherSessions);
router.delete('/auth/sessions/:id', session.requireUser, authApi.revokeSession);
/* names and emails for the sign-in screen; never the passwords */
router.get('/auth/demo-accounts', authApi.demoAccounts);
router.patch('/me/language', sessionApi.setLanguage);

/* patients — the clinician's caseload */
router.get('/patients', session.requireRole('clinician'), patientApi.index);
/* practice analytics, counted from her own caseload */
router.get('/analytics', session.requireRole('clinician'), patientApi.analytics);
router.get('/patients/:id', session.requireRole('clinician'), patientApi.show);
router.get('/patients/:id/timeline', session.requireRole('clinician'), patientApi.timeline);
router.get('/patients/:id/reminders', session.requireRole('clinician'), patientApi.reminders);
router.get('/patients/:id/symptoms', session.requireRole('clinician'), patientApi.symptoms);
router.post('/patients/:id/reminders', session.requireRole('clinician'), patientApi.assign);
router.delete('/patients/:id/reminders/:reminderId', session.requireRole('clinician'), patientApi.unassign);
router.put('/patients/:id/due-date', session.requireRole('clinician'), patientApi.setDueDate);
router.delete('/patients/:id/due-date', session.requireRole('clinician'), patientApi.clearDueDate);
router.get('/patients/:id/guidance', session.requireRole('clinician'), guidanceApi.forPatient);

/* the personalised nutrition, movement and lifestyle plan */
router.get('/guidance', guidanceApi.mine);

/* F13: the rule engine and the FastAPI classifier, side by side */
router.get('/risk', riskApi.mine);
router.post('/risk/simulate', riskApi.simulate);
router.get('/risk/model', riskApi.modelCard);
router.get('/patients/:id/risk', session.requireRole('clinician'), riskApi.forPatient);

/* finding a doctor */
router.get('/doctors', careApi.doctors);
router.get('/doctors/recommended', careApi.recommended);
router.get('/me/doctor', session.requireRole('clinician'), careApi.me);
router.patch('/me/doctor', session.requireRole('clinician'), careApi.updateMe);
/* her degrees, and optional pictures that help an admin check them */
router.post('/me/doctor/degrees', session.requireRole('clinician'), rateLimit.proof, careApi.addDegree);
router.delete('/me/doctor/degrees/:id', session.requireRole('clinician'), careApi.removeDegree);
router.post('/me/doctor/proofs', session.requireRole('clinician'), rateLimit.proof, careApi.addProof);
router.delete('/me/doctor/proofs/:id', session.requireRole('clinician'), careApi.removeProof);
router.get('/doctor-proofs/:id/file', session.requireRole('clinician', 'admin'), careApi.proofFile);
router.get('/doctors/registers', careApi.registers);
router.get('/doctors/fee-guide', careApi.feeGuide);
// a clinician signing themselves up — the only way a doctor enters the list
router.post('/doctors/register', rateLimit.register, careApi.registerDoctor);
router.get('/doctors/:id/slots', careApi.slots);
router.get('/doctors/:id/plans', careApi.plans);
router.get('/doctors/:id/appointments', session.requireRole('clinician'), careApi.doctorAppointments);

/* appointment requests — the mother asks, the doctor answers */
router.get('/appointments', careApi.myAppointments);
/* "Your care team" on her profile — same people as /care-team, without the chat fields */
router.get('/me/care-team', careApi.myCareTeam);
router.post('/appointments', careApi.requestAppointment);
/* paid booking — the fee confirms the slot, so there is nothing to answer */
router.post('/appointments/paid', careApi.payAndBook);
router.patch('/appointments/:id', session.requireRole('clinician'), careApi.respond);
router.delete('/appointments/:id', careApi.cancel);
/* F11: move an appointment rather than losing your place in the queue */
router.patch('/appointments/:id/reschedule', careApi.reschedule);
router.get('/appointments/:id/changes', careApi.changes);
router.get('/cancel-reasons', careApi.cancelReasons);

/* video consultations — only a clinician starts one; both read the notes, each keeps a summary */
router.get('/calls/capability', videoCallApi.capability);
router.get('/calls/incoming', videoCallApi.incoming);
router.get('/calls/live', videoCallApi.live);
router.get('/calls', videoCallApi.history);
router.post('/calls', session.requireRole('clinician'), videoCallApi.start);
router.get('/calls/:id', videoCallApi.show);
router.post('/calls/:id/answer', session.requireRole('mother'), videoCallApi.answer);
router.post('/calls/:id/rejoin', videoCallApi.rejoin);
router.post('/calls/:id/end', videoCallApi.end);
router.get('/calls/:id/notes', videoCallApi.notes);
router.put('/calls/:id/notes', videoCallApi.saveNotes);
router.get('/calls/:id/shared', videoCallApi.shared);
router.post('/calls/:id/messages', rateLimit.callMessage, videoCallApi.say);
router.post('/calls/:id/pictures', rateLimit.callPicture, videoCallApi.addPicture);
router.delete('/calls/:id/pictures/:pictureId', videoCallApi.removePicture);
router.post('/calls/:id/speech', rateLimit.callSpeech, videoCallApi.speech);
router.post('/calls/:id/summary-draft', rateLimit.callSummary, videoCallApi.draftSummary);

/* ending the care relationship — either side, with a reason */
router.get('/care-endings/reasons', careEndingApi.reasons);
router.get('/care-endings', careEndingApi.mine);
router.post('/care-endings/:doctorId', careEndingApi.endByMother);
router.get('/doctors/:doctorId/care-endings', session.requireRole('clinician'), careEndingApi.forDoctor);
router.post('/doctors/:doctorId/care-endings/:patientId', session.requireRole('clinician'), careEndingApi.endByDoctor);

/* profile: name, photo, bio — previously lost on every refresh */
router.get('/profile', profileApi.show);
router.patch('/profile', profileApi.update);
/* everything the onboarding questionnaire asked — see profileApiController */
router.get('/onboarding', profileApi.onboarding);
router.put('/onboarding', profileApi.saveOnboarding);

/* speech to text for the symptom logger — optional, see models/voiceModel */
router.get('/voice/capability', voiceApi.capability);
router.post('/voice/transcribe', voiceApi.transcribe);
router.get('/profile/avatar/:file', profileApi.avatar);

/* weight gain vs the range recommended for her starting BMI */
router.get('/weight-gain', profileApi.weightGain);

/* the downloadable health report — same document, both sides */
router.get('/report.pdf', reportApi.mine);
router.get('/patients/:id/report.pdf', session.requireRole('clinician'), reportApi.forPatient);

/* where this server can be reached from — the guardian pairing link needs it */
router.get('/network', networkApi.index);

/* vitals — the readings behind the trend charts */
router.get('/vitals', vitalApi.index);
router.post('/vitals', vitalApi.create);

/* mood, kicks and hydration she reports each day */
router.get('/daily-log', profileApi.dailyLog);
router.put('/daily-log', profileApi.saveDailyLog);
router.post('/daily-log/quick', session.requireRole('mother'), profileApi.quickLog);

/* community board */
router.get('/community/news', communityApi.news);
router.get('/community/news/pictures/:story', communityApi.newsPicture);
router.get('/community/interests', communityApi.interests);
/* weather where she is, for the appreciation messages (coordinates rounded server-side) */
router.get('/weather', weatherApi.current);
router.get('/community/posts', communityApi.index);
/* the sidebar's cohort figures — counted per mother, from her own week */
router.get('/community/week-group', communityApi.weekGroup);
router.post('/community/posts', communityApi.create);
router.post('/community/posts/:id/comments', communityApi.comment);
router.post('/community/posts/:id/heart', communityApi.heart);
router.get('/community/images/:file', communityApi.image);

/* reporting — :target is 'posts' or 'comments' */
router.post('/community/:target/:id/report', communityApi.report);

/* moderation — what members report on the board; an admin decides */
router.get('/moderation/reports', session.requireRole('admin'), moderationApi.queue);
router.get('/moderation/count', session.requireRole('admin'), moderationApi.count);
router.post('/moderation/:target/:id/resolve', session.requireRole('admin'), moderationApi.resolve);

/* admin — checking a clinician's licence before mothers can book them */
router.get('/admin/doctors', session.requireRole('admin'), adminApi.doctors);
router.post('/admin/doctors/:id/verify', session.requireRole('admin'), adminApi.verify);
router.post('/admin/doctors/:id/reject', session.requireRole('admin'), adminApi.reject);
router.post('/admin/doctors/:id/lookup', session.requireRole('admin'), adminApi.lookUp);
router.post('/admin/doctors/:id/degrees/:degreeId', session.requireRole('admin'), adminApi.decideDegree);
router.post('/admin/doctors/:id/change', session.requireRole('admin'), adminApi.decideChange);

/* admin — the figures and the accounts */
router.get('/admin/stats/:section', session.requireRole('admin'), adminApi.stats);
router.get('/admin/waiting', session.requireRole('admin'), adminApi.waiting);
router.get('/admin/users', session.requireRole('admin'), adminApi.users);
router.get('/admin/users/:id', session.requireRole('admin'), adminApi.user);
router.post('/admin/users/:id/suspend', session.requireRole('admin'), adminApi.suspend);
router.post('/admin/users/:id/restore', session.requireRole('admin'), adminApi.restore);
router.post('/admin/users/:id/signout', session.requireRole('admin'), adminApi.signOut);
/* who is an admin; adding, removing and restoring one asks for the password again */
router.get('/admin/admins', session.requireRole('admin'), adminApi.admins);
router.post('/admin/admins/invite', session.requireRole('admin'), rateLimit.password, adminApi.inviteAdmin);
router.post('/admin/admins/:id/remove', session.requireRole('admin'), rateLimit.password, adminApi.removeAdmin);
router.post('/admin/admins/:id/restore', session.requireRole('admin'), rateLimit.password, adminApi.restoreAdmin);
router.post('/admin/invites/:id/cancel', session.requireRole('admin'), adminApi.cancelInvite);
router.post('/admin/test-email', session.requireRole('admin'), rateLimit.testEmail, adminApi.testEmail);

/* feedback about the app — anyone signed in sends it, only an admin reads it */
router.post('/feedback', rateLimit.feedback, feedbackApi.create);
router.get('/admin/feedback', session.requireRole('admin'), feedbackApi.index);
router.post('/admin/feedback/:id/read', session.requireRole('admin'), feedbackApi.markRead);

/* hidden ratings — a mother and her doctor rate each other, only an admin reads them */
router.get('/conduct/:personId', session.requireRole('mother', 'clinician'), conductApi.form);
router.post('/conduct/:personId', session.requireRole('mother', 'clinician'), rateLimit.rating, conductApi.create);
router.get('/admin/conduct', session.requireRole('admin'), conductApi.index);
router.post('/admin/conduct/:id/review', session.requireRole('admin'), conductApi.review);

/* child: growth, milestones, vaccinations — the React client had no route
   to these, so it drew them from hardcoded arrays */
router.get('/child', childApi.show);
router.post('/child/growth', childApi.addGrowth);
router.patch('/child/milestones/:id', childApi.toggleMilestone);
/* the child's own daily check-in — feeds, nappies, sleep, temperature */
router.get('/child/log', childApi.log);
router.patch('/child/log', childApi.saveLog);

/* the child's symptom journal — the mother's is under /symptoms */
router.get('/child/symptoms', childApi.symptoms);
router.put('/child/symptoms', childApi.replaceSymptoms);
router.post('/child/symptoms/end-entry', childApi.endSymptomEntry);

router.get('/vaccinations', childApi.vaccinations);
router.patch('/vaccinations/:id/done', childApi.markVaccinationDone);
/* undo a dose ticked by mistake — deletes the completion, not the dose */
router.delete('/vaccinations/:id/done', childApi.undoVaccinationDone);
router.post('/vaccinations/:id/card', childApi.uploadVaccinationCard);

/* the tailored vaccine plan: rules decide, AI explains, a clinician can overrule */
router.get('/vaccines/plan', vaccinePlanApi.plan);
router.get('/vaccines/plan/explain', vaccinePlanApi.explain);
router.patch('/vaccines/answers', vaccinePlanApi.saveAnswers);

/* tailored exercise: rules decide what is safe, AI may pick from it */
router.get('/exercise/plan', exercisePlanApi.plan);
router.get('/exercise/plan/ai', exercisePlanApi.ai);
router.patch('/exercise/answers', exercisePlanApi.saveAnswers);

/* the AI layer: suggestions on the dashboard, her plan and her consent, and the
   cases that go to her doctor first — see models/ai/README.md */
router.post('/insights/ai', session.requireRole('mother'), insightsApi.ai);
router.get('/plans', aiApi.publicPlans);
router.get('/ai/plan', session.requireRole('mother'), aiApi.plan);
router.get('/ai/companion', session.requireRole('mother'), aiApi.companion);
router.post('/ai/companion', session.requireRole('mother'), rateLimit.companion, aiApi.say);
router.delete('/ai/companion', session.requireRole('mother'), aiApi.clearCompanion);
router.put('/ai/companion/consent', session.requireRole('mother'), aiApi.companionConsent);
router.put('/ai/consent', session.requireRole('mother'), aiApi.consent);
router.get('/ai/file', session.requireRole('mother'), aiApi.file);
router.post('/ai/plan/request', session.requireRole('mother'), aiApi.request);
router.delete('/ai/plan/request', session.requireRole('mother'), aiApi.withdraw);
router.get('/ai/reviews', session.requireRole('clinician'), aiApi.reviews);
router.post('/ai/reviews/:id/decide', session.requireRole('clinician'), aiApi.decide);
router.get('/admin/plans', session.requireRole('admin'), aiApi.adminPlans);
router.post('/admin/plans/:id/activate', session.requireRole('admin'), aiApi.activate);
router.post('/admin/plans/:id/end', session.requireRole('admin'), aiApi.end);
router.get('/patients/:id/vaccine-plan', session.requireRole('clinician'), vaccinePlanApi.forPatient);
router.put('/patients/:id/vaccine-plan/decision', session.requireRole('clinician'), vaccinePlanApi.decide);

/* the guardian companion app — scoped by link token, read-only */
router.post('/guardian/pair', rateLimit.pair, guardianApi.pair);
router.get('/guardian/:token', guardianApi.dashboard);
router.get('/guardian/:token/vitals', guardianApi.vitals);
router.get('/guardian/:token/alert', guardianApi.alert);
router.post('/guardian/:token/ack', guardianApi.acknowledge);

/* emergency SOS */
router.get('/sos', sosApi.state);
router.post('/sos', sosApi.trigger);
router.patch('/sos/:id/location', sosApi.locate);
router.post('/sos/:id/close', sosApi.close);
router.patch('/sos/emergency-number', sosApi.setEmergencyNumber);
router.get('/guardians', sosApi.contacts);
router.post('/guardians', sosApi.addContact);
router.post('/guardians/:id/code', sosApi.pairCode);
router.post('/guardians/:id/revoke', sosApi.revokeContact);
router.delete('/guardians/:id', sosApi.removeContact);
router.get('/doctors/:id/sos', session.requireRole('clinician'), sosApi.forDoctor);

/* prescriptions & reports */
router.get('/documents', documentApi.index);
router.post('/documents', documentApi.create);
router.get('/documents/:id/file', documentApi.file);
router.delete('/documents/:id', documentApi.destroy);
/* reading a prescription: AI makes a list, she checks it, then it is kept */
router.get('/prescriptions', session.requireRole('mother'), prescriptionApi.state);
router.post('/prescriptions', session.requireRole('mother'), prescriptionApi.save);
router.post('/prescriptions/read', session.requireRole('mother'), rateLimit.prescription, prescriptionApi.read);
router.post('/prescriptions/seen', session.requireRole('mother'), prescriptionApi.seen);
router.put('/prescriptions/consent', session.requireRole('mother'), prescriptionApi.consent);
router.get('/prescriptions/:id', session.requireRole('mother'), prescriptionApi.show);

/* reading a test report: in the background, then she checks it (Care Plus) */
router.get('/report-readings', session.requireRole('mother'), reportReadingApi.state);
router.post('/report-readings', session.requireRole('mother'), rateLimit.report, reportReadingApi.start);
router.put('/report-readings/consent', session.requireRole('mother'), reportReadingApi.consent);
router.get('/report-readings/of/:id', session.requireRole('mother'), reportReadingApi.of);
router.post('/report-readings/:id/again', session.requireRole('mother'), rateLimit.report, reportReadingApi.again);
router.post('/report-readings/:id/confirm', session.requireRole('mother'), reportReadingApi.confirm);
router.delete('/report-readings/:id', session.requireRole('mother'), reportReadingApi.dismiss);
router.get('/patients/:id/documents', session.requireRole('clinician'), documentApi.forPatient);
router.post('/patients/:id/documents', session.requireRole('clinician'), documentApi.createForPatient);

/* messages — the mother/doctor conversation */
router.get('/care-team', messageApi.careTeam);
router.get('/messages', messageApi.threads);
router.post('/messages', messageApi.send);
/* photographs sent in a thread, streamed from disk */
router.get('/messages/attachments/:file', messageApi.attachment);
router.get('/messages/:doctorId', messageApi.thread);
router.get('/doctors/:id/threads', session.requireRole('clinician'), messageApi.doctorThreads);
router.get('/doctors/:id/threads/:patientId', session.requireRole('clinician'), messageApi.doctorThread);
router.post('/doctors/:id/messages', session.requireRole('clinician'), messageApi.doctorSend);
/* visits about to start — drives the "ready your meeting link" nudge */
router.get('/doctors/:id/upcoming', session.requireRole('clinician'), messageApi.doctorUpcoming);

/* the account itself — her data, and closing it */
router.get('/account/export', accountApi.exportData);
/* her name, email and phone; a clinician's are on the licence record and change there */
router.get('/account/contact', session.requireRole('mother'), accountApi.contact);
router.patch('/account/contact', session.requireRole('mother'), rateLimit.password, accountApi.updateContact);
/* deletion re-checks the password, so it is throttled like a sign-in */
router.delete('/account', rateLimit.password, accountApi.requestDeletion);

/* symptoms */
router.get('/symptoms', symptomApi.index);
router.put('/symptoms', symptomApi.replace);
router.post('/symptoms', symptomApi.create);
router.patch('/symptoms/:id', symptomApi.update);
router.delete('/symptoms/:id', symptomApi.destroy);
router.post('/symptoms/end-entry', symptomApi.clearConfirmations);

/* browser push — reminders reaching the device when the app is closed */
router.get('/push/key', pushApi.key);
router.get('/push/status', pushApi.status);
router.post('/push/subscriptions', pushApi.subscribe);
router.delete('/push/subscriptions', pushApi.unsubscribe);
router.post('/push/phones', pushApi.addPhone);
router.delete('/push/phones', pushApi.removePhone);
router.post('/push/test', pushApi.test);

/* reminders & appointments */
router.get('/reminders', reminderApi.index);
router.post('/reminders', reminderApi.create);
/* the same reminder on several days: chosen days, or a date range */
router.post('/reminders/series', reminderApi.createSeries);
router.post('/reminders/:id/done', session.requireRole('mother'), reminderApi.done);
router.delete('/reminders/series/:seriesId', reminderApi.destroySeries);
router.delete('/reminders/:id', reminderApi.destroy);

module.exports = router;
