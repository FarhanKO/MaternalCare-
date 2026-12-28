/**
 * Report Reading Model — from a filed test report to her readings, with her
 * in between. Care Plus only.
 *
 *   start(user, ids)          reads papers she has just filed, together, in the
 *                             background: a report has many pages. She may
 *                             leave the page, and is told when it is done
 *   confirm(user, id, body)   she has checked the list: what she left on it is
 *                             kept, and what she ticked goes to her readings
 *   dismiss(user, id)         she does not want it; the papers stay
 *
 * Where each confirmed thing goes:
 *   blood pressure, fasting sugar, weight,        her readings, on the day of
 *   temperature, pulse, the baby's heart rate     the test
 *   all of it, private results aside              what the AI keeps in mind
 *                                                 (models/ai/reported)
 */
const db = require('../config/db');
const claude = require('./ai/claudeClient');
const reader = require('./ai/report');
const { identityOf } = require('./ai/privacy');
const { isDay } = require('./ai/prescription');
const { daysBetween } = require('./ai/dates');
const plans = require('./aiPlanModel');
const dailyLogModel = require('./dailyLogModel');
const { DocumentError } = require('./documentModel');
const pushModel = require('./pushModel');
const vitalModel = require('./vitalModel');

/** Papers in one reading, and their bytes together. */
const MAX_PAPERS = 20;
const MAX_BYTES = 15 * 1024 * 1024;
/** About twenty pages. Pages are what a reading costs. */
const MAX_TOKENS = 60_000;
const READABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
/** A reading older than this was cut off by a restart. */
const STALE = "started_at < now() - interval '15 minutes'";

const bad = (message) => { throw new DocumentError(message, 'INVALID_REPORT'); };
const accepts = (vital) => { try { vitalModel.validateReading(vital); return true; } catch { return false; } };

/* ---------------------------------------------------------- the reading */

/* one at a time on this server: twenty photos at once are memory it does not have */
let last = Promise.resolve();
const inTurn = (work) => { last = last.then(work, work); return last; };

async function readNow(user, id, callId) {
  const done = (status, found = null) => db.run("UPDATE report_readings SET status = $2, found = $3 WHERE id = $1 AND status = 'reading'", [id, status, found && JSON.stringify(found)]);
  let status = 'unavailable';
  try {
    // crossed out, or read already, while it waited its turn
    const wanted = await db.run("UPDATE report_readings SET started_at = now() WHERE id = $1 AND status = 'reading'", [id]);
    if (!wanted) { await plans.finish(callId, { ok: false, error: 'not-needed' }); return; }
    const papers = await db.sql('SELECT d.mime, d.taken_on, b.bytes FROM documents d JOIN document_bytes b ON b.document_id = d.id WHERE d.report_reading_id = $1 ORDER BY d.id', [id]);
    const today = dailyLogModel.todayISO();
    const who = await identityOf(user.id);
    let found = null;
    try {
      const { data } = await plans.spend(callId, async () => {
        if (!papers.length) throw new claude.AiError('empty');
        return claude.ask('complex', {
          system: reader.SYSTEM,
          input: { today, papers: papers.length },
          files: papers.map((p) => ({ mime: p.mime, data: p.bytes.toString('base64') })),
          schema: reader.SCHEMA,
          who,
          effort: 'medium',
          maxFileTokens: MAX_TOKENS,
          timeout: 300_000,
        });
      });
      found = reader.tidy(data, { who, today, takenOn: papers[0].taken_on, pregnant: user.stage === 'pregnant', accepts });
      status = found ? 'ready' : 'nothing';
    } catch (err) { status = ['too-long', 'cut-off'].includes(claude.reason(err)) ? 'too-long' : 'unavailable'; }
    if (await done(status, found)) tell(user, status === 'ready');
  } catch (err) {
    console.error(`  [report] reading ${id}: ${err.message}`);
    await done('unavailable').catch(() => { /* it goes stale by itself */ });
  }
}

/** It names no test and no result: a lock screen is not private. */
function tell({ id: userId, language }, ready) {
  const words = language === 'bn'
    ? (ready ? ['আপনার রিপোর্ট পড়া হয়েছে', 'কাগজের সঙ্গে মিলিয়ে দেখতে চাপ দিন।'] : ['আপনার রিপোর্ট পড়া যায়নি', 'রিপোর্টটি আপনার রেকর্ডে আছে। বিস্তারিত দেখতে চাপ দিন।'])
    : (ready ? ['Your report has been read', 'Tap to check it against the paper.'] : ['Your report could not be read', 'It is safe on your record. Tap to see more.']);
  pushModel.sendToUser(userId, { title: words[0], body: words[1], kind: 'care', tag: 'report', url: '/mother?tab=care&report=ready' })
    .catch((err) => console.error(`  [report] notification: ${err.message}`));
}

/** { ok } with a call reserved, or { why }: the same words as a prescription's. */
async function allowed(user) {
  if (user.stage === 'loss') return { why: 'quiet' };
  const gate = await plans.gate(user, 'report');
  if (!gate.ok) return { why: gate.why };
  const call = await plans.reserve(user.id, 'report');
  if (call.why) return { why: call.why === 'budget' ? 'unavailable' : call.why };
  return { ok: true, callId: call.id };
}

const toDTO = (r) => ({
  id: String(r.id), status: r.status === 'reading' && r.stale ? 'unavailable' : r.status, documentIds: r.papers.map(String), titles: r.titles, found: r.found, startedAt: r.started_at,
});
const OPEN = `SELECT r.*, ${STALE.replace('started_at', 'r.started_at')} AS stale,
    array_agg(d.id ORDER BY d.id) AS papers, array_agg(d.title ORDER BY d.id) AS titles
  FROM report_readings r JOIN documents d ON d.report_reading_id = r.id`;

module.exports = {
  MAX_PAPERS,
  /** For the tests: resolves when nothing is being read. */
  idle: () => last,

  /** { status, left, readings }: may a report be read for her, and those she has not dealt with. */
  async state(user) {
    const gate = await plans.gate(user, 'report');
    const status = user.stage === 'loss' && gate.why !== 'off' ? 'quiet' : gate.why || 'ok';
    try {
      // what she never checked is not kept for ever
      await db.run("DELETE FROM report_readings WHERE user_id = $1 AND status <> 'confirmed' AND started_at < now() - interval '30 days'", [user.id]);
      const rows = await db.sql(`${OPEN} WHERE r.user_id = $1 AND r.status <> 'confirmed' GROUP BY r.id ORDER BY r.id DESC`, [user.id]);
      const left = status === 'ok' ? await plans.left(user.id, 'report', gate.plan) : 0;
      return { status: status === 'ok' && !left ? 'limit' : status, left, readings: rows.map(toDTO) };
    } catch (err) {
      if (!plans.missing(err) && err.code !== '42703') throw err;
      return { status: 'off', left: 0, readings: [] }; // migration 0053 is not there yet
    }
  },

  /** { status }: 'ok' when the reading has begun. Any other means the papers are only filed, as before. */
  async start(user, ids) {
    const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
    if (!list.length || list.some((i) => !/^\d{1,9}$/.test(i))) bad('Say which reports to read');
    if (list.length > MAX_PAPERS) return { status: 'too-long' };
    const papers = await db.sql(
      "SELECT id, mime, size FROM documents WHERE id = ANY($1::int[]) AND user_id = $2 AND kind = 'report' AND vaccination_id IS NULL AND report_reading_id IS NULL",
      [list.map(Number), user.id],
    );
    if (papers.length !== list.length) bad('That report is not there, or is being read already');
    if (papers.some((p) => !READABLE.has(p.mime))) return { status: 'nothing' };
    if (papers.reduce((n, p) => n + p.size, 0) > MAX_BYTES) return { status: 'too-long' };
    const may = await allowed(user);
    if (!may.ok) return { status: may.why };
    const id = await db.tx(async (t) => {
      const row = await t.one('INSERT INTO report_readings (user_id) VALUES ($1) RETURNING id', [user.id]);
      await t.run('UPDATE documents SET report_reading_id = $1 WHERE id = ANY($2::int[]) AND report_reading_id IS NULL', [row.id, papers.map((p) => p.id)]);
      return row.id;
    });
    void inTurn(() => readNow(user, id, may.callId));
    return { status: 'ok' };
  },

  /** One that did not work out, once more. */
  async again(user, id) {
    const may = await allowed(user);
    if (!may.ok) return { status: may.why };
    const mine = await db.run(`UPDATE report_readings SET status = 'reading', found = NULL, started_at = now()
      WHERE id = $1 AND user_id = $2 AND (status IN ('nothing', 'unavailable') OR (status = 'reading' AND ${STALE}))`, [id, user.id]);
    if (!mine) {
      await plans.finish(may.callId, { ok: false, error: 'not-needed' });
      return { status: 'nothing' };
    }
    void inTurn(() => readNow(user, id, may.callId));
    return { status: 'ok' };
  },

  /**
   * `body`: { on?, results: [{ n, value, log }], findings: [n] }, where n is the
   * place on the list she was shown. Names, units and ranges come from that
   * list, never from the request. Returns { logged }: how many readings she got.
   */
  async confirm(user, id, body = {}) {
    const today = dailyLogModel.todayISO();
    if (body.on !== undefined && !(isDay(body.on) && body.on <= today)) bad('Choose the day of the test. It cannot be in the future.');
    return db.tx(async (t) => {
      const row = await t.one("SELECT found FROM report_readings WHERE id = $1 AND user_id = $2 AND status = 'ready' FOR UPDATE", [id, user.id]);
      if (!row) return null;
      const { found } = row;
      const on = body.on || found.on;
      const seen = new Set();
      const results = [];
      const vitals = new Map();
      for (const r of Array.isArray(body.results) ? body.results : []) {
        const was = found.results[r?.n];
        if (!was || seen.has(r.n)) continue;
        seen.add(r.n);
        const value = String(r.value ?? '').replace(/\s+/g, ' ').trim();
        if (!value) bad(`${was.name} has no result. Write it or leave it out.`);
        if (value.length > 80) bad(`${was.name}: the result must be 80 characters or fewer`);
        const day = was.on === found.on ? on : was.on;
        const log = r.log === true && Boolean(was.measure);
        if (log) {
          const vital = reader.vitalOf(was.measure, value, was.unit, { pregnant: user.stage === 'pregnant' });
          if (!vital) bad(`${was.name}: “${value}” is not a number we can add to your readings. Correct it, or do not add it.`);
          try { vitalModel.validateReading(vital); } catch (err) { bad(`${err.message}. Correct it, or do not add it.`); }
          if (daysBetween(day, today) > 365) bad(`${was.name}: a result more than a year old cannot go to your readings`);
          vitals.set(day, { ...vitals.get(day), ...vital });
        }
        const { measure, unclear, ...rest } = was;
        results.push({
          ...rest, value, on: day, mark: value === was.value ? was.mark : reader.markOf(value, was.range) ?? 'none', logged: log,
        });
      }
      const findings = found.findings.filter((_, n) => (Array.isArray(body.findings) ? body.findings : []).includes(n));
      if (!results.length && !findings.length) {
        await t.run('DELETE FROM report_readings WHERE id = $1', [id]);
        return { logged: 0 };
      }
      for (const [day, vital] of vitals) {
        const cols = Object.keys(vital);
        await t.run(
          `INSERT INTO vitals (user_id, date, ${cols.join(', ')}) SELECT $1, $2::date, ${cols.map((_, n) => `$${n + 3}::numeric`).join(', ')}
            WHERE NOT EXISTS (SELECT 1 FROM vitals WHERE user_id = $1 AND date = $2::date AND ${cols.map((c, n) => `${c} = $${n + 3}::numeric`).join(' AND ')})`,
          [user.id, day, ...cols.map((c) => vital[c])],
        );
      }
      await t.run(
        "UPDATE report_readings SET status = 'confirmed', found = NULL, taken = $2, confirmed_at = now() WHERE id = $1",
        [id, JSON.stringify({ on, forChild: found.forChild, results, findings })],
      );
      return { logged: results.filter((r) => r.logged).length };
    });
  },

  /** What was read goes; the papers stay. One still being read is let go too. */
  async dismiss(user, id) {
    return db.run("DELETE FROM report_readings WHERE id = $1 AND user_id = $2 AND status <> 'confirmed'", [id, user.id]);
  },

  /** What she confirmed from the report this paper belongs to, or null. */
  async of(documentId, userId) {
    const row = await db.one("SELECT r.taken FROM documents d JOIN report_readings r ON r.id = d.report_reading_id AND r.status = 'confirmed' WHERE d.id = $1 AND d.user_id = $2", [documentId, userId]);
    return row?.taken ?? null;
  },

  /** After a paper is deleted: a reading whose last paper is gone goes with it. Her readings stay. */
  async forget(userId) {
    try {
      await db.run('DELETE FROM report_readings r WHERE r.user_id = $1 AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.report_reading_id = r.id)', [userId]);
    } catch (err) { if (!plans.missing(err) && err.code !== '42703') throw err; }
  },
};
