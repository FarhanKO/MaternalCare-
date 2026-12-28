/**
 * What her prescriptions say, for the AI to keep in mind.
 *
 *   load(userId)        what she confirmed in the last six months, and only
 *                       while her yes to reading prescriptions stands
 *   forReview(list)     for Sonnet, whose reader is her doctor: all of it
 *   forEveryday(list)   for Haiku, whose reader is she: names only, so that a
 *                       suggestion does not go against what she was told
 *   names(list)         words that must not turn up in anything she reads
 *
 * It is context, never a subject. No answer she reads may name a medicine, say
 * to take or leave one, or ask whether she has: everyday.js and review.js drop
 * the ones that do. The companion (another company) is not given any of it.
 */
const clinical = require('../../clinical/index.mjs');
const db = require('../../config/db');
const { PRESCRIPTION_CONSENT_VERSION } = require('../../config/plans');
const { scrub } = require('./privacy');
const { shift } = require('./dates');

const NOT_YET = new Set(['42P01', '42703']);
/** Medicines that say something the rules keep private. */
const PRIVATE_DRUG = /tenofovir|lamivudine|dolutegravir|efavirenz|zidovudine|nevirapine|lopinavir|abacavir|antiretroviral|naloxone|methadone|buprenorphine|\bhiv\b|\baids\b|syphilis|\bst[id]\b/i;
const hidden = (text) => PRIVATE_DRUG.test(text) || clinical.conditionsIn(text, {}).some((c) => c.private);

/** [{ takenOn, confirmedOn, taken }], newest first. */
async function load(userId) {
  try {
    return await db.sql(
      `SELECT d.taken_on AS "takenOn", to_char(p.confirmed_at AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') AS "confirmedOn", p.taken
         FROM prescription_readings p JOIN documents d ON d.id = p.document_id
         JOIN ai_settings s ON s.user_id = p.user_id AND s.prescription_consent_version = $2
        WHERE p.user_id = $1 AND p.confirmed_at > now() - interval '180 days'
        ORDER BY d.taken_on DESC, d.id DESC LIMIT 12`, [userId, PRESCRIPTION_CONSENT_VERSION],
    );
  } catch (err) {
    if (NOT_YET.has(err.code) || NOT_YET.has(err.cause?.code)) return [];
    throw err;
  }
}

const shown = (list, who, kinds) => list.flatMap((p) => p.taken.items
  .filter((i) => kinds.includes(i.kind) && !hidden(`${i.name} ${i.note}`))
  .map((i) => ({ ...i, name: scrub(i.name, who), note: scrub(i.note, who), from: p.confirmedOn, writtenOn: p.takenOn })));
const until = (i) => (i.days ? shift(i.from, i.days - 1) : null);

function forReview(list, who) {
  const texts = (key, of = (x) => x) => [...new Set(list.flatMap((p) => p.taken[key].map(of)).filter((t) => !hidden(t)).map((t) => scrub(t, who)))].slice(0, 12);
  if (!list.length) return null;
  return {
    source: 'Read from photos of her prescriptions and checked by her, not by a clinician.',
    medicines: shown(list, who, ['medicine']).slice(0, 25).map((i) => ({
      name: i.name, ...(i.note ? { directions: i.note } : {}), prescribedOn: i.writtenOn, ...(until(i) ? { until: until(i) } : {}), ...(i.asNeeded ? { onlyWhenNeeded: true } : {}),
    })),
    other: shown(list, who, ['exercise', 'vaccination', 'test', 'doctor']).slice(0, 15).map((i) => ({ kind: i.kind, name: i.name, prescribedOn: i.writtenOn, ...(i.date ? { due: i.date } : {}) })),
    diagnosesWritten: texts('conditions'),
    complaintsWritten: texts('complaints'),
    measurementsWritten: list.flatMap((p) => p.taken.readings.map((r) => ({ name: r.name, value: scrub(r.value, who), on: p.takenOn }))).slice(0, 12),
  };
}

function forEveryday(list, who, today) {
  const now = (i) => !until(i) || until(i) >= today;
  const medicines = [...new Set(shown(list, who, ['medicine']).filter(now).map((i) => i.name))].slice(0, 12);
  const exercise = [...new Set(shown(list, who, ['exercise']).filter(now).map((i) => i.name))].slice(0, 6);
  if (!medicines.length && !exercise.length) return null;
  return { medicines, exercise };
}

/** Too common to mean the medicine: "iron-rich food" is not about her iron tablet. */
const COMMON = new Set(['iron', 'calcium', 'vitamin', 'zinc', 'food', 'after', 'before', 'water', 'milk', 'with', 'daily', 'night', 'morning', 'plus', 'once', 'cream', 'drop', 'drops', 'oral', 'saline', 'forte', 'junior', 'extra', 'active', 'fresh', 'relax', 'sleep', 'walk']);
const names = (list) => [...new Set((list || []).flatMap((n) => String(n).toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}]+/u)))]
  .filter((w) => w.length >= 4 && !COMMON.has(w));

module.exports = { load, forReview, forEveryday, names };
