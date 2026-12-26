/**
 * LiveKit — where video calls are carried.
 *
 * Three settings, all server-side, from the LiveKit Cloud project page (or a
 * self-hosted livekit-server, which speaks the same protocol):
 *
 *   LIVEKIT_URL         wss://<project>.livekit.cloud
 *   LIVEKIT_API_KEY     the key's name
 *   LIVEKIT_API_SECRET  the key's secret — never sent to a browser
 *
 * With any of them missing, calls are off: the screens say so instead of
 * offering a button that fails.
 *
 * What a browser receives is a short-lived access token for one room, minted
 * here. LiveKit tokens are plain HS256 JWTs, signed with Node's own crypto
 * the way models/ai/medgemmaClient signs Google's, so there is no SDK to
 * install on the server. A token names the person (identity, display name)
 * and what they may do in that one room: join, publish camera and
 * microphone, subscribe. Nobody's token may create rooms — a room exists
 * only because a clinician's call put its name in a token.
 */
const crypto = require('crypto');

/** How long a token stays valid for *joining*. A connected client is sent fresh ones by LiveKit. */
const TOKEN_TTL_S = 10 * 60;
const ADMIN_TTL_S = 60;

function config() {
  const url = (process.env.LIVEKIT_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.LIVEKIT_API_KEY || '').trim();
  const secret = (process.env.LIVEKIT_API_SECRET || '').trim();
  if (!url || !key || !secret) return null;
  if (!/^wss?:\/\//.test(url)) {
    console.warn('  [livekit] LIVEKIT_URL must start with wss:// (or ws:// for a local server); calls are off');
    return null;
  }
  return { url, key, secret, http: url.replace(/^ws/, 'http') };
}

const b64url = (input) => Buffer.from(input).toString('base64')
  .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

function sign(claims, cfg) {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(claims));
  const mac = crypto.createHmac('sha256', cfg.secret).update(`${head}.${body}`).digest();
  return `${head}.${body}.${b64url(mac)}`;
}

/**
 * A join token for one person in one room.
 * `metadata` travels with the participant (role, so each side can label the other).
 * `sources` is what they may publish: an audio call leaves the camera out.
 */
function joinToken({
  room, identity, name, metadata, sources = ['camera', 'microphone'],
}) {
  const cfg = config();
  if (!cfg) throw new Error('Video calls are not configured on this server');
  const now = Math.floor(Date.now() / 1000);
  return sign({
    iss: cfg.key,
    sub: identity,
    jti: `${identity}-${now}`,
    name,
    metadata: metadata ? JSON.stringify(metadata) : undefined,
    nbf: now - 5,
    exp: now + TOKEN_TTL_S,
    video: {
      room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      canPublishSources: sources,
      canUpdateOwnMetadata: false,
    },
  }, cfg);
}

/**
 * Close a room, which disconnects whoever is still in it. Used when a call
 * ends so the other side is not left looking at a frozen picture. A failure
 * is logged, not thrown: the call is over in our records either way, and an
 * empty LiveKit room closes itself shortly after.
 */
async function closeRoom(room) {
  const cfg = config();
  if (!cfg) return;
  const now = Math.floor(Date.now() / 1000);
  const token = sign({
    iss: cfg.key, sub: 'maternalcare-server', nbf: now - 5, exp: now + ADMIN_TTL_S,
    video: { room, roomAdmin: true, roomCreate: true },
  }, cfg);
  try {
    const res = await fetch(`${cfg.http}/twirp/livekit.RoomService/DeleteRoom`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ room }),
      signal: AbortSignal.timeout(5000),
    });
    // 404: nobody ever joined, so there was no room to close
    if (!res.ok && res.status !== 404) console.warn(`  [livekit] closing ${room} answered ${res.status}`);
  } catch (err) {
    console.warn(`  [livekit] closing ${room} failed: ${err.message}`);
  }
}

/**
 * Where the page must be allowed to connect (Content-Security-Policy).
 * LiveKit Cloud hands clients region-specific hosts under the same domain,
 * so a *.livekit.cloud project allows that whole domain.
 */
function connectSources() {
  const cfg = config();
  if (!cfg) return [];
  const { host, protocol } = new URL(cfg.url);
  const secure = protocol === 'wss:';
  const hosts = /\.livekit\.cloud$/i.test(host) ? ['*.livekit.cloud'] : [host];
  return hosts.flatMap((h) => [`${secure ? 'wss' : 'ws'}://${h}`, `${secure ? 'https' : 'http'}://${h}`]);
}

module.exports = {
  available: () => Boolean(config()),
  url: () => config()?.url ?? null,
  joinToken,
  closeRoom,
  connectSources,
  TOKEN_TTL_S,
};
