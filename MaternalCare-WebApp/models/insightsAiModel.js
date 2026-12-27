/**
 * Insights AI Model — the dashboard's suggestion panels, rules then AI.
 *
 *   1. rules     The app builds the panels from her stage, logs and history
 *                (lib/insights.ts), shows them at once and sends them here.
 *   2. route     models/ai/router looks at what is going on. An emergency or
 *                something private: the AI is not asked at all.
 *   3. gate      Her plan, her yes, her age, and what is left of today's calls.
 *   4. Haiku     gets the 14-day file of daily habits (models/ai/record).
 *   5. validate  every suggestion is checked against that file; what does not
 *                hold up is dropped (models/ai/everyday).
 *   6. merge     Rules first and word for word, then what the AI adds.
 *
 * Infermedica, when its keys are set, also triages her symptoms: her age,
 * "female" and the symptom names, only with her yes and never a private one.
 *
 * Nothing the AI says can remove or soften a rule's item.
 *
 * When it calls: only when a finished day in the file has changed, never twice
 * within the plan's gap, never beyond the plan's daily number. In between she
 * keeps the last suggestions, for up to two days.
 */
const crypto = require('crypto');
const db = require('../config/db');
const claude = require('./ai/claudeClient');
const infermedica = require('./ai/infermedicaClient');
const everyday = require('./ai/everyday');
const record = require('./ai/record');
const router = require('./ai/router');
const plans = require('./aiPlanModel');
const careAlertModel = require('./careAlertModel');
const { isDuplicate } = require('./ai/dedupe');

const PANELS = ['you', 'other', 'goodToKnow'];
const TONES = new Set(['danger', 'warn', 'info', 'good']);
/** Fewer days than this in the last seven and there is no pattern to speak of. */
const ENOUGH_DAYS = 2;
const KEEP_MS = 48 * 3600_000;
/** After a failed call, how long before the next try. */
const REST_MS = 15 * 60_000;

const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** The rules' items as the app sent them, checked for shape. */
function cleanRules(body) {
  const list = (v) => (Array.isArray(v) ? v : [])
    .filter((x) => x && typeof x === 'object' && typeof x.title === 'string' && typeof x.detail === 'string')
    .slice(0, 10)
    .map((x) => ({
      title: clip(x.title, 120), detail: clip(x.detail, 500), tone: TONES.has(x.tone) ? x.tone : 'info', source: 'rules',
    }))
    .filter((x) => x.title);
  return Object.fromEntries(PANELS.map((p) => [p, list(body?.[p])]));
}

/* ----------------------------------------------- Infermedica, optional */

const DAY_MS = 24 * 3600_000;
const triages = new Map(); // question → { at, value }

function triageItem(t) {
  if (!t) return null;
  const serious = t.serious.filter((s) => s.emergency).map((s) => s.name);
  return {
    title: t.title,
    detail: `${t.detail}${serious.length ? ` Of these, ${serious.join(', ')} can be serious.` : ''} Based on the symptoms you logged, not a diagnosis.`,
    tone: t.tone,
    source: 'infermedica',
    level: t.level,
  };
}

async function triageFor(user, facts) {
  if (!infermedica.available() || !(await plans.mayTriage(user))) return { status: 'off', item: null };
  const names = facts.symptoms.map((s) => s.name).sort();
  if (!names.length) return { status: 'none', item: null };
  const question = { ageYears: facts.age, symptomNames: names, pregnant: facts.stage === 'pregnant' };
  const key = JSON.stringify(question);
  const hit = triages.get(key);
  if (hit && Date.now() - hit.at < DAY_MS) return { status: hit.value ? 'ok' : 'none', item: triageItem(hit.value) };
  try {
    const value = await infermedica.triage(question);
    if (triages.size >= 500) triages.delete(triages.keys().next().value);
    triages.set(key, { at: Date.now(), value });
    return { status: value ? 'ok' : 'none', item: triageItem(value) };
  } catch (err) {
    console.warn('[insights] infermedica', err.name === 'AbortError' ? 'timed out' : err.message);
    return { status: 'unavailable', item: null };
  }
}

/**
 * Rules first, then the triage (straight after the rules' own emergencies when
 * it says act soon), then each AI item that says something no panel says yet.
 */
function merge(rules, items = [], triage = null) {
  const out = { you: [...rules.you], other: [...rules.other], goodToKnow: [...rules.goodToKnow] };
  const seen = PANELS.flatMap((p) => out[p]);
  if (triage && !seen.some((s) => isDuplicate(s, triage))) {
    const after = out.you.findIndex((x) => x.tone !== 'danger');
    const soon = triage.tone === 'danger' || triage.tone === 'warn';
    out.you.splice(soon && after >= 0 ? after : out.you.length, 0, triage);
    seen.push(triage);
  }
  for (const { panel, topic, ...item } of items) {
    if (seen.some((s) => isDuplicate(s, item))) continue;
    out[panel].push(item);
    seen.push(item);
  }
  return out;
}

/** The file without today's unfinished numbers: another glass of water is not a new question. */
const hashOf = (file) => crypto.createHash('sha256').update(JSON.stringify(
  [everyday.SYSTEM, claude.TIERS.everyday.model, { ...file, topicsAlreadyCovered: undefined }],
  (k, v) => (v && typeof v === 'object' && v.complete === false ? { date: v.date } : v),
)).digest('hex');

/**
 * The file for Haiku, or why there is none. She can look at the same file on
 * her plan card, made by this same function.
 */
function prepare(facts, rules = { you: [], other: [], goodToKnow: [] }) {
  const { mother, child } = router.routeAll(facts);
  const lanes = [mother.lane, child?.lane];
  if (lanes.includes('private')) return { why: 'quiet' };
  if (lanes.includes('emergency') || [mother, child].some((d) => d && d.urgency === 'today')) return { why: 'urgent' };
  // after a loss, a cheerful tip about water is the wrong voice
  if (facts.stage === 'loss') return { why: 'quiet' };
  const topics = record.topicsFor(facts, { openConcern: lanes.includes('complex') });
  const file = record.everyday(facts, { topics, covered: everyday.coveredBy(rules, topics) });
  if (record.loggedDays(file) < ENOUGH_DAYS) return { why: 'few-days', file };
  return { file, topics };
}

const inflight = new Map();
const failedAt = new Map();

async function ask(userId, facts, file, hash) {
  const reservation = await plans.reserve(userId, 'everyday');
  if (reservation.why) return reservation;
  try {
    const { data, model } = await plans.spend(reservation.id, () => claude.ask('everyday', {
      system: everyday.SYSTEM, input: file, schema: everyday.SCHEMA, who: facts.who, known: record.KNOWN,
    }));
    const { items, dropped } = everyday.validate(data, file);
    if (Object.keys(dropped).length) console.log(`  [ai] suggestions kept ${items.length}, dropped ${JSON.stringify(dropped)}`);
    failedAt.delete(userId);
    return await db.one(
      `INSERT INTO ai_suggestions (user_id, record_hash, items, model, made_at) VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (user_id) DO UPDATE SET record_hash = EXCLUDED.record_hash, items = EXCLUDED.items, model = EXCLUDED.model, made_at = now()
       RETURNING record_hash, items, made_at`, [userId, hash, JSON.stringify(items), model],
    );
  } catch {
    if (failedAt.size > 5000) failedAt.clear();
    failedAt.set(userId, Date.now());
    return { why: 'unavailable' };
  }
}

module.exports = {
  prepare,

  /** The merged panels for her. Never throws for the AI: `status` says how it went. */
  async forUser(user, ruleBody) {
    const rules = cleanRules(ruleBody);
    let triage = { status: 'off', item: null };
    let noDoctor = false;
    const answer = (status, saved, items = saved?.items) => ({
      panels: merge(rules, items, triage.item), generatedAt: saved?.made_at, status, infermedica: triage.status, noDoctor,
    });

    const gate = await plans.gate(user, 'everyday');
    if (!gate.ok && !infermedica.available()) return answer(gate.why);

    const facts = await record.gather(user.id);
    const cases = Object.values(router.routeAll(facts)).filter(Boolean);
    if (!cases.some((c) => c.lane === 'private')) triage = await triageFor(user, facts);
    if (!gate.ok) return answer(gate.why);
    // a case for a doctor to look at, and no doctor to look at it
    noDoctor = cases.some((c) => c.lane === 'complex') && !(await careAlertModel.cliniciansOf(user.id)).length;
    const { why, file, topics } = prepare(facts, rules);
    if (why) return answer(why);

    const hash = hashOf(file);
    const saved = await db.one('SELECT record_hash, items, made_at FROM ai_suggestions WHERE user_id = $1', [user.id]);
    const age = saved ? Date.now() - new Date(saved.made_at) : Infinity;
    // what was fine to say yesterday may not be today: a new condition, a new concern
    const still = age < KEEP_MS ? saved.items.filter((i) => topics.includes(i.topic)) : [];
    if (saved && saved.record_hash === hash && age < KEEP_MS) return answer('ok', saved, still);
    if (age < gate.plan.everydayGapHours * 3600_000) return answer('ok', saved, still);
    if (Date.now() - (failedAt.get(user.id) || 0) < REST_MS) return answer('unavailable', still.length ? saved : null, still);

    if (!inflight.has(user.id)) {
      inflight.set(user.id, ask(user.id, facts, file, hash).finally(() => inflight.delete(user.id)));
    }
    const made = await inflight.get(user.id);
    if (made.why) return answer(made.why, still.length ? saved : null, still);
    return answer('ok', made);
  },

  _cleanRules: cleanRules,
  _merge: merge,
  _triageItem: triageItem,
  _hashOf: hashOf,
};
