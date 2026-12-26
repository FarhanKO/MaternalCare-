/**
 * Insights AI Model — the dashboard's suggestion panels, rules then AI.
 *
 * One pipeline, in this order:
 *
 *   1. rules     The client builds the panels from her stage, week or child's
 *                age, logs and history (lib/insights.ts) and renders them at
 *                once. It sends those same items here.
 *   2. AI        MedGemma gets her facts (read here, from the database) and
 *                the rules' items, and is asked for what the rules missed:
 *                suggestions for each panel, and a look at her symptoms.
 *                Infermedica, when keys are set, triages the symptoms too.
 *                Without its keys it is simply skipped.
 *   3. validate  MedGemma's answer is cut to a fixed shape: a few items per
 *                panel, capped length, no links, and never the "danger" tone —
 *                urgency belongs to the rules and to Infermedica.
 *   4. merge     Rules first and verbatim, then AI items that do not repeat
 *                anything already in any panel (models/ai/dedupe.js).
 *   5. answer    The merged panels, every item tagged with where it came from.
 *
 * Nothing the AI says can remove or soften a rule item.
 *
 * Privacy: no name, email, phone, address or date of birth leaves the
 * server. MedGemma gets her stage, age in years, pregnancy week, the child's
 * age in months, her questionnaire answers, conditions and allergies as she
 * typed them, her recent logs and readings, and the rules' suggestions.
 * Infermedica gets only her age, "female", and the symptom names.
 *
 * When it calls out: the facts are rounded (water to the half litre, sleep
 * to the half hour, kicks into bands) and hashed with the rules' items. An
 * unchanged hash is served from cache for a day, so one more glass of water
 * calls nobody. A changed hash calls again, at most once per few minutes per
 * user; in between she gets the last AI items merged with the current rules.
 */
const crypto = require('crypto');
const medgemma = require('./ai/medgemmaClient');
const infermedica = require('./ai/infermedicaClient');
const { isDuplicate } = require('./ai/dedupe');
const userModel = require('./userModel');
const intakeModel = require('./intakeModel');
const dailyLogModel = require('./dailyLogModel');
const clinical = require('../clinical/index.mjs');
const symptomModel = require('./symptomModel');
const vitalModel = require('./vitalModel');
const pregnancyModel = require('./pregnancyModel');
const childModel = require('./childModel');
const childLogModel = require('./childLogModel');

const CACHE_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const MIN_INTERVAL_MS = Number(process.env.INSIGHTS_AI_MIN_INTERVAL_MS) || 3 * 60 * 1000;

/* --------------------------------------------------------------- facts */

const half = (v) => (v == null ? null : Math.round(Number(v) * 2) / 2);
const kickBand = (k) => (k == null ? null : k === 0 ? '0' : k < 10 ? '1-9' : k <= 15 ? '10-15' : '16+');
const clipText = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

function ageInYears(user) {
  if (Number.isFinite(Number(user.age)) && Number(user.age) > 0) return Number(user.age);
  if (!user.dob) return null;
  const dob = new Date(`${String(user.dob).slice(0, 10)}T00:00:00`);
  const years = (Date.now() - dob) / (365.25 * 86400000);
  return Number.isFinite(years) && years > 0 ? Math.floor(years) : null;
}

/** Everything about her that a suggestion may rest on, read from the database. */
async function gather(userId) {
  const user = await userModel.find(userId);
  if (!user) return null;

  const stage = user.stage || 'general';
  const [today, week7, symptoms, vitals, vitalAlerts, pregnancy, gain, child, language] = await Promise.all([
    dailyLogModel.forDate(userId),
    dailyLogModel.summary(userId, 7),
    symptomModel.all(userId),
    vitalModel.current(userId),
    vitalModel.alerts(userId),
    stage === 'pregnant' ? pregnancyModel.forUser(userId) : null,
    stage === 'pregnant' ? pregnancyModel.weightGain(userId).catch(() => null) : null,
    stage === 'new-mother' || stage === 'parent' ? childModel.forUser(userId) : null,
    userModel.language(userId),
  ]);

  let childFacts = null;
  if (child) {
    const [log, summary, childSymptoms] = await Promise.all([
      childLogModel.forDate(child.id),
      childLogModel.summary(child.id, 7),
      symptomModel.forChild(child.id),
    ]);
    childFacts = {
      ageMonths: child.ageMonths,
      sex: child.gender || null,
      feeding: child.feeding || null,
      delivery: child.delivery || null,
      today: {
        feeds: log.feeds ?? null, wetNappies: log.wetNappies ?? null,
        sleepHours: half(log.sleepHours), tempC: log.tempC ?? null, mood: log.mood ?? null,
      },
      last7Days: {
        daysLogged: Number(summary.days) || 0,
        avgFeeds: summary.avgFeeds == null ? null : Math.round(Number(summary.avgFeeds)),
        avgWetNappies: summary.avgNappies == null ? null : Math.round(Number(summary.avgNappies)),
        avgSleepHours: half(summary.avgSleepHours),
      },
      symptoms: childSymptoms.map((s) => ({
        name: s.name, intensity: s.intensity, days: s.daysPresent,
        redFlag: clinical.atLeast(symptomModel.childLevelOf(s, child.ageMonths), 'today'),
      })),
    };
  }

  const history = intakeModel.historyFor(user);
  // what she answered: unknowns dropped, and the had* flags only when true
  // (they are derived from the complications list, so false says nothing new)
  const answered = Object.fromEntries(Object.entries(history).filter(([k, v]) => {
    if (v === null || (Array.isArray(v) && !v.length)) return false;
    return !(k.startsWith('had') && v === false);
  }));

  const reading = (col, unit) => (vitals?.[col] == null ? null : `${vitals[col]} ${unit}`);

  return {
    language: language === 'bn' ? 'bn' : 'en',
    stage,
    ageYears: ageInYears(user),
    conditions: clipText(user.conditions, 200) || null,
    allergies: clipText(user.allergies, 120) || null,
    questionnaire: answered,
    pregnancy: pregnancy ? {
      week: pregnancy.week,
      trimester: pregnancy.trimester,
      weightGain: gain ? { status: gain.status, gainedKg: gain.gainedKg, expectedByNow: gain.expected } : null,
    } : null,
    child: childFacts,
    today: {
      waterLitres: half(today.waterLitres),
      kicks: stage === 'pregnant' ? kickBand(today.kicks) : undefined,
      mood: today.mood ?? null,
      sleepHours: half(today.sleepHours),
    },
    last7Days: {
      daysLogged: Number(week7.days) || 0,
      avgWaterLitres: half(week7.avgWaterLitres),
      avgSleepHours: half(week7.avgSleepHours),
      commonMood: week7.commonMood,
    },
    symptoms: symptoms.map((s) => ({
      name: s.name, intensity: s.intensity, days: s.daysPresent,
      redFlag: clinical.atLeast(symptomModel.levelOf(s, { stage, week: pregnancy?.week }), 'today'),
    })),
    latestReadings: {
      bloodPressure: vitals?.systolic != null ? `${vitals.systolic}/${vitals.diastolic} mmHg` : null,
      bloodSugar: reading('sugar', 'mg/dL fasting'),
      temperature: reading('temp_c', '°C'),
      fetalHeartRate: stage === 'pregnant' ? reading('fetal_bpm', 'bpm') : undefined,
    },
    readingAlerts: vitalAlerts.map((a) => ({ level: a.level, metric: a.metric, value: a.value })),
  };
}


/* --------------------------------------------------------- 1. the rules */

const PANELS = ['you', 'other', 'goodToKnow'];
const ALL_TONES = new Set(['danger', 'warn', 'info', 'good']);

/**
 * The rules' items as the client sent them, checked for shape. They are her
 * own suggestions, built from her own data, so they are trusted as content —
 * but not as structure: anything that is not a short {title, detail, tone}
 * is dropped.
 */
function cleanRules(body) {
  const out = { you: [], other: [], goodToKnow: [] };
  if (!body || typeof body !== 'object') return out;
  for (const panel of PANELS) {
    const list = Array.isArray(body[panel]) ? body[panel] : [];
    out[panel] = list
      .filter((x) => x && typeof x === 'object' && typeof x.title === 'string' && typeof x.detail === 'string')
      .slice(0, 10)
      .map((x) => ({
        title: clipText(x.title, 120),
        detail: clipText(x.detail, 500),
        tone: ALL_TONES.has(x.tone) ? x.tone : 'info',
        source: 'rules',
      }))
      .filter((x) => x.title);
  }
  return out;
}

/* ------------------------------------------------------------- 2. the AI */

const OTHER_PANEL = {
  pregnant: 'the baby in the womb',
  'new-mother': 'her baby',
  parent: 'her child',
  planning: 'preparing her body for a pregnancy',
  loss: null,
  general: null,
};

function prompt(facts, rules, triage) {
  const other = OTHER_PANEL[facts.stage];
  const shown = (list) => list.map((r) => `- ${r.title}: ${r.detail}`).join('\n') || '- (nothing)';
  const wantSymptomCheck = facts.symptoms.length > 0 && !triage;
  return `You write short, personal health suggestions for a woman using a maternal and child health app in Bangladesh. The app's clinical rules have already shown her the suggestions listed below. Your job is to add what those rules missed for HER specific combination of stage, history, logs and readings.

Rules you must follow:
- Base every suggestion on her facts. Do not invent facts, readings or history she did not give.
- Do not repeat or rephrase anything already shown. If you have nothing new for a panel, return an empty list for it. Fewer, better items are preferred.
- Do not diagnose. Do not name or dose medicines, or tell her to start, stop or change one. Defer to her clinician for anything clinical.
- Red flags ("redFlag": true, readingAlerts) are already shown as urgent. Never downplay them.
- Warm, plain, short sentences. Address her as "you". Refer to the child as "your baby" or "your child".
- Write in ${facts.language === 'bn' ? 'Bangla, in Bengali script' : 'English'}.
- "tone" is one of: "good" (reassurance), "info" (useful to know), "warn" (worth acting on soon).

Already shown to her:
[you — her own health]
${shown(rules.you)}
[other — ${other ?? 'not used'}]
${shown(rules.other)}
[goodToKnow — guidance for her stage]
${shown(rules.goodToKnow)}

Panels to fill:
- "you": her own health (max 2)
- "other": ${other ?? 'nothing — return an empty list'} (max 2)
- "goodToKnow": what she would want to know at exactly this point, given her details (max 2)
- "symptomCheck": ${wantSymptomCheck
    ? 'one item: looking at her logged symptoms together with her stage and history, how soon she should be seen and why. Use "warn" if within days, "info" if at her next routine visit.'
    : 'null'}

Return ONLY JSON, no prose, in exactly this shape:
{"you":[{"title":"max 8 words","detail":"1-2 sentences","tone":"info"}],"other":[],"goodToKnow":[],"symptomCheck":null}

Her facts:
${JSON.stringify({ ...facts, symptomTriage: triage ? { level: triage.level, serious: triage.serious } : null })}`;
}

/* ------------------------------------------------------- 3. validate */

const AI_TONES = new Set(['good', 'info', 'warn']);

function parseJson(text) {
  let t = String(text || '');
  // thinking models: keep only what comes after the reasoning
  t = t.replace(/<think>[\s\S]*?<\/think>/g, '');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1];
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('MedGemma answered in an unreadable form');
  return JSON.parse(t.slice(start, end + 1));
}

const aiItem = (x) => ({
  title: clipText(x.title, 80),
  detail: clipText(x.detail, 320),
  // "danger" is the rules' word; if the model reaches for it, keep the urgency as "warn" rather than soften it
  tone: AI_TONES.has(x.tone) ? x.tone : x.tone === 'danger' ? 'warn' : 'info',
  source: 'medgemma',
});
const usable = (x) => x && typeof x === 'object' && x.title && x.detail;
// no links: the model has no business sending her anywhere
const noLinks = (x) => !/https?:\/\/|www\./i.test(`${x.title} ${x.detail}`);

function validate(raw, facts) {
  const parsed = parseJson(raw);
  const panel = (list) => (Array.isArray(list) ? list : []).filter(usable).map(aiItem).filter(noLinks).slice(0, 2);
  const check = usable(parsed.symptomCheck) && facts.symptoms.length ? aiItem(parsed.symptomCheck) : null;
  return {
    you: panel(parsed.you),
    other: OTHER_PANEL[facts.stage] ? panel(parsed.other) : [],
    goodToKnow: panel(parsed.goodToKnow),
    symptomCheck: check && noLinks(check) ? { ...check, kind: 'symptom-check' } : null,
  };
}

/* ---------------------------------------------------------- triage */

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

/* ---------------------------------------------------------- 4. merge */

/**
 * Rules first, verbatim. Then the symptom assessment (Infermedica's, else
 * MedGemma's), straight after the rules' emergencies when it says act soon. Then MedGemma's
 * items, each only if nothing in ANY panel already says the same thing —
 * the same advice in two panels is still a repeat.
 */
function merge(rules, ai, triage) {
  const out = { you: [...rules.you], other: [...rules.other], goodToKnow: [...rules.goodToKnow] };
  const seen = [...out.you, ...out.other, ...out.goodToKnow];
  const fresh = (item) => !seen.some((s) => isDuplicate(s, item));

  const check = triage || ai?.symptomCheck || null;
  if (check && fresh(check)) {
    // "act soon" goes right after the rules' own emergencies, never above them
    const after = out.you.findIndex((x) => x.tone !== 'danger');
    if (check.tone === 'danger' || check.tone === 'warn') out.you.splice(after < 0 ? out.you.length : after, 0, check);
    else out.you.push(check);
    seen.push(check);
  }

  for (const panel of PANELS) {
    for (const item of ai?.[panel] ?? []) {
      if (!fresh(item)) continue;
      out[panel].push(item);
      seen.push(item);
    }
  }
  return out;
}

/* --------------------------------------------------------------- cache */

const results = new Map(); // hash → { at, value }   validated AI items
const triages = new Map(); // hash → { at, value }
const lastCall = new Map(); // userId → { at, value }
const inflight = new Map(); // hash → Promise

const remember = (map, key, value) => {
  if (map.size >= CACHE_MAX) map.delete(map.keys().next().value);
  map.set(key, { at: Date.now(), value });
};
const recall = (map, key) => {
  const hit = map.get(key);
  return hit && hit.at > Date.now() - CACHE_MS ? hit.value : undefined;
};
const hashOf = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** The rules' items with their numbers blanked: "12 movements" and "13 movements" are the same advice. */
const rulesShape = (rules) => PANELS.map((p) => rules[p].map((r) => `${r.tone}|${r.title}|${r.detail}`.replace(/\d+(\.\d+)?/g, '#')));

async function triageFor(facts) {
  const names = facts.symptoms.map((s) => s.name).sort();
  if (!infermedica.available()) return { status: 'off', value: null };
  if (!names.length) return { status: 'none', value: null };
  const key = hashOf([facts.ageYears, names, facts.stage === 'pregnant']);
  const hit = recall(triages, key);
  if (hit !== undefined) return { status: hit ? 'ok' : 'none', value: hit };
  try {
    const value = await infermedica.triage({
      ageYears: facts.ageYears, symptomNames: names, pregnant: facts.stage === 'pregnant',
    });
    remember(triages, key, value);
    return { status: value ? 'ok' : 'none', value };
  } catch (err) {
    console.warn('[insights] infermedica', err.name === 'AbortError' ? 'timed out' : err.message);
    return { status: 'unavailable', value: null };
  }
}

/** One MedGemma call per distinct question, however many requests ask it at once. */
function askMedgemma(key, facts, rules, triageRaw) {
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => validate(await medgemma.complete(prompt(facts, rules, triageRaw)), facts))()
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/* -------------------------------------------------------------- public */

module.exports = {
  available() {
    return { medgemma: medgemma.available(), infermedica: infermedica.available() };
  },

  /**
   * The merged panels for one user. `ruleBody` is the rules' items the
   * client rendered. Never throws for a provider failure: each provider's
   * state is reported in `status`, and the rules are always in the answer.
   */
  async forUser(userId, ruleBody) {
    const facts = await gather(userId);
    if (!facts) return null;
    const rules = cleanRules(ruleBody);

    const tri = await triageFor(facts);
    const triage = triageItem(tri.value);
    const answer = (ai, extra) => ({
      panels: merge(rules, ai, triage),
      generatedAt: new Date().toISOString(),
      stale: false,
      ...extra,
    });

    if (!medgemma.available()) {
      return answer(null, { status: { medgemma: 'off', infermedica: tri.status } });
    }

    const key = hashOf([medgemma.model(), facts, tri.value?.level ?? null, rulesShape(rules)]);
    const cached = recall(results, key);
    if (cached) {
      return answer(cached.ai, {
        generatedAt: cached.at, model: medgemma.model(), status: { medgemma: 'ok', infermedica: tri.status },
      });
    }

    // the facts changed, but she was answered a moment ago: last AI items, today's rules
    const last = lastCall.get(userId);
    if (last && last.at > Date.now() - MIN_INTERVAL_MS && !inflight.has(key)) {
      return answer(last.value?.ai ?? null, {
        generatedAt: last.value?.at,
        stale: true,
        retryAfterSec: Math.ceil((last.at + MIN_INTERVAL_MS - Date.now()) / 1000),
        model: medgemma.model(),
        status: { medgemma: last.value ? 'ok' : 'cooldown', infermedica: tri.status },
      });
    }

    if (!inflight.has(key)) lastCall.set(userId, { at: Date.now(), value: last?.value ?? null });
    try {
      const ai = await askMedgemma(key, facts, rules, tri.value);
      const value = { ai, at: new Date().toISOString() };
      remember(results, key, value);
      lastCall.set(userId, { at: Date.now(), value });
      return answer(ai, { model: medgemma.model(), status: { medgemma: 'ok', infermedica: tri.status } });
    } catch (err) {
      console.warn('[insights] medgemma', err.name === 'AbortError' ? 'timed out' : err.message);
      return answer(last?.value?.ai ?? null, {
        stale: Boolean(last?.value),
        generatedAt: last?.value?.at,
        status: { medgemma: 'unavailable', infermedica: tri.status },
      });
    }
  },

  // exported for the tests
  _gather: gather,
  _prompt: prompt,
  _validate: validate,
  _merge: merge,
  _cleanRules: cleanRules,
  _triageItem: triageItem,
};
