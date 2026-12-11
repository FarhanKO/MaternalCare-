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
 * Optional, like voice transcription and the risk model: with no key set the
 * plan is shown with the rules' own reasons and nothing is lost but the
 * friendlier wording.
 *
 * Privacy: no name, email, phone, address or date of birth is sent — only the
 * stage, the pregnancy week, the children's ages, her yes/no answers and the
 * plan itself. Children are "Child 1", "Child 2".
 */
const crypto = require('crypto');

const TIMEOUT_MS = Number(process.env.ADVICE_TIMEOUT_MS) || 20_000;
const CACHE_MS = 12 * 60 * 60 * 1000;
const CACHE_MAX = 300;

/** Which service to call. All of it from the environment. */
function provider() {
  if (process.env.ANTHROPIC_API_KEY) {
    return {
      kind: 'anthropic',
      key: process.env.ANTHROPIC_API_KEY,
      url: process.env.ADVICE_API_URL || 'https://api.anthropic.com/v1/messages',
      model: process.env.ADVICE_MODEL || 'claude-sonnet-5-5',
    };
  }
  const key = process.env.ADVICE_API_KEY || process.env.OPENAI_API_KEY;
  // an OpenAI-compatible service needs its model named: there is no safe default
  if (key && process.env.ADVICE_MODEL) {
    return {
      kind: 'openai',
      key,
      url: process.env.ADVICE_API_URL || 'https://api.openai.com/v1/chat/completions',
      model: process.env.ADVICE_MODEL,
    };
  }
  return null;
}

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

Return ONLY a JSON object, no prose, in exactly this shape:
{"summary": "2-3 sentences on what matters most right now",
 "items": [{"key": "<item key from the input>", "explanation": "1-2 sentences tailored to her situation"}],
 "askClinician": ["up to 3 short questions worth asking at her next visit"]}`;

/* ------------------------------------------------------------ input */

/** The plan, stripped to what the model needs and nothing that identifies her. */
function brief(plan, language) {
  const childLabel = new Map(plan.children.map((c, i) => [c.id, `Child ${i + 1}`]));
  const slim = (it) => ({
    key: it.key,
    vaccine: it.name,
    for: it.childId ? childLabel.get(it.childId) : 'mother',
    status: it.status,
    ruleReason: it.reason
      // the rules name the child; the model gets the label instead
      .replaceAll(it.childName || '\u0000', childLabel.get(it.childId) || 'your child'),
    nextDose: it.nextDose ? { label: it.nextDose.label, from: it.nextDose.from, to: it.nextDose.to || null } : null,
    live: it.live,
    clinicianDecision: it.clinician ? { decision: it.clinician.decision, note: it.clinician.note } : null,
  });
  return {
    language,
    today: plan.today,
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
function validate(raw, plan) {
  const text = String(raw || '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The explanation came back in an unreadable form');
  const parsed = JSON.parse(text.slice(start, end + 1));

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

/* ------------------------------------------------------------- call */

async function call(cfg, input) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const user = JSON.stringify(input);
    const res = cfg.kind === 'anthropic'
      ? await fetch(cfg.url, {
        method: 'POST',
        signal: ctl.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': cfg.key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 2000,
          system: SYSTEM,
          messages: [{ role: 'user', content: user }],
        }),
      })
      : await fetch(cfg.url, {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 2000,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
        }),
      });
    if (!res.ok) {
      // the body can echo the request; only the status is safe to surface
      throw new Error(`The explanation service answered ${res.status}`);
    }
    const json = await res.json();
    return cfg.kind === 'anthropic'
      ? (json.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')
      : json.choices?.[0]?.message?.content || '';
  } finally {
    clearTimeout(timer);
  }
}

const cache = new Map();

module.exports = {
  available() {
    return Boolean(provider());
  },

  /**
   * Explanations for a plan, or null when no service is configured.
   * Throws when the service is configured but fails — the caller shows the
   * rules' own reasons in that case.
   */
  async explain(plan, { language = 'en' } = {}) {
    const cfg = provider();
    if (!cfg) return null;

    const input = brief(plan, language === 'bn' ? 'bn' : 'en');
    const hash = crypto.createHash('sha256').update(`${cfg.model}|${JSON.stringify(input)}`).digest('hex');
    const hit = cache.get(hash);
    if (hit && hit.at > Date.now() - CACHE_MS) return hit.value;

    const value = {
      ...validate(await call(cfg, input), plan),
      model: cfg.model,
      language: input.language,
    };

    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(hash, { at: Date.now(), value });
    return value;
  },

  // exported for the tests
  _brief: brief,
  _validate: validate,
};
