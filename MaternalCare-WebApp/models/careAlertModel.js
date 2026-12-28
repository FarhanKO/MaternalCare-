/**
 * Care Alert Model — telling people when something logged cannot wait.
 *
 * A mother could save 170/115 and the only trace was a card on her own
 * dashboard; her doctor saw it when they next opened her record. Now every
 * save is judged by the shared rules, and a new finding that needs someone
 * today, or now, reaches the clinicians looking after her.
 *
 *   her        sees the findings in the answer to her save, on the screen she
 *              is holding. For an emergency her devices are notified too, so
 *              it is still there if she closes the app.
 *   clinicians those with an accepted or past visit whom she has not ended
 *              with, once a day for each finding.
 *   guardians  nothing is pushed: they have no push channel. Their app shows
 *              it on its next load, except what the rules mark private.
 *
 * What travels is a nudge and nothing else. A lock screen is read by whoever
 * is holding the phone, so it never carries a name, a reading or a symptom.
 *
 * This never throws into a save. The reading matters more than the message.
 */
const { createHash } = require('crypto');
const db = require('../config/db');
const clinical = require('../clinical/index.mjs');
const childModel = require('./childModel');
const childLogModel = require('./childLogModel');
const pregnancyModel = require('./pregnancyModel');
const pushModel = require('./pushModel');
const riskModel = require('./riskModel');
const symptomModel = require('./symptomModel');

/** What a screen needs to show the findings; the library's own detail stays here. */
const forScreen = ({
  id, kind, level, title, text, private: hidden,
}) => ({
  id, kind, level, title, text, private: Boolean(hidden),
});

/** The rule's name. Words the rules did not know are hers, so only their hash is kept. */
const ruleOf = (f) => (f.id.startsWith('s:?')
  ? `s:?${createHash('sha256').update(f.id).digest('hex').slice(0, 16)}` : f.id.slice(0, 120));

/** Before the migration is applied there is no table; remember in memory instead. */
const NO_TABLE = '42P01';
const remembered = new Map();
function onceInMemory(key) {
  const today = new Date().toISOString().slice(0, 10);
  if (remembered.get(key) === today) return false;
  if (remembered.size > 5000) remembered.clear();
  remembered.set(key, today);
  return true;
}

/** The findings not yet sent today, recorded as sent in the same step. */
async function unsent(userId, childId, findings) {
  try {
    const rows = await db.sql(
      `INSERT INTO care_alerts (user_id, child_id, finding, level)
       SELECT $1, $2, f.finding, f.level FROM unnest($3::text[], $4::text[]) AS f(finding, level)
       ON CONFLICT DO NOTHING RETURNING finding`,
      [userId, childId, findings.map(ruleOf), findings.map((f) => f.level)],
    );
    const fresh = new Set(rows.map((r) => r.finding));
    return findings.filter((f) => fresh.has(ruleOf(f)));
  } catch (err) {
    if (err.code !== NO_TABLE && err.cause?.code !== NO_TABLE) throw err;
    return findings.filter((f) => onceInMemory(`${userId}:${childId ?? ''}:${ruleOf(f)}:${f.level}`));
  }
}

/** Clinicians who have agreed to see her and whom neither side has ended with. */
async function cliniciansOf(userId) {
  const rows = await db.sql(
    `SELECT DISTINCT d.user_id FROM doctors d
      WHERE d.user_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM appointments a
                     WHERE a.user_id = $1 AND a.doctor_id = d.id AND a.status IN ('accepted', 'completed'))
        AND NOT EXISTS (SELECT 1 FROM care_terminations c
                         WHERE c.user_id = $1 AND c.doctor_id = d.id AND c.resumed_at IS NULL)`,
    [userId],
  );
  return rows.map((r) => r.user_id);
}

const SAY = {
  en: { title: 'MaternalCare+: please open the app', body: 'Something you logged needs a hospital now.' },
  bn: { title: 'MaternalCare+: অ্যাপটি খুলুন', body: 'আপনি যা লিখেছেন তার জন্য এখনই হাসপাতালে যাওয়া দরকার।' },
};

async function tell(user, childId, findings) {
  const serious = findings.filter((f) => clinical.atLeast(f.level, 'today'));
  if (!serious.length) return { sent: 0 };
  const fresh = await unsent(user.id, childId, serious);
  if (!fresh.length) return { sent: 0 };

  const now = fresh.some((f) => f.level === 'emergency');
  const at = new Date().toISOString();
  const doctors = await cliniciansOf(user.id);
  const sends = doctors.map((id) => pushModel.sendToUser(id, {
    title: now ? 'A patient may need hospital care now' : 'A patient logged something to look at today',
    body: 'Open your patient list to see who.',
    kind: 'care',
    at,
    // one per patient, so a second finding updates the first message
    tag: `care-${user.id}`,
    url: '/doctor',
  }));
  if (now) {
    sends.push(pushModel.sendToUser(user.id, {
      ...(SAY[user.language] || SAY.en), kind: 'care', at, tag: 'care-self', url: '/mother',
    }));
  }
  await Promise.allSettled(sends);
  return { sent: sends.length, findings: fresh.map(ruleOf) };
}

/** Looks, behind the save, at whether this is a case for her doctor to review. Required here: that model needs this one. */
const lookFurther = (user) => require('./aiReviewModel').later(user);

/** Runs after the answer has gone, and only ever logs a failure. */
const later = (job) => { job.catch((err) => console.error(`  [care-alert] ${err.message}`)); };

module.exports = {
  tell,
  cliniciansOf,

  /** Everything on her record, judged: how urgent, what to do, and why. */
  async forMother(user, lang = user.language || 'en') {
    const pregnancy = await pregnancyModel.ongoing(user);
    const risk = await riskModel.forUser(user, { pregnancy, lang });
    return { urgency: risk.urgency, action: risk.action, findings: risk.findings.map(forScreen) };
  },

  /** The same for her child, from the journal and today's log. */
  async forChild(user, child, lang = user.language || 'en') {
    const [symptoms, log] = await Promise.all([
      symptomModel.forChild(child.id), childLogModel.forDate(child.id),
    ]);
    const a = clinical.assessChild({
      ageMonths: child.ageMonths, symptoms, log: { ...log, soFar: childLogModel.stillToday(log.date) },
    }, lang);
    return {
      childId: child.id, name: child.name, urgency: a.urgency, action: a.action, findings: a.findings.map(forScreen),
      // logged, read, and nothing pressing in them
      noted: a.judged.filter((j) => !clinical.atLeast(j.level, 'soon')).map((j) => (lang === 'bn' && j.lead?.sign.bn) || j.name),
    };
  },

  /**
   * After a save: the judgement to answer with, and the messages sent behind
   * it. Null when it could not be worked out, never an error.
   */
  async afterMother(user, lang) {
    try {
      const care = await this.forMother(user, lang);
      later(tell(user, null, care.findings));
      lookFurther(user);
      return care;
    } catch (err) { console.error(`  [care-alert] ${err.message}`); return null; }
  },

  async afterChild(user, lang) {
    try {
      const child = await childModel.forUser(user.id);
      if (!child) return null;
      const care = await this.forChild(user, child, lang);
      later(tell(user, child.id, care.findings));
      lookFurther(user);
      return care;
    } catch (err) { console.error(`  [care-alert] ${err.message}`); return null; }
  },
};
