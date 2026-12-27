/**
 * Companion Model — one chat with GPT-6 Luna, for a mother on Care Plus.
 *
 * What it is told and what is thrown away is in models/ai/companion. Here:
 * who may use it, what is kept, and when it rests.
 *
 *   * With each message goes one file of her last 14 days (record.companion),
 *     with earlier chats inside the day they were written.
 *   * A message about self-harm, harm to a baby or violence is never sent to
 *     the AI and never kept. Only the fact that help was shown is.
 *   * After a crisis the AI does not answer for a day. A person should.
 *     Nobody is told by the app, and the screen says so.
 *   * After a pregnancy loss it does not answer: a machine is the wrong voice.
 *   * Nobody but her can read it: not her doctor, not her guardian, no admin screen.
 */
const db = require('../config/db');
const { AiError, reason } = require('./ai/claudeClient');
const openai = require('./ai/openaiClient');
const companion = require('./ai/companion');
const privacy = require('./ai/privacy');
const record = require('./ai/record');
const plans = require('./aiPlanModel');

/** The chat of the last hours goes along turn by turn; what is older goes in the file, under its day. */
const TURNS = 20;
const TURN_HOURS = 12;
const EARLIER = 30;
const EARLIER_DAYS = 7;
const CLIP = 300;
const KNOWN = new Set([...record.KNOWN, companion.NO_DAYS]);
const KEEP_DAYS = 30;
const SHOWN = 60;
const REST_HOURS = 24;
/** A crisis written in the symptom journal in the last days counts here too. */
const JOURNAL_DAYS = 3;
const CRISIS = new Set(['self_harm', 'harm_baby', 'psychosis']);

const busy = new Set();
const out = (r) => ({
  id: String(r.id), who: r.who, kind: r.kind, text: r.body, at: r.created_at,
});

const restingUntil = async (userId) => (await db.one(
  `SELECT max(created_at) + make_interval(hours => $2::int) AS until FROM companion_messages
    WHERE user_id = $1 AND kind = 'crisis' AND created_at > now() - make_interval(hours => $2::int)`, [userId, REST_HOURS],
))?.until ?? null;

/** Marks that help was shown. What she wrote is not written down. */
const mark = (userId, kind) => db.one(
  "INSERT INTO companion_messages (user_id, who, kind) VALUES ($1, 'help', $2) RETURNING *", [userId, kind],
);

const crisisInJournal = (facts) => facts.assessment.judged.some((j) => (j.old ?? 0) <= JOURNAL_DAYS && j.signs.some((s) => CRISIS.has(s.sign.id)));

/**
 * { turns, earlier }, with names taken out:
 *   turns    this conversation, her new message last
 *   earlier  the days before it: [{ date, from, text }], for the file
 */
async function conversation(userId, text, who) {
  const rows = (await db.sql(
    `SELECT who, body, to_char(created_at AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') AS date,
            created_at > now() - make_interval(hours => $3::int) AS now
       FROM companion_messages
      WHERE user_id = $1 AND who <> 'help' AND created_at > now() - make_interval(days => $2::int)
      ORDER BY id DESC LIMIT $4`, [userId, EARLIER_DAYS, TURN_HOURS, TURNS + EARLIER],
  )).reverse();
  const said = (r) => privacy.scrub(r.body, who);
  const current = rows.filter((r) => r.now);
  const turns = current.slice(-TURNS).map((r) => ({ role: r.who === 'her' ? 'user' : 'assistant', content: said(r) }));
  while (turns.length && turns[0].role !== 'user') turns.shift();
  const earlier = rows.filter((r) => !r.now).slice(-EARLIER).map((r) => ({
    date: r.date, from: r.who === 'her' ? 'her' : 'you', text: said(r).slice(0, CLIP).trim(),
  }));
  return { turns: text === null ? turns : [...turns, { role: 'user', content: privacy.scrub(text, who) }], earlier };
}

const WHY = {
  medicine: 'it named a medicine', diagnosis: 'it named an illness', reassurance: 'it said that her or her baby’s health is fine, which you cannot know',
  role: 'it spoke as if you were a person or the only one she needs', link: 'it had a link or a placeholder', 'too long': 'it was too long', empty: 'it was empty',
  evidence: 'it said something about her days that is not in the file', number: 'it had a number that is not in the file or in her messages',
};

/**
 * Asks, and once more if the reply cannot be shown, saying why. After a reply
 * that misread her days the second try does not get them: comfort without the
 * file is better than comfort resting on something that never happened.
 */
async function ask(userId, file, turns, who) {
  const usage = { input_tokens: 0, output_tokens: 0, cost: 0 };
  const add = (u) => { for (const k of Object.keys(usage)) usage[k] += u?.[k] || 0; };
  const said = [...(file.days || []).flatMap((d) => d.chat || []).filter((m) => m.from === 'her').map((m) => m.text), ...turns.filter((m) => m.role === 'user').map((m) => m.content)];
  let given = file;
  let fault = null;
  for (let i = 0; i < 2; i += 1) {
    let got;
    try {
      got = await openai.ask({
        system: companion.SYSTEM, file: given, messages: turns, schema: companion.SCHEMA, who, known: KNOWN, userId, note: fault && `Your last reply was not shown to her, because ${WHY[fault]}. Write a new one that keeps to the rules.`,
      });
    } catch (err) { add(err.usage); throw new AiError(reason(err), usage); }
    add(got.usage);
    const { help, reply } = got.data;
    if (help === 'crisis' || help === 'violence') return { data: { help, reply: null }, model: got.model, usage };
    fault = companion.faultIn(reply) || companion.misread(got.data, given, said);
    if (!fault) return { data: { help, reply: reply.trim() }, model: got.model, usage };
    console.log(`  [ai] companion reply not shown: ${fault}`);
    if (fault === 'evidence' || fault === 'number') given = companion.withoutDays(file);
  }
  throw new AiError(`reply-${fault.replace(/ /g, '-')}`, usage);
}

module.exports = {
  /**
   * What the screen needs: { status, why, left, perDay, until, messages }.
   * status is 'ok', or why she cannot write: a gate reason, 'resting' or 'quiet'.
   */
  async state(user) {
    const gate = await plans.gate(user, 'companion');
    const none = { left: 0, perDay: gate.plan.companionPerDay, until: null, messages: [] };
    if (gate.why === 'off') return { status: 'off', ...none };
    try {
      const [rows, until, left] = await Promise.all([
        db.sql('SELECT * FROM (SELECT * FROM companion_messages WHERE user_id = $1 ORDER BY id DESC LIMIT $2) x ORDER BY id', [user.id, SHOWN]),
        restingUntil(user.id),
        plans.left(user.id, 'companion', gate.plan),
      ]);
      const status = !gate.ok ? gate.why : until ? 'resting' : user.stage === 'loss' ? 'quiet' : 'ok';
      return { status, ...none, left, until, messages: rows.map(out) };
    } catch (err) {
      if (plans.missing(err)) return { status: 'off', ...none };
      throw err;
    }
  },

  /**
   * One message. Returns { status, added, notes, findings, level, left, until }:
   *   ok           her message and the reply
   *   help         the AI was not asked, or saw danger: show the help for `added[0].kind`
   *   resting | quiet | limit | budget | busy | unavailable | a gate reason
   */
  async say(user, raw) {
    const text = String(raw ?? '').replace(/\r\n/g, '\n').trim();
    if (!text) throw Object.assign(new Error('Write something first'), { code: 'INVALID_MESSAGE', field: 'text' });
    if (text.length > companion.MAX_CHARS) throw Object.assign(new Error(`Keep it under ${companion.MAX_CHARS} characters`), { code: 'INVALID_MESSAGE', field: 'text' });

    const gate = await plans.gate(user, 'companion');
    const base = { added: [], notes: [], findings: [], level: null, until: null };
    if (!gate.ok) return { status: gate.why, ...base, left: 0 };
    const left = () => plans.left(user.id, 'companion', gate.plan);
    const help = async (kind, more = {}) => {
      const row = await mark(user.id, kind);
      return {
        status: 'help', ...base, ...more, added: [out(row)], left: await left(), until: await restingUntil(user.id),
      };
    };

    const facts = await record.gather(user.id);
    const ctx = {
      stage: facts.stage, week: facts.pregnancy?.week ?? null, postpartumDays: facts.daysSinceBirth, childAgeMonths: facts.child?.ageMonths ?? null,
    };
    // danger first: before the limit, before the rest, before everything
    const { stop, notes } = companion.screen(text, ctx, facts.language);
    if (stop) return help(stop.kind, { findings: stop.findings, level: stop.level });
    const until = await restingUntil(user.id);
    if (until) return { status: 'resting', ...base, left: await left(), until };
    if (crisisInJournal(facts)) return help('crisis', { level: 'emergency' });
    if (facts.stage === 'loss') return { status: 'quiet', ...base, left: await left() };

    if (busy.has(user.id)) return { status: 'busy', ...base, left: await left() };
    busy.add(user.id);
    try {
      const { turns, earlier } = await conversation(user.id, text, facts.who);
      const file = record.companion(facts, { chat: earlier });
      const reservation = await plans.reserve(user.id, 'companion');
      if (reservation.why) return { status: reservation.why, ...base, notes, left: await left() };
      let answer;
      try {
        answer = await plans.spend(reservation.id, () => ask(user.id, file, turns, facts.who));
      } catch { return { status: 'unavailable', ...base, notes, left: await left() }; }
      if (answer.data.help === 'crisis') return await help('crisis', { level: 'emergency' });
      if (answer.data.help === 'violence') return await help('safety', { level: 'today' });

      const added = await db.tx(async (t) => {
        await t.run('DELETE FROM companion_messages WHERE user_id = $1 AND created_at < now() - make_interval(days => $2::int)', [user.id, KEEP_DAYS]);
        const hers = await t.one("INSERT INTO companion_messages (user_id, who, body) VALUES ($1, 'her', $2) RETURNING *", [user.id, text]);
        const reply = await t.one("INSERT INTO companion_messages (user_id, who, body) VALUES ($1, 'ai', $2) RETURNING *", [user.id, answer.data.reply]);
        return [out(hers), out(reply)];
      });
      return {
        status: 'ok', ...base, added, notes, medical: answer.data.help === 'medical', left: await left(),
      };
    } finally { busy.delete(user.id); }
  },

  /** The file that would go along with her next message, for her to read. */
  async fileFor(userId, facts) {
    const { earlier } = await conversation(userId, null, facts.who);
    return record.companion(facts, { chat: earlier });
  },

  /** Deletes the chat. The mark of a crisis stays until its day is over, so clearing does not end the rest. */
  async clear(userId) {
    await db.run(
      "DELETE FROM companion_messages WHERE user_id = $1 AND NOT (who = 'help' AND created_at > now() - make_interval(hours => $2::int))", [userId, REST_HOURS],
    );
  },

  /** Old chats of people who no longer open it. Called with the daily clean-up. */
  async forgetOld() {
    try {
      return await db.run('DELETE FROM companion_messages WHERE created_at < now() - make_interval(days => $1::int)', [KEEP_DAYS]);
    } catch (err) { if (plans.missing(err)) return 0; throw err; }
  },
};
