/**
 * What her test reports say, for the AI to keep in mind.
 *
 *   load(userId)      what she confirmed in the last six months, and only
 *                     while her yes to reading reports stands
 *   forReview(list)   for Sonnet, whose reader is her doctor: the results
 *   goodFoods(list)   for Haiku, whose reader is she: no result at all, only
 *                     the kinds of food that fits, chosen here by fixed rules
 *
 * A child's report is about somebody else, so it is left out of both, and so
 * is anything the rules keep private. The companion (another company) is not
 * given any of it.
 */
const db = require('../../config/db');
const { REPORT_CONSENT_VERSION } = require('../../config/plans');
const { scrub } = require('./privacy');
const { isPrivate } = require('./report');

const NOT_YET = new Set(['42P01', '42703']);

/** [{ on, forChild, results, findings }], newest first. */
async function load(userId) {
  try {
    const rows = await db.sql(
      `SELECT r.taken FROM report_readings r
         JOIN ai_settings s ON s.user_id = r.user_id AND s.report_consent_version = $2
        WHERE r.user_id = $1 AND r.status = 'confirmed' AND r.confirmed_at > now() - interval '180 days'
        ORDER BY r.taken ->> 'on' DESC, r.id DESC LIMIT 12`, [userId, REPORT_CONSENT_VERSION],
    );
    return rows.map((r) => r.taken).filter((t) => !t.forChild);
  } catch (err) {
    if (NOT_YET.has(err.code) || NOT_YET.has(err.cause?.code)) return [];
    throw err;
  }
}

const resultsOf = (list) => list.flatMap((p) => p.results).filter((r) => !isPrivate(`${r.name} ${r.value}`))
  .sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0));

function forReview(list, who) {
  const results = resultsOf(list);
  const findings = list.flatMap((p) => p.findings.filter((f) => !isPrivate(f)).map((f) => ({ on: p.on, text: scrub(f, who) }))).slice(0, 10);
  if (!results.length && !findings.length) return null;
  // out of the printed range first: the list is cut at forty
  const first = [...results.filter((r) => r.mark !== 'none'), ...results.filter((r) => r.mark === 'none')].slice(0, 40);
  return {
    source: 'Read from photos of her test reports and checked by her, not by a clinician.',
    results: first.map((r) => ({
      test: scrub(r.name, who), value: scrub(r.value, who), ...(r.unit ? { unit: scrub(r.unit, who) } : {}), ...(r.range ? { rangeOnPaper: scrub(r.range, who) } : {}), ...(r.mark !== 'none' ? { againstThatRange: r.mark } : {}), on: r.on,
    })),
    ...(findings.length ? { findings } : {}),
  };
}

/** The newest result of each test decides, and only one that the paper's own range calls low or high. */
const FOODS = [
  { test: /\b(ha?emoglobin|hb|hgb|ferritin|serum iron)\b/i, not: /a1c|electrophoresis|a2|\bf\b|mean|mch|glycat|glycosyl/i, mark: 'low', food: 'foods rich in iron, such as lentils, leafy greens, small fish, eggs or meat, with something sour like lemon' },
  { test: /glucose|blood sugar|\b(fbs|fbg|fpg|rbs|ogtt|2 ?h ?abf)\b|a1c/i, not: /urine|csf/i, mark: 'high', food: 'whole grains, vegetables and pulses, and fewer sweets and sweet drinks' },
  { test: /\bcalcium\b/i, not: /urine/i, mark: 'low', food: 'foods rich in calcium, such as milk, yoghurt or small fish eaten with the bones' },
  { test: /cholesterol|triglyceride|\bldl\b/i, not: /\bhdl\b/i, mark: 'high', food: 'less fried food, and more vegetables and fish' },
];
function goodFoods(list) {
  const results = resultsOf(list);
  return FOODS.filter(({ test, not, mark }) => results.find((r) => test.test(r.name) && !not.test(r.name))?.mark === mark).map((f) => f.food);
}

module.exports = { load, forReview, goodFoods };
