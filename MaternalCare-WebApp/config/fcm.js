/**
 * Firebase Cloud Messaging: the only way to wake a closed Android app.
 *
 * The key is a Firebase service account, a secret: FIREBASE_SERVICE_ACCOUNT
 * holds its JSON (as it is, or base64), or on a developer's machine the file
 * data/firebase-service-account.json. Without one the app gets no messages
 * from here and everything else works as before.
 *
 * Only data messages are sent. The app draws the notification itself
 * (PanelPushService.java), which is how it can look like the app.
 */
const fs = require('fs');
const path = require('path');
const { createSign } = require('crypto');

const FILE = path.join(__dirname, '..', 'data', 'firebase-service-account.json');
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TIMEOUT_MS = 10_000;

function load() {
  const env = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  let text = env;
  if (env && !env.startsWith('{')) text = Buffer.from(env, 'base64').toString('utf8');
  if (!env) { try { text = fs.readFileSync(FILE, 'utf8'); } catch { return null; } }
  try {
    const a = JSON.parse(text);
    if (a.project_id && a.client_email && a.private_key) return a;
  } catch { /* said below */ }
  console.error('  [fcm] the Firebase service account cannot be read; the app will get no messages');
  return null;
}

let account = load();
let access = null;

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/** Google's access token, good for an hour and asked for again a little early. */
async function accessToken() {
  if (access && access.until > Date.now()) return access.token;
  const now = Math.floor(Date.now() / 1000);
  const claim = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const signature = createSign('RSA-SHA256').update(claim).sign(account.private_key, 'base64url');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${claim}.${signature}` }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Google did not accept the service account (${res.status})`);
  const body = await res.json();
  access = { token: body.access_token, until: Date.now() + (body.expires_in - 300) * 1000 };
  return access.token;
}

module.exports = {
  configured: () => Boolean(account),

  /** 'sent', 'gone' (the app was removed from that phone) or 'failed'. Never throws. */
  async send(token, payload, ttlSeconds = 3600) {
    if (!account) return 'failed';
    // every value of a data message is text
    const data = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]));
    try {
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message: { token, data, android: { priority: 'HIGH', ttl: `${ttlSeconds}s` } } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return 'sent';
      if (res.status === 401) access = null;
      const text = await res.text().catch(() => '');
      if (res.status === 404 || /UNREGISTERED/.test(text)) return 'gone';
      console.error(`  [fcm] send failed: ${res.status}`);
    } catch (err) {
      console.error(`  [fcm] send failed: ${err.message}`);
    }
    return 'failed';
  },

  /** For the tests: another account, and nothing remembered. */
  use(next) { account = next; access = null; },
};
