/**
 * Google's Gemini, for trying consultation calls out. Never for a real
 * patient's call.
 *
 * Google's terms for the free plan (aistudio.google.com/docs/terms, read on
 * 2026-12-29) say that people may read what is sent, that it is used to improve
 * their products, that nothing personal or confidential may be sent, and that
 * the service is not for use in clinical practice, which holds for the paid
 * plan too. So it answers only on a call where BOTH accounts are for testing: a
 * demo account (config/demo), or one listed in GEMINI_TESTERS. Those two are
 * told on the call screen. On every other call it does not exist.
 *
 *   gemini-transcribe-1     speech to text, 300 requests a day free
 *   gemini-3.5-flash-lite   the summary, when no other AI is set up for it
 */
const { isDemo } = require('../../config/demo');

const URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const env = (k) => (process.env[k] || '').trim();
const testers = () => new Set(env('GEMINI_TESTERS').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));

/** Whether it may be used on something these people (their emails) take part in. */
function forTest(emails = []) {
  const allowed = testers();
  return Boolean(env('GEMINI_API_KEY')) && emails.length > 0
    && emails.every((e) => isDemo(e) || allowed.has(String(e || '').trim().toLowerCase()));
}

const headers = () => ({ 'content-type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') });
// interactions are stored at Google unless told not to
const bodyOf = (request) => JSON.stringify({ store: false, ...request });

/** The words of an answer. */
const textOf = (json) => (json.steps || [])
  .filter((s) => s.type === 'model_output')
  .flatMap((s) => s.content || [])
  .filter((c) => c.type === 'text')
  .map((c) => c.text || '')
  .join('')
  .trim();

/** One question in text, one answer in text. */
async function complete(prompt, timeout = 60_000) {
  const res = await fetch(URL, {
    method: 'POST',
    headers: headers(),
    signal: AbortSignal.timeout(timeout),
    body: bodyOf({ model: env('GEMINI_SUMMARY_MODEL') || 'gemini-3.5-flash-lite', input: prompt }),
  });
  // the body can echo what was sent: only the status is logged
  if (!res.ok) throw new Error(`Gemini answered ${res.status}`);
  return textOf(await res.json());
}

module.exports = {
  URL, forTest, headers, bodyOf, textOf, complete,
};
