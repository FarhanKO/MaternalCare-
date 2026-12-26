/**
 * The AI that writes call summaries, when one is configured.
 *
 * In order:
 *   SUMMARY_API_URL + SUMMARY_API_KEY + SUMMARY_MODEL   any OpenAI-style
 *                       chat-completions service, chosen for this job
 *   MEDGEMMA_API_URL    the model the dashboard panels already use
 *   OPENAI_API_KEY      the same key that turns speech into text, so one key
 *                       is enough for both halves of a call summary
 *
 * With none of them, models/callSummary sorts the words into headings by rule.
 */
const medgemma = require('./medgemmaClient');

const OPENAI_CHAT = 'https://api.openai.com/v1/chat/completions';
const TIMEOUT_MS = Number(process.env.SUMMARY_TIMEOUT_MS) || 60_000;

function config() {
  const url = (process.env.SUMMARY_API_URL || '').trim();
  const own = (process.env.SUMMARY_API_KEY || '').trim();
  if (url || own) {
    return { url: url || OPENAI_CHAT, key: own, model: process.env.SUMMARY_MODEL || 'gpt-6-luna' };
  }
  if (medgemma.available()) return { medgemma: true };
  const shared = (process.env.OPENAI_API_KEY || '').trim();
  if (shared) return { url: OPENAI_CHAT, key: shared, model: process.env.SUMMARY_MODEL || 'gpt-6-luna' };
  return null;
}

async function complete(prompt) {
  const cfg = config();
  if (!cfg) throw new Error('No summary service is configured');
  if (cfg.medgemma) return medgemma.complete(prompt, { maxTokens: 1200 });

  const openai = new URL(cfg.url).hostname === 'api.openai.com';
  const res = await fetch(cfg.url, {
    method: 'POST',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      'content-type': 'application/json',
      ...(cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}),
    },
    body: JSON.stringify({
      model: cfg.model,
      messages: [{ role: 'user', content: prompt }],
      // OpenAI's current models count their reasoning in this limit and refuse
      // max_tokens; other servers know only max_tokens
      ...(openai ? { max_completion_tokens: 6000, reasoning_effort: 'low' } : { max_tokens: 1500, temperature: 0.2 }),
    }),
  });
  // the body can echo what was sent, which is the consultation: only the status is logged
  if (!res.ok) throw new Error(`the summary service answered ${res.status}`);
  const json = await res.json();
  return json.choices?.[0]?.message?.content || '';
}

module.exports = {
  available: () => Boolean(config()),
  /** How much of a long call fits in one request, in characters. */
  room: () => (config()?.medgemma ? 12_000 : 60_000),
  complete,
};
