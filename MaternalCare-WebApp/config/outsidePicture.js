/**
 * A news story's picture, fetched from its publisher by this server and made
 * small. A mother's phone never asks the publisher itself: that would tell it
 * which stories she is shown, and her stories follow her health.
 *
 * The address comes from a news service, so it is not trusted. Only https on
 * its usual port, only addresses on the open internet (looked at as the
 * connection is made, so a name cannot change in between), a few redirects, a
 * limit on size and time, and nothing kept but the pixels, drawn again.
 */
const dns = require('node:dns');
const https = require('node:https');
const net = require('node:net');

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PIXELS = 30_000_000;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 5000;
/** Three times the size of the tile it is shown in (NewsThumb), for sharp screens. */
const SIZE = { width: 258, height: 222 };
/** Smaller than this it is a logo or a counter, not a picture. */
const MIN_SIDE = 100;
const FORMATS = new Set(['jpeg', 'png', 'webp', 'heif', 'gif']);

const CLOSED = new net.BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) CLOSED.addSubnet(address, bits, 'ipv4');

/** Only IPv4 is looked up, so only IPv4 has to be judged. */
const isOpen = (address) => net.isIPv4(address) && !CLOSED.check(address, 'ipv4');

function lookup(host, options, done) {
  dns.lookup(host, { family: 4, all: true }, (err, found) => {
    if (err) return done(err);
    if (!found.length || !found.every((a) => isOpen(a.address))) return done(new Error('not an address on the open internet'));
    return options.all ? done(null, found) : done(null, found[0].address, 4);
  });
}

/** The address if it may be asked at all, else null. */
function allowed(address, base) {
  let url;
  try { url = new URL(address, base); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  // an address in numbers is never looked up, so `lookup` would not see it
  if (net.isIP(url.hostname.replace(/^\[|\]$/g, ''))) return null;
  return url;
}

function download(url, signal, redirects = MAX_REDIRECTS) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup, signal, headers: { accept: 'image/*', 'user-agent': 'Mozilla/5.0 (compatible; news thumbnail)' } }, (res) => {
      const stop = (why) => { res.destroy(); reject(new Error(why)); };
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const next = redirects > 0 && allowed(res.headers.location, url);
        res.destroy();
        if (!next) { reject(new Error('redirect refused')); return; }
        download(next, signal, redirects - 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) { stop(`status ${res.statusCode}`); return; }
      if (Number(res.headers['content-length']) > MAX_BYTES) { stop('too large'); return; }
      const parts = [];
      let size = 0;
      res.on('data', (part) => {
        size += part.length;
        if (size > MAX_BYTES) stop('too large'); else parts.push(part);
      });
      res.on('end', () => resolve(Buffer.concat(parts)));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

let sharp;
/** Small, webp, and without anything the file carried besides the picture. Null when it is no use. */
async function shrink(bytes) {
  if (!sharp) {
    sharp = require('sharp');
    // a small server: one picture at a time in each thread, nothing remembered
    sharp.concurrency(1);
    sharp.cache(false);
  }
  const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS });
  const { format, width, height } = await picture.metadata();
  if (!FORMATS.has(format) || Math.min(width, height) < MIN_SIDE) return null;
  return picture.rotate().resize({ ...SIZE, fit: 'cover', position: 'attention' }).webp({ quality: 70 }).toBuffer();
}

/** The picture at `address`, small, or null: a story does without one. */
async function get(address) {
  const url = address && allowed(address);
  if (!url) return null;
  try { return await shrink(await download(url, AbortSignal.timeout(TIMEOUT_MS))); } catch { return null; }
}

module.exports = { get, shrink, allowed, isOpen };
