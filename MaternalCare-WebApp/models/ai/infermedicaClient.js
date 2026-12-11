/**
 * Infermedica client — how urgent are her symptoms, by their triage engine.
 *
 * Two calls: /parse turns the names she logged ("Back ache", "Headache")
 * into Infermedica's own symptom ids, then /triage says what level of care
 * those symptoms call for. Only her age, sex and the symptom names are sent.
 *
 * Adults only. The standard engine is built for patients of 18 and over; a
 * child's symptoms stay with the app's own age-aware rules.
 *
 * Note: pregnancy is not passed as evidence yet. Infermedica models it as a
 * risk factor with an id from their knowledge base; set
 * INFERMEDICA_PREGNANCY_ID to that id (from your Infermedica console) and it
 * is added for pregnant users. Until then the triage reads the symptoms as
 * they would be in a non-pregnant woman, which is why it can only ever
 * raise urgency on screen, never lower what the rules said.
 */
const crypto = require('crypto');

const TIMEOUT_MS = Number(process.env.INFERMEDICA_TIMEOUT_MS) || 15_000;

function config() {
  const appId = process.env.INFERMEDICA_APP_ID;
  const appKey = process.env.INFERMEDICA_APP_KEY;
  if (!appId || !appKey) return null;
  return {
    appId,
    appKey,
    base: (process.env.INFERMEDICA_API_URL || 'https://api.infermedica.com/v3').replace(/\/+$/, ''),
    model: process.env.INFERMEDICA_MODEL || null,
    pregnancyId: process.env.INFERMEDICA_PREGNANCY_ID || null,
  };
}

async function post(cfg, path, body, interviewId) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const headers = {
      'content-type': 'application/json',
      'App-Id': cfg.appId,
      'App-Key': cfg.appKey,
      'Interview-Id': interviewId,
    };
    if (cfg.model) headers.Model = cfg.model;
    const res = await fetch(`${cfg.base}${path}`, {
      method: 'POST', signal: ctl.signal, headers, body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Infermedica ${path} answered ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** What each triage level means for her, in the app's tone scale. */
const LEVELS = {
  emergency_ambulance: { tone: 'danger', title: 'Call emergency services now', detail: 'These symptoms together can mean an emergency.' },
  emergency: { tone: 'danger', title: 'Go to emergency care today', detail: 'These symptoms together should be seen urgently, not at a routine visit.' },
  consultation_24: { tone: 'warn', title: 'See a clinician within 24 hours', detail: 'These symptoms need a professional assessment soon.' },
  consultation: { tone: 'warn', title: 'Book an appointment', detail: 'Worth a clinician’s opinion at a routine appointment.' },
  self_care: { tone: 'good', title: 'Self-care is reasonable for now', detail: 'Keep watching them, and seek help if they get worse or new symptoms appear.' },
};

/**
 * Triage for a list of symptom names. Returns null when there is nothing
 * to assess (no symptoms, unknown age, a minor, or none recognised).
 */
async function triage({ ageYears, symptomNames, pregnant = false }) {
  const cfg = config();
  if (!cfg) throw new Error('Infermedica is not configured');
  if (!symptomNames.length || !Number.isFinite(ageYears) || ageYears < 18) return null;

  const interviewId = crypto.randomUUID();
  const age = { value: Math.round(ageYears) };
  const parsed = await post(cfg, '/parse', {
    text: `I have ${symptomNames.join(', ')}.`,
    age,
    sex: 'female',
  }, interviewId);

  const evidence = (parsed.mentions || [])
    .filter((m) => m.id && m.choice_id === 'present')
    .map((m) => ({ id: m.id, choice_id: 'present', source: 'initial' }));
  if (!evidence.length) return null;
  if (pregnant && cfg.pregnancyId) evidence.push({ id: cfg.pregnancyId, choice_id: 'present' });

  const result = await post(cfg, '/triage', { sex: 'female', age, evidence }, interviewId);
  const level = LEVELS[result.triage_level];
  if (!level) return null;

  return {
    level: result.triage_level,
    ...level,
    recognised: (parsed.mentions || []).map((m) => m.common_name || m.name).filter(Boolean),
    serious: (result.serious || []).map((s) => ({
      name: s.common_name || s.name,
      emergency: Boolean(s.is_emergency),
    })),
  };
}

module.exports = {
  available: () => Boolean(config()),
  triage,
};
