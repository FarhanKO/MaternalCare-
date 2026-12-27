/**
 * Is the AI set up? Asks both models once, for real, about a made-up mother.
 *
 *   npm run ai:check        needs ANTHROPIC_API_KEY; costs a few US cents at most
 *
 * No real person's record is read or sent, and the database is not used.
 * It goes through the same file, the same door and the same checks as the app.
 */
process.env.DATABASE_URL ||= 'postgres://none:none@localhost:1/none';
const clinical = require('../clinical/index.mjs');
const claude = require('../models/ai/claudeClient');
const everyday = require('../models/ai/everyday');
const privacy = require('../models/ai/privacy');
const record = require('../models/ai/record');
const review = require('../models/ai/review');
const router = require('../models/ai/router');

const today = new Date().toISOString().slice(0, 10);
const ago = (n) => record.shift(today, -n);
const symptoms = [{ name: 'Headache', intensity: 'mid', daysPresent: 4 }];
const facts = {
  user: { id: 0 }, stage: 'pregnant', today, language: 'en', who: privacy.asIdentity({ names: ['Example Person'] }), todayComplete: false, age: 28,
  pregnancy: { week: 24, trimester: 2 }, daysSinceBirth: null, conditions: clinical.conditionsIn('', { pregnant: true, stage: 'pregnant' }),
  allergy: record.allergyFoods('eggs'), multiples: false, history: {},
  logs: Array.from({ length: 10 }, (_, i) => ({ date: ago(i), mood: i % 3 ? 'Calm' : 'Tired', waterLitres: 1.2 + (i % 3) * 0.2, sleepHours: 5.5 + (i % 2) })),
  readings: [{ date: ago(3), systolic: 128, diastolic: 82 }], symptoms,
  symptomDays: [3, 2, 1, 0].map((d) => ({ date: ago(d), name: 'Headache', intensity: 'mid', day_number: 4 - d })),
  assessment: clinical.assessPerson({ stage: 'pregnant', week: 24, ageYears: 28, vitals: {}, symptoms, history: {}, conditions: '' }),
  child: null,
};

async function one(label, tier, system, input, schema, judge) {
  const began = Date.now();
  try {
    const { data, model, usage } = await claude.ask(tier, { system, input, schema, who: facts.who, known: record.KNOWN });
    console.log(`\n  ok    ${label}: ${model}, ${((Date.now() - began) / 1000).toFixed(1)} s, $${usage.cost.toFixed(5)}\n`);
    console.log(JSON.stringify(judge(data), null, 2).replace(/^/gm, '        '));
    return true;
  } catch (err) {
    const why = claude.reason(err);
    const hint = { key: 'the key is wrong, or has no access to this model', 'http-400': 'often: no credit left on the Anthropic account', busy: 'the account’s rate limit', network: 'no connection to api.anthropic.com' }[why];
    console.log(`\n  FAIL  ${label}: ${why}${hint ? ` (${hint})` : ''}`);
    return false;
  }
}

(async () => {
  if (!claude.available()) { console.error('\n  ANTHROPIC_API_KEY is not set.\n'); process.exit(1); }
  const topics = record.topicsFor(facts, { openConcern: true });
  const daily = record.everyday(facts, { topics });
  const decision = router.routeAll(facts).mother;
  const detailed = record.review(facts, { who: 'mother', reasons: decision.reasons, urgency: decision.urgency });
  const done = await Promise.all([
    one('Everyday suggestions', 'everyday', everyday.SYSTEM, daily, everyday.SCHEMA, (a) => everyday.validate(a, daily)),
    one('Review for a doctor', 'complex', review.SYSTEM, detailed, review.SCHEMA, (a) => review.validate(a, detailed)),
  ]);
  console.log('\n  "dropped" and "check" are the app’s own checks at work: what the AI got wrong and she will not see, or the doctor will see marked.\n');
  process.exit(done.every(Boolean) ? 0 : 1);
})();
