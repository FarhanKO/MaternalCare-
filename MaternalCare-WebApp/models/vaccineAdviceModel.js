/**
 * Vaccine Advice Model — the AI layer over the vaccine plan.
 *
 * The rules in vaccinePlanModel decide. This only explains. It is given the
 * plan the rules produced and asked to say, for this particular person, why
 * each suggestion is what it is — in plain words, in her language — and what
 * to ask her clinician. It is never asked which vaccines she needs, and
 * whatever it returns cannot change the plan:
 *
 *   * it may only write text against keys the rules produced; anything else
 *     it returns is dropped
 *   * statuses, dates and doses on screen always come from the rules
 *   * every text is length-capped and shown labelled as AI-written
 *
 * Optional: with no key, or a plan without it, the vaccine plan is shown with
 * the rules' own reasons and nothing is lost but the friendlier wording.
 *
 * Privacy: no name, email, phone, address or date of birth is sent — only the
 * stage, the pregnancy week, the children's ages, her yes/no answers and the
 * plan itself. Children are "Child 1", "Child 2". Doses are in whole weeks from
 * now, not dates: a child's exact vaccine dates give the birthday away.
 */
const crypto = require('crypto');
const claude = require('./ai/claudeClient');
const plans = require('./aiPlanModel');
const { identityOf, scrub } = require('./ai/privacy');
const { daysBetween } = require('./ai/record');

const CACHE_MS = 12 * 60 * 60 * 1000;
const CACHE_MAX = 300;

const SYSTEM = `You explain a vaccination plan to a mother using a maternal and child health app in Bangladesh.

The plan was already decided by clinical rules (Bangladesh EPI for children, WHO maternal immunisation guidance) and, where present, by her clinician. You do NOT decide anything.

Hard rules:
- Never add, remove, recommend against, or re-time a vaccine. Never contradict an item's status or dates. Do not invent doses, dates or vaccines.
- "not-allowed" means it must not be given now — explain why, never encourage it.
- "not-needed" means she does not need it — do not suggest it anyway.
- "needs-info" or "discuss" means the app or clinician needs something first — say what, gently.
- If a clinician decision is present, it overrides the rules: support it.
- No diagnosis, no dosing advice beyond what the item says. Always defer to her clinician.
- Warm, plain, short sentences. Address her as "you"; refer to children by the label given ("Child 1").
- Write in the requested language (en = English, bn = Bangla in Bengali script).
- Do not write any date or work one out: the dates are already on her screen. "opensInWeeks" is rounded; 0 means about now.

What to write
- "summary": 2 or 3 sentences on what matters most right now.
- "items": for each item in the input, its "key" copied exactly and an "explanation" of 1 or 2 sentences for her situation.
- "askClinician": up to 3 short questions worth asking at her next visit.`;

const text = { type: 'string' };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'items', 'askClinician'],
  properties: {
    summary: text,
    items: {
      type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'explanation'], properties: { key: text, explanation: text } },
    },
    askClinician: { type: 'array', items: text },
  },
};

/* ------------------------------------------------------------ input */

/** The plan, stripped to what the model needs and nothing that identifies her. */
function brief(plan, language, who) {
  const inWeeks = (date) => (date ? Math.round(daysBetween(plan.today, String(date).slice(0, 10)) / 7) : null);
  // the rules write dates into their reasons too
  const undated = (s) => scrub(s, who).replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*( \d{4})?\b/g, '(date on her screen)');
  const childLabel = new Map(plan.children.map((c, i) => [c.id, `Child ${i + 1}`]));
  const slim = (it) => ({
    key: it.key,
    vaccine: it.name,
    for: it.childId ? childLabel.get(it.childId) : 'mother',
    status: it.status,
    // the rules name the child; the model gets the label instead
    ruleReason: undated(it.reason.replaceAll(it.childName || '\u0000', childLabel.get(it.childId) || 'your child')),
    nextDose: it.nextDose ? { label: it.nextDose.label, opensInWeeks: inWeeks(it.nextDose.from), closesInWeeks: inWeeks(it.nextDose.to) } : null,
    live: it.live,
    clinicianDecision: it.clinician ? { decision: it.clinician.decision, note: undated(it.clinician.note || '') || null } : null,
  });
  return {
    language,
    stage: plan.context.stage,
    pregnancyWeek: plan.context.pregnancyWeek,
    children: plan.children.map((c) => ({ label: childLabel.get(c.id), age: c.age })),
    answers: Object.fromEntries(plan.questions.filter((q) => q.answer).map((q) => [q.text, q.options.find((o) => o.value === q.answer)?.label || q.answer])),
    items: [...plan.mother, ...plan.children.flatMap((c) => c.items)].map(slim),
  };
}

/* ----------------------------------------------------------- output */

const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** Take the model's JSON, keep only what it was allowed to say. */
function validate(parsed, plan) {

  const keys = new Set([...plan.mother, ...plan.children.flatMap((c) => c.items)].map((i) => i.key));
  // put the children's names back where the model only saw labels
  const named = (s) => plan.children.reduce((acc, c, i) => acc.replaceAll(`Child ${i + 1}`, c.name), s);

  const items = {};
  for (const entry of Array.isArray(parsed.items) ? parsed.items : []) {
    if (entry && keys.has(entry.key) && entry.explanation) {
      items[entry.key] = clip(named(entry.explanation), 320);
    }
  }
  return {
    summary: clip(named(parsed.summary || ''), 500) || null,
    items,
    askClinician: (Array.isArray(parsed.askClinician) ? parsed.askClinician : [])
      .map((q) => clip(named(String(q || '')), 200)).filter(Boolean).slice(0, 3),
  };
}

const cache = new Map();

module.exports = {
  available: claude.available,

  /**
   * Explanations for a plan, or null when there is nothing left of today's.
   * Throws when Claude fails — the caller shows the rules' own reasons then.
   */
  async explain(userId, plan, { language = 'en' } = {}) {
    const who = await identityOf(userId);
    const input = brief(plan, language === 'bn' ? 'bn' : 'en', who);
    const hash = crypto.createHash('sha256').update(JSON.stringify([SYSTEM, input])).digest('hex');
    const hit = cache.get(hash);
    // the plan goes back in: the children's names are put in after the cache
    if (hit && hit.at > Date.now() - CACHE_MS) return { ...validate(hit.data, plan), language: input.language };

    const call = await plans.reserve(userId, 'vaccine');
    if (call.why) return null;
    const { data } = await plans.spend(call.id, () => claude.ask('everyday', {
      system: SYSTEM, input, schema: SCHEMA, who,
    }));
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(hash, { at: Date.now(), data });
    return { ...validate(data, plan), language: input.language };
  },

  // exported for the tests
  _brief: brief,
  _validate: validate,
};
