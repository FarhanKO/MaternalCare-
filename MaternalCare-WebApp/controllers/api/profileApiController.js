/**
 * Profile API Controller — her name, photo, bio and clinical basics.
 * These used to live only in the browser, so a changed photo never reached
 * the doctor and was lost on refresh.
 */
const userModel = require('../../models/userModel');
const symptomModel = require('../../models/symptomModel');
const dailyLogModel = require('../../models/dailyLogModel');
const pregnancyModel = require('../../models/pregnancyModel');

const childModel = require('../../models/childModel');
const careAlertModel = require('../../models/careAlertModel');
const stageModel = require('../../models/stageModel');
const db = require('../../config/db');
const { sendUpload } = require('../../config/uploads');
const { badRequest } = require('../respond');

exports.show = async (req, res, next) => {
  try {
    const me = await userModel.current();
    res.json({ data: await userModel.profile(me.id) });
  } catch (err) { next(err); }
};

/**
 * Everything the onboarding questionnaire asked for, written down.
 *
 * The questionnaire has always collected a date of birth, a blood group, a
 * height and weight, ongoing conditions, a last menstrual period and a child's
 * date of birth — and then discarded every one of them on the way to the
 * dashboard. "Edit due date" sent her back through the same questions to the
 * same end. That is why a registered mother's dashboard never changed: there
 * was nothing of hers in the database for it to read.
 *
 * Each answer is optional on its own, so a partly-finished questionnaire saves
 * what it has instead of failing whole. A rejected value names itself, because
 * "That is not a real date" is no use when six of the answers are dates.
 */
/**
 * What she has already answered, in the questionnaire's own field ids, so
 * "Edit due date" and "Update your details" reopen it filled in rather
 * than blank — a blank form re-asked everything and, left blank, changed
 * nothing, which read as the answers having been lost.
 */
exports.onboarding = async (req, res, next) => {
  try {
    const { id } = await userModel.current();
    const [mine, pregnancy, child, symptoms] = await Promise.all([
      userModel.intakeFor(id), pregnancyModel.forUser(id), childModel.forUser(id),
      symptomModel.all(id).catch(() => []),
    ]);
    const sexWord = child?.gender === 'female' ? 'Girl' : child?.gender === 'male' ? 'Boy' : undefined;
    const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : undefined);
    const childDob = child?.dob ? String(child.dob).slice(0, 10) : undefined;
    // born before this pregnancy began: her older child, not the baby these questions are about
    const sibling = Boolean(childDob && pregnancy?.lmp && String(pregnancy.lmp).slice(0, 10) > childDob);
    const baby = sibling ? null : child;
    /*
     * A pregnancy that is over does not fill in the next one: a mother
     * expecting again found her old date already in the box, pressed Continue,
     * and was shown the wrong week. The same for "twins" and "first pregnancy".
     */
    const over = Boolean(pregnancy?.closed_at);
    const lastTime = over ? { first: undefined, prev: undefined, care: undefined, multiples: undefined } : {};
    res.json({
      data: {
        ...mine, ...lastTime,
        // the date she gave, not the one worked out from her doctor's delivery date
        lmp: over ? undefined : String((pregnancy?.eddByDoctor ? pregnancy.own_lmp : pregnancy?.lmp) ?? '').slice(0, 10) || undefined,
        // both step sets ask the same things under their own ids
        baby_name: baby?.name, child_name: child?.name,
        baby_dob: baby ? childDob : undefined, child_dob: childDob,
        baby_sex: baby ? sexWord : undefined, child_sex: sexWord,
        feeding: cap(baby?.feeding),
        // kept with her answers, so an older child's must not fill in the new baby's
        birth_weight: baby ? mine.birth_weight : undefined,
        delivery: baby?.delivery === 'c-section' ? 'C-section' : cap(baby?.delivery),
        // "any symptoms lately?" became journal entries; reopening the form
        // shows the journal, so it does not read as if the answer was lost
        symptoms: symptoms.length ? symptoms.map((s) => s.name) : undefined,
      },
    });
  } catch (err) { next(err); }
};

exports.saveOnboarding = async (req, res) => {
  const {
    dob, bloodGroup, age, heightCm, weightKg, conditions, allergies,
    lmp, childName, childDob, childGender, childFeeding, childDelivery, childBirthWeightKg,
    childWeightKg, childHeightCm,
    intake, symptoms, stage: chosen,
  } = req.body || {};

  try {
    const { id, stage: current } = await userModel.current();
    const saved = [];
    /*
     * The stage and the answers that belong to it are saved together or not at
     * all. They were two requests, the stage first: one refused date, or a
     * phone out of range, and she was "pregnant" with no pregnancy.
     */
    await db.attempt(async (t) => {
      if (chosen !== undefined && chosen !== current) {
        await stageModel.within(t, id, chosen, { ...(lmp ? { lmp } : {}), ...(childDob ? { child: { dob: childDob, name: childName } } : {}) });
        saved.push('stage');
      }

      if ([bloodGroup, age, dob, conditions, heightCm, weightKg, allergies].some((v) => v !== undefined)) {
        // a date of birth answers the age question more durably than an age does
        const derived = dob && /^\d{4}-\d{2}-\d{2}$/.test(String(dob))
          ? Math.floor((Date.now() - new Date(`${dob}T00:00:00`).getTime()) / 31557600000)
          : undefined;
        await userModel.setDetails(id, {
          bloodGroup,
          age: age ?? (Number.isFinite(derived) ? derived : undefined),
          conditions,
          dob,
          // her own height and weight, whatever her stage — the pregnancy row
          // below keeps its own copy as the pre-pregnancy baseline
          heightCm,
          weightKg,
          allergies,
        }, t);
        saved.push('profile');
      }

      if (intake && typeof intake === 'object') {
        await userModel.saveIntake(id, intake, t);
        saved.push('intake');
      }

      if (lmp) {
        await pregnancyModel.save(id, { lmp, heightCm, preWeightKg: weightKg }, t);
        saved.push('pregnancy');
      }

      if (childDob) {
        await childModel.save(id, {
          name: childName,
          dob: childDob,
          gender: childGender,
          feeding: childFeeding,
          weightKg: childWeightKg,
          heightCm: childHeightCm,
          delivery: childDelivery,
          birthWeightKg: childBirthWeightKg,
        }, t);
        saved.push('child');
      }
    });

    /*
     * "Any symptoms lately?" becomes real symptom entries — the ones the
     * logger shows, the causes-and-relief cards explain and the clinician
     * sees — rather than a list that was read once and forgotten. Only the
     * ones not already in her journal, so reopening the questionnaire does
     * not double them.
     */
    if (Array.isArray(symptoms)) {
      const existing = new Set((await symptomModel.all(id)).map((s) => s.name.toLowerCase()));
      for (const name of symptoms.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 12)) {
        if (name.toLowerCase() === 'none' || existing.has(name.toLowerCase())) continue;
        await symptomModel.create(id, { name, intensity: 'mid', daysPresent: 1 });
        saved.push(`symptom:${name}`);
      }
    }

    res.json({
      data: {
        saved,
        profile: await userModel.profile(id),
        pregnancy: await pregnancyModel.forUser(id),
        child: await childModel.forUser(id),
        stage: chosen ?? current,
      },
    });
  } catch (err) {
    return badRequest(res, err);
  }
};

/** One PATCH handles whichever fields the panel changed. */
exports.update = async (req, res) => {
  const { name, bio, avatar, bloodGroup, age, stage } = req.body || {};
  try {
    const { id } = await userModel.current();
    if (name !== undefined) await userModel.setName(id, name);
    if (bio !== undefined) await userModel.setBio(id, bio);
    if (avatar !== undefined) await userModel.setAvatar(id, avatar);
    if (stage !== undefined) await userModel.setStage(id, stage);
    if (bloodGroup !== undefined || age !== undefined) {
      await userModel.setDetails(id, { bloodGroup, age });
    }
    res.json({ data: await userModel.profile(id) });
  } catch (err) {
    return badRequest(res, err);
  }
};

/**
 * Weight gain against the range recommended for her starting BMI — the
 * reason pre-pregnancy weight and height are recorded at booking.
 */
exports.weightGain = async (req, res, next) => {
  try {
    const me = await userModel.current();
    // the pregnancy row outlives the pregnancy: after a loss or a birth her
    // screen still said what she should weigh "by week 34". Planning keeps it
    // for the starting BMI alone, which is all that page shows
    const wanted = me.stage === 'planning' || await pregnancyModel.ongoing(me);
    res.json({ data: wanted ? await pregnancyModel.weightGain(me.id) : null });
  } catch (err) { next(err); }
};

exports.avatar = async (req, res, next) => {
  let full;
  try { full = await userModel.avatarPath(req.params.file); } catch (err) { return next(err); }
  if (!full) return res.status(404).json({ error: 'Photo not found' });
  return sendUpload(res, full);
};

/* ------------------------------------------------- daily self-reporting */

exports.dailyLog = async (req, res, next) => {
  try {
    const { id } = await userModel.current();
    const [today, history, summary] = await Promise.all([
      dailyLogModel.forDate(id),
      dailyLogModel.history(id, 14),
      dailyLogModel.summary(id, 7),
    ]);
    res.json({ data: { today, history, summary } });
  } catch (err) { next(err); }
};

/** From a notification on her phone: { date, glasses: 1 | -1 } or { date, mood }. */
exports.quickLog = async (req, res) => {
  try {
    const { date, glasses, mood } = req.body || {};
    res.json({ data: await dailyLogModel.quick(req.user.id, { date, glasses, mood }) });
  } catch (err) { badRequest(res, err); }
};

exports.saveDailyLog = async (req, res) => {
  try {
    const user = await userModel.current();
    const { id } = user;
    const saved = await dailyLogModel.save(id, {
      mood: req.body?.mood,
      kicks: req.body?.kicks,
      waterLitres: req.body?.waterLitres,
      sleepHours: req.body?.sleepHours,
    });
    const [history, summary] = await Promise.all([
      dailyLogModel.history(id, 14),
      dailyLogModel.summary(id, 7),
    ]);
    // counted and felt none: told to her team the same way as the symptom is
    const care = Number(req.body?.kicks) === 0 && req.body?.kicks !== null ? await careAlertModel.afterMother(user) : undefined;
    res.json({ data: { today: saved, history, summary }, ...(care ? { meta: { care } } : {}) });
  } catch (err) {
    return badRequest(res, err);
  }
};
