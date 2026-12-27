/**
 * Exercise AI Model — the AI layer over the exercise plan.
 *
 * The rules in exercisePlanModel decide what is safe. This lets an AI model
 * choose, from what the rules allowed, the few that suit her best and say
 * why in her own situation — and add a couple of practical tips. Whatever it
 * returns is checked against the plan before it is shown:
 *
 *   * it can only pick exercise ids the rules allowed; any other id, or one
 *     on her "avoid" list, is dropped
 *   * it cannot change intensity, minutes, days or the ceiling — those come
 *     from the rules on screen
 *   * while the plan is paused (a red flag), the AI is not asked at all
 *   * every text is length-capped and shown labelled as AI-written
 *
 * Optional: with no key, or a plan without it, the exercise plan is shown with
 * the rules' own reasons.
 *
 * Privacy: no name, email, phone, address or date of birth is sent — only the
 * stage, week, weeks since birth, age band, BMI band, the factors the rules
 * used, and the allowed exercises.
 */
const crypto = require('crypto');
const claude = require('./ai/claudeClient');
const plans = require('./aiPlanModel');
const { identityOf } = require('./ai/privacy');

const CACHE_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 300;

const SYSTEM = `You suggest exercise to a woman using a maternal and child health app in Bangladesh.

Clinical rules have already decided what is safe for her and set an intensity ceiling. You choose from the ALLOWED list only.

Hard rules:
- Pick 2 to 4 exercises, only by "id" from "allowed". Never invent an exercise or pick one from "avoid".
- Never suggest exercising harder, longer or more often than the rules' minutes and days.
- Never contradict an alert. If an alert says to see a clinician, repeat that advice.
- No diagnosis, no medication advice. Defer to her clinician for anything medical.
- Warm, plain, short sentences. Address her as "you". Consider the heat and that she may be busy with family.
- Write in the requested language (en = English, bn = Bangla in Bengali script).

What to write
- "summary": 2 or 3 sentences, the most useful thing for her this week.
- "picks": the "id" of each exercise you chose, copied exactly, and "why" in 1 or 2 sentences for her.
- "tips": up to 3 short practical tips.`;

const text = { type: 'string' };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'picks', 'tips'],
  properties: {
    summary: text,
    picks: {
      type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'why'], properties: { id: text, why: text } },
    },
    tips: { type: 'array', items: text },
  },
};

/* ------------------------------------------------------------ input */

const ageBand = (age) => (age == null ? null : age < 20 ? 'under 20' : age < 35 ? '20–34' : age < 40 ? '35–39' : '40+');

/** The plan, stripped to what the model needs and nothing that identifies her. */
function brief(plan, language) {
  const c = plan.context;
  return {
    language,
    stage: c.stage,
    pregnancyWeek: c.pregnancyWeek,
    trimester: c.trimester,
    weeksSinceBirth: c.postpartumWeeks,
    delivery: c.delivery,
    ageBand: ageBand(c.age),
    bmiBand: c.bmiBand,
    childrenAgeMonths: c.children.map((k) => k.ageMonths),
    ceiling: plan.ceiling,
    ceilingReason: plan.ceilingWhy,
    factors: plan.factors,
    alerts: plan.alerts.map((a) => ({ level: a.level, title: a.title })),
    allowed: [...plan.items, ...plan.more].map((i) => ({
      id: i.id,
      name: i.name,
      intensity: i.intensity,
      minutes: i.minutes,
      timesPerWeek: i.days ? i.days.length : 7,
      rulesReason: i.reasons[0],
      ruleRank: i.score,
    })),
    avoid: plan.avoid.map((i) => ({ id: i.id, why: i.why })),
  };
}

/* ----------------------------------------------------------- output */

const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** Keep only what the AI was allowed to say. */
function validate(parsed, plan) {
  if (!parsed || typeof parsed !== 'object') throw new Error('The AI answer was empty');

  const allowed = new Set([...plan.items, ...plan.more].map((i) => i.id));
  const seen = new Set();
  const picks = [];
  for (const p of Array.isArray(parsed.picks) ? parsed.picks : []) {
    const id = String(p?.id || '');
    if (!allowed.has(id) || seen.has(id)) continue;
    seen.add(id);
    picks.push({ id, why: clip(p.why, 320) || null });
    if (picks.length === 4) break;
  }
  return {
    summary: clip(parsed.summary, 500) || null,
    picks,
    tips: (Array.isArray(parsed.tips) ? parsed.tips : []).map((t) => clip(t, 200)).filter(Boolean).slice(0, 3),
  };
}

const cache = new Map();

module.exports = {
  available: claude.available,

  /**
   * AI picks for a plan; null while the plan is paused or when there is
   * nothing left of today's. Throws when Claude fails — the caller shows the
   * rules' own suggestions then.
   */
  async suggest(userId, plan, { language = 'en' } = {}) {
    if (plan.status === 'paused') return null;
    const input = brief(plan, language === 'bn' ? 'bn' : 'en');
    const hash = crypto.createHash('sha256').update(JSON.stringify([SYSTEM, input])).digest('hex');
    const hit = cache.get(hash);
    if (hit && hit.at > Date.now() - CACHE_MS) return hit.value;

    const who = await identityOf(userId);
    const call = await plans.reserve(userId, 'exercise');
    if (call.why) return null;
    const { data } = await plans.spend(call.id, () => claude.ask('everyday', {
      system: SYSTEM, input, schema: SCHEMA, who,
    }));
    const value = { ...validate(data, plan), language: input.language };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(hash, { at: Date.now(), value });
    return value;
  },

  // exported for the tests
  _brief: brief,
  _validate: validate,
};
