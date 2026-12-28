/**
 * The one door to Claude. Every AI call but the companion's (openaiClient.js)
 * goes through `ask`.
 *
 *   everyday   Claude Haiku 5.5    daily suggestions, plan explanations
 *   complex    Claude Sonnet 5.6   detailed reviews for a doctor, call summaries,
 *                                  reading a prescription or a test report
 *
 * What it guarantees, whoever calls it:
 *   * it talks to api.anthropic.com and nowhere else: the address and the key
 *     are set here, so a stray ANTHROPIC_BASE_URL on the server
 *     cannot send a mother's record somewhere else
 *   * nothing is sent until models/ai/privacy has looked through it for her
 *     name, her child's, an email, a phone number. If it finds one the call is
 *     refused, not cleaned up: a leak is a bug to fix, not to paper over.
 *     A picture (`files`) cannot be looked through like that. Only prescriptions
 *     and test reports are sent as one, each after a yes that says what is
 *     printed on it goes along
 *   * the answer is JSON in the shape that was asked for, or an error. A
 *     refusal, a cut-off answer and a wrong shape are all errors
 *   * only a status and a reason are ever logged, never what was sent or said
 */
const { default: Anthropic } = require('@anthropic-ai/sdk');
const { leaks } = require('./privacy');

const API = 'https://api.anthropic.com';

/** USD per million tokens, for the running cost. Haiku's is for prompts up to 100K tokens. */
const TIERS = {
  everyday: {
    model: 'claude-haiku-5-5', in: 0.10, out: 0.50, maxTokens: 8000, timeout: 60_000,
  },
  complex: {
    model: 'claude-sonnet-5-6', in: 2, out: 10, maxTokens: 16_000, timeout: 180_000,
  },
};

/** A PDF is paid for by the page, and nobody's prescription has thirty. */
const MAX_FILE_TOKENS = 40_000;

class AiError extends Error {
  constructor(code, usage) { super(code); this.name = 'AiError'; this.code = code; this.usage = usage; }
}

const key = () => (process.env.ANTHROPIC_API_KEY || '').trim();

let built = null;
function client() {
  if (built?.key === key()) return built.client;
  built = {
    key: key(),
    client: new Anthropic({
      apiKey: key(),
      authToken: null,
      baseURL: API,
      maxRetries: 2,
      // ANTHROPIC_LOG=debug would print the record into the server's log
      logLevel: 'off',
      // looked up at each call, so the tests can stand in for the network
      fetch: (...args) => globalThis.fetch(...args),
    }),
  };
  return built.client;
}

const costOf = (tier, u) => ((u.input_tokens || 0) * tier.in
  + (u.cache_creation_input_tokens || 0) * tier.in * 1.25
  + (u.cache_read_input_tokens || 0) * tier.in * 0.1
  + (u.output_tokens || 0) * tier.out) / 1e6;

/** What went wrong, in a word that is safe to log and store. */
function reason(err) {
  if (err instanceof AiError) return err.code;
  if (err instanceof Anthropic.APIConnectionTimeoutError) return 'timeout';
  if (err instanceof Anthropic.APIConnectionError) return 'network';
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return 'key';
  if (err instanceof Anthropic.RateLimitError) return 'busy';
  if (err instanceof Anthropic.APIError) return `http-${err.status ?? 'unknown'}`;
  return 'error';
}

/** What goes in her turn: the files, when there are any, then the text. */
function contentOf(input, files) {
  const text = typeof input === 'string' ? input : JSON.stringify(input);
  if (!files.length) return text;
  return [
    ...files.map((f) => ({ type: f.mime === 'application/pdf' ? 'document' : 'image', source: { type: 'base64', media_type: f.mime, data: f.data } })),
    { type: 'text', text },
  ];
}

function request(tier, {
  system, input, files, schema, effort, timeout,
}) {
  const body = {
    model: tier.model,
    max_tokens: tier.maxTokens,
    system,
    messages: [{ role: 'user', content: contentOf(input, files) }],
    output_config: { effort, format: { type: 'json_schema', schema } },
  };
  const options = { timeout: timeout ?? tier.timeout };
  // Sonnet's safety filter can decline an ordinary medical question; Anthropic
  // then answers with another of its own models. Haiku has no such option.
  return tier === TIERS.complex
    ? client().beta.messages.create({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, options)
    : client().messages.create(body, options);
}

/**
 * Asks once and returns { data, model, usage }, or throws an AiError.
 *
 *   tier    'everyday' | 'complex'
 *   system  the instructions
 *   input   the file, as an object (or text, for a call's transcript)
 *   files   [{ mime, data }] pictures and PDFs in base64, to be read with it
 *   maxFileTokens  more than this and nothing is read: 'too-long'
 *   schema  the JSON schema of the answer
 *   who     identityOf(user): what must not be in `input`
 *   known   words of the app's own that may look like a name
 */
async function ask(tierName, {
  system, input, files = [], schema, who, known, effort = 'high', maxFileTokens = MAX_FILE_TOKENS, timeout,
}) {
  const tier = TIERS[tierName];
  if (!key()) throw new AiError('off');
  if (!who) throw new Error('ask() needs to know who must not be named');
  const found = leaks(input, who, known);
  if (found.length) {
    console.error(`  [ai] not sent: something personal at ${found.slice(0, 5).join(', ') || 'the text'}`);
    throw new AiError('private');
  }

  const usage = { input_tokens: 0, output_tokens: 0, cost: 0 };
  if (files.length > 1 || files[0]?.mime === 'application/pdf') {
    let size;
    try {
      size = await client().messages.countTokens({ model: tier.model, messages: [{ role: 'user', content: contentOf(input, files) }] }, { timeout: 30_000 });
    } catch (err) { throw new AiError(reason(err), usage); }
    if (size.input_tokens > maxFileTokens) throw new AiError('too-long', usage);
  }
  const attempt = async () => {
    let msg;
    try {
      msg = await request(tier, {
        system, input, files, schema, effort, timeout,
      });
    } catch (err) { throw new AiError(reason(err), usage); }
    const u = msg.usage || {};
    usage.input_tokens += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    usage.output_tokens += u.output_tokens || 0;
    usage.cost += costOf(tier, u);
    return msg;
  };

  let msg = await attempt();
  // the documented answer to this one is to throw the reply away and ask again
  if (msg.stop_reason === 'schema_enforcement_failed') msg = await attempt();
  if (msg.stop_reason !== 'end_turn') {
    throw new AiError({ refusal: 'refused', max_tokens: 'cut-off' }[msg.stop_reason] || 'unusable', usage);
  }
  const text = (msg.content || []).filter((b) => b.type === 'text').pop()?.text;
  try {
    return { data: JSON.parse(text), model: msg.model || tier.model, usage };
  } catch { throw new AiError('unreadable', usage); }
}

module.exports = {
  TIERS, AiError, ask, reason, available: () => Boolean(key()),
};
