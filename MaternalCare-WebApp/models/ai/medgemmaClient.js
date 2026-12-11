/**
 * MedGemma client — one chat call to wherever MedGemma is served.
 *
 * Every way of serving it speaks the same OpenAI-style chat-completions
 * request, so where it runs is configuration only:
 *
 *   Vertex AI Model Garden   MEDGEMMA_API_URL = the endpoint's chat/completions URL
 *                            (shown on the deployed endpoint's page), plus a
 *                            service account: GOOGLE_APPLICATION_CREDENTIALS=key.json
 *                            or, on Google Cloud itself, nothing (metadata server)
 *   Self-hosted / Hugging Face weights behind vLLM, TGI, llama.cpp, LM Studio
 *                            or Ollama: MEDGEMMA_API_URL=http://host:port/v1/chat/completions
 *                            and MEDGEMMA_API_KEY if that server wants one.
 *                            Ollama on this machine, free:
 *                            http://localhost:11434/v1/chat/completions
 *
 * The token for Google is minted here from the service-account key with
 * Node's own crypto, so there is no Google SDK to install.
 */
const crypto = require('crypto');
const fs = require('fs');

// a local model on a laptop GPU can take a while for the first answer after loading
const TIMEOUT_MS = Number(process.env.MEDGEMMA_TIMEOUT_MS) || 60_000;

function config() {
  const url = process.env.MEDGEMMA_API_URL;
  if (!url) return null;
  const google = /aiplatform\.googleapis\.com|prediction\.vertexai\.goog/.test(url);
  return {
    url,
    model: process.env.MEDGEMMA_MODEL || 'medgemma',
    key: process.env.MEDGEMMA_API_KEY || null,
    google: google && !process.env.MEDGEMMA_API_KEY,
  };
}

/* ------------------------------------------------- google access token */

let token = null; // { value, expiresAt }

const b64url = (buf) => Buffer.from(buf).toString('base64')
  .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function googleToken() {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;

  const keyFile = process.env.MEDGEMMA_SERVICE_ACCOUNT_FILE || process.env.GOOGLE_APPLICATION_CREDENTIALS;
  let res;
  if (keyFile) {
    const sa = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = b64url(JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }));
    const signature = b64url(crypto.createSign('RSA-SHA256').update(`${head}.${claim}`).sign(sa.private_key));
    res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${head}.${claim}.${signature}`,
      }),
    });
  } else {
    // running on Google Cloud: the metadata server hands out the attached account's token
    res = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      { headers: { 'Metadata-Flavor': 'Google' } },
    );
  }
  if (!res.ok) throw new Error(`Google sign-in for MedGemma failed (${res.status})`);
  const json = await res.json();
  token = { value: json.access_token, expiresAt: Date.now() + (json.expires_in || 3600) * 1000 };
  return token.value;
}

/* ---------------------------------------------------------------- call */

/**
 * Send one prompt, get the text back.
 *
 * The instructions go in the user turn rather than a system turn: Gemma's
 * chat template has no system role, and servers differ in what they do with
 * one (some fold it in, some reject the request).
 */
async function complete(prompt, { maxTokens = 1400 } = {}) {
  const cfg = config();
  if (!cfg) throw new Error('MedGemma is not configured');

  const headers = { 'content-type': 'application/json' };
  if (cfg.google) headers.authorization = `Bearer ${await googleToken()}`;
  else if (cfg.key) headers.authorization = `Bearer ${cfg.key}`;

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      signal: ctl.signal,
      headers,
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: maxTokens,
        temperature: 0.2,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    // the body can echo the request, which holds her data: only the status is logged
    if (!res.ok) throw new Error(`MedGemma answered ${res.status}`);
    const json = await res.json();
    return json.choices?.[0]?.message?.content || '';
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  available: () => Boolean(config()),
  model: () => config()?.model ?? null,
  complete,
};
