/**
 * A button pressed twice does its work once.
 *
 * The same person sending the same thing to the same address again, while the
 * first is still being worked on or just after it, gets the first one's
 * answer. Nothing is saved a second time, and her screen sees a success both
 * times. It covers a double tap, and a phone that sends again on a weak
 * network.
 *
 * It lives in this process, which is enough for one server. Where money or an
 * emergency is involved the database refuses the second one as well: see
 * bookPaid and trigger.
 */
const crypto = require('crypto');

/** How long after the answer the same request still counts as the same press. */
const AFTER_MS = 1500;
/** A first request that never answers does not hold up the second for ever. */
const GIVE_UP_MS = 20000;

/** One glass of water and then another is two glasses. */
const EVERY_ONE_COUNTS = /^\/daily-log\/quick$/;
/** "ok" twice in a row is something people write, so only while the first is on its way. */
const ONLY_ON_ITS_WAY = /\/messages$/;
/** These set the session cookie, which cannot be handed out a second time. */
const SESSIONS = /^\/auth\//;

const wait = (ms) => new Promise((done) => { setTimeout(done, ms, null).unref(); });

module.exports = function once() {
  /** key → { user, answer: Promise, over } */
  const seen = new Map();

  return async (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !req.user) return next();

    const what = crypto.createHash('sha256').update(JSON.stringify(req.body ?? null)).digest('hex');
    const key = `${req.user.id} ${req.method} ${req.originalUrl} ${what}`;
    const first = seen.get(key);
    if (first) {
      const answer = await Promise.race([first.answer, wait(GIVE_UP_MS)]);
      if (answer) return res.status(answer.status).json(answer.body);
      return next();
    }

    // she did something else in between, so the same again is meant: heart, unheart, heart
    for (const [k, s] of seen) if (s.user === req.user.id && s.over) seen.delete(k);
    if (req.method !== 'POST' || EVERY_ONE_COUNTS.test(req.path) || SESSIONS.test(req.path)) return next();

    let settle;
    const mine = { user: req.user.id, over: false, answer: new Promise((done) => { settle = done; }) };
    seen.set(key, mine);
    const forget = () => { if (seen.get(key) === mine) seen.delete(key); };
    const finish = (answer) => {
      if (mine.over) return;
      mine.over = true;
      settle(answer);
      // a refusal is not remembered: she may put it right and press again
      if (!answer || answer.status >= 400 || ONLY_ON_ITS_WAY.test(req.path)) forget();
      else setTimeout(forget, AFTER_MS).unref();
    };
    const json = res.json.bind(res);
    res.json = (body) => { finish({ status: res.statusCode, body }); return json(body); };
    // an answer that was not JSON has nothing to hand on. Not on 'close': when
    // her connection drops, the work is still going on
    res.once('finish', () => finish(null));
    setTimeout(() => finish(null), GIVE_UP_MS * 3).unref();
    return next();
  };
};
