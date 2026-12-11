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
 * Optional. With nothing configured, the plan is shown with the rules' own
 * reasons. Three ways to link it, all from the environment:
 *
 *   EXERCISE_AI_PROVIDER=custom     your own endpoint: it is POSTed the brief
 *                                   below as JSON and must answer with
 *                                   { summary, picks: [{ id, why }], tips: [] }
 *   EXERCISE_AI_PROVIDER=openai     any OpenAI-compatible chat endpoint
 *   EXERCISE_AI_PROVIDER=anthropic  Anthropic Messages API
 *
 *   EXERCISE_AI_API_URL / EXERCISE_AI_API_KEY / EXERCISE_AI_MODEL
 *
 * Unset, it falls back to the vaccine explainer's provider (ANTHROPIC_API_KEY,
 * or ADVICE_API_KEY + ADVICE_MODEL), so one key can serve both.
 *
 * Privacy: no name, email, phone, address or date of birth is sent — only the
 * stage, week, weeks since birth, age band, BMI band, the factors the rules
 * used, and the allowed exercises.
 */
const crypto = require('crypto');

const TIMEOUT_MS = Number(process.env.EXERCISE_AI_TIMEOUT_MS || process.env.ADVICE_TIMEOUT_MS) || 20_000;
const CACHE_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 300;

function provider() {
  const kind = String(process.env.EXERCISE_AI_PROVIDER || '').toLowerCase();
  const url = process.env.EXERCISE_AI_API_URL;
  const key = process.env.EXERCISE_AI_API_KEY || null;
  const model = process.env.EXERCISE_AI_MODEL || null;

  if (kind === 'custom' && url) return { kind: 'custom', url, key, model };
  if (kind === 'anthropic' && (key || process.env.ANTHROPIC_API_KEY)) {
    return {
      kind: 'anthropic',
      url: url || 'https://api.anthropic.com/v1/messages',
      key: key || process.env.ANTHROPIC_API_KEY,
      model: model || 'claude-sonnet-5-5',
    };
  }
  if (kind === 'openai' && url && model) return { kind: 'openai', url, key, model };

  // nothing of its own: share the vaccine explainer's service
  if (process.env.ANTHROPIC_API_KEY) {
    return {
      kind: 'anthropic',
      url: process.env.ADVICE_API_URL || 'https://api.anthropic.com/v1/messages',
      key: process.env.ANTHROPIC_API_KEY,
      model: model || process.env.ADVICE_MODEL || 'claude-sonnet-5-5',
    };
  }
  const shared = process.env.ADVICE_API_KEY || process.env.OPENAI_API_KEY;
  if (shared && process.env.ADVICE_MODEL) {
    return {
      kind: 'openai',
      url: process.env.ADVICE_API_URL || 'https://api.openai.com/v1/chat/completions',
      key: shared,
      model: process.env.ADVICE_MODEL,
    };
  }
  return null;
}

const SYSTEM = `You suggest exercise to a woman using a maternal and child health app in Bangladesh.

Clinical rules have already decided what is safe for her and set an intensity ceiling. You choose from the ALLOWED list only.

Hard rules:
- Pick 2 to 4 exercises, only by "id" from "allowed". Never invent an exercise or pick one from "avoid".
- Never suggest exercising harder, longer or more often than the rules' minutes and days.
- Never contradict an alert. If an alert says to see a clinician, repeat that advice.
- No diagnosis, no medication advice. Defer to her clinician for anything medical.
- Warm, plain, short sentences. Address her as "you". Consider the heat and that she may be busy with family.
- Write in the requested language (en = English, bn = Bangla in Bengali script).

Return ONLY a JSON object, no prose, in exactly this shape:
{"summary": "2-3 sentences: the most useful thing for her this week",
 "picks": [{"id": "<allowed id>", "why": "1-2 sentences tailored to her"}],
 "tips": ["up to 3 short practical tips"]}`;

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
function validate(raw, plan) {
  let parsed = raw;
  if (typeof raw === 'string') {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('The AI answer came back in an unreadable form');
    parsed = JSON.parse(raw.slice(start, end + 1));
  }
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

/* ------------------------------------------------------------- call */

async function call(cfg, input) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  const auth = cfg.key ? { authorization: `Bearer ${cfg.key}` } : {};
  try {
    let res;
    if (cfg.kind === 'custom') {
      res = await fetch(cfg.url, {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'content-type': 'application/json', ...auth },
        body: JSON.stringify({ ...input, model: cfg.model || undefined, instructions: SYSTEM }),
      });
    } else if (cfg.kind === 'anthropic') {
      res = await fetch(cfg.url, {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 1500,
          system: SYSTEM,
          messages: [{ role: 'user', content: JSON.stringify(input) }],
        }),
      });
    } else {
      res = await fetch(cfg.url, {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'content-type': 'application/json', ...auth },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 1500,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: JSON.stringify(input) }],
        }),
      });
    }
    // the body can echo the request; only the status is safe to surface
    if (!res.ok) throw new Error(`The exercise AI answered ${res.status}`);
    const json = await res.json();
    if (cfg.kind === 'custom') return json?.data ?? json;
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
   * AI picks for a plan; null when nothing is configured or the plan is
   * paused. Throws when the service is configured but fails — the caller
   * shows the rules' own suggestions in that case.
   */
  async suggest(plan, { language = 'en' } = {}) {
    const cfg = provider();
    if (!cfg || plan.status === 'paused') return null;

    const input = brief(plan, language === 'bn' ? 'bn' : 'en');
    const hash = crypto.createHash('sha256').update(`${cfg.kind}|${cfg.model}|${JSON.stringify(input)}`).digest('hex');
    const hit = cache.get(hash);
    if (hit && hit.at > Date.now() - CACHE_MS) return hit.value;

    const value = {
      ...validate(await call(cfg, input), plan),
      model: cfg.model || cfg.kind,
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
