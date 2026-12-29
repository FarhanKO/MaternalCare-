/**
 * Moving one account from stage to stage, and knowing when to ask.
 *
 *   planning → pregnant → new mother → parent, and after a loss
 *
 * Every rule, reminder and warning sign follows her stage. It used to change
 * only if she found the button, and then in two requests: the stage first, the
 * dates after it, so a phone that lost its network in between left her "new
 * mother" of nobody. Here a change is one transaction: the pregnancy that is
 * over is closed, the new dates or the baby are written, the stage moves, and
 * what stood before is kept so a wrong press can be taken back.
 *
 * Nothing she has logged is ever deleted by a change.
 */
const db = require('../config/db');
const childModel = require('./childModel');
const pregnancyModel = require('./pregnancyModel');
const pushModel = require('./pushModel');

const STAGES = ['pregnant', 'new-mother', 'loss', 'parent', 'planning', 'general'];
const DAY = 86400000;
/** How long a change can be taken back, and a pregnancy closed by mistake reopened. */
const TAKE_BACK = '24 hours';
/** Not from any pregnancy still going on: the same limit as pregnancyModel. */
const OVER = 308;

const todayInDhaka = (at = new Date()) => at.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const hourInDhaka = (at) => Number(at.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', hour12: false })) % 24;
const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const between = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

/** Migration 0056 is not applied yet: she can still change her stage, without the history. */
const notYet = (err) => ['42P01', '42703'].includes(err.code ?? err.cause?.code);
let applied = false;
async function ready(t) {
  applied ||= (await t.one("SELECT to_regclass('public.stage_changes') IS NOT NULL AS yes")).yes;
  return applied;
}

const refuse = (message, code, field) => Object.assign(new Error(message), { code, field });

function realDay(value) {
  const day = String(value || '').trim();
  const at = new Date(`${day}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : null;
}

/* ------------------------------------------------------- the change itself */

/** Answers about one pregnancy or one baby. They must not be read as being about the next. */
const OF_A_PREGNANCY = ['multiples', 'first', 'care', 'prev'];
const OF_A_BABY = ['baby_vax', 'birth_weight', 'mood', 'ex_delivery', 'ex_pelvic'];

/**
 * A new pregnancy begins: the one before it is put aside with how it ended.
 * One closed a moment ago, with no new dates given, was closed by mistake and
 * goes on instead.
 */
async function beginPregnancy(t, user, { lmp }, before) {
  const old = await t.one(`SELECT *, closed_at > now() - $2::interval AS just_now FROM pregnancies WHERE user_id = $1`, [user.id, TAKE_BACK]);
  if (old && !old.closed_at) {                      // dates given before she said she was pregnant
    if (lmp) await pregnancyModel.save(user.id, { lmp }, t);
    return;
  }
  if (old && old.just_now && !lmp) {
    await t.run('UPDATE pregnancies SET closed_at = NULL, ended_on = NULL, outcome = NULL WHERE user_id = $1', [user.id]);
    return;
  }
  const intake = user.intake || {};
  if (old) {
    before.archived = (await t.one(
      `INSERT INTO past_pregnancies (user_id, lmp, height_cm, pre_weight_kg, multiples, outcome, ended_on, closed_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [user.id, old.lmp, old.height_cm, old.pre_weight_kg, intake.multiples ?? null, old.outcome || 'unknown', old.ended_on, old.closed_at],
    )).id;
    await t.run('DELETE FROM pregnancies WHERE user_id = $1', [user.id]);
  }

  before.intake = Object.fromEntries(OF_A_PREGNANCY.filter((k) => k in intake).map((k) => [k, intake[k]]));
  before.reset = OF_A_PREGNANCY;
  const known = {};
  const child = await t.one('SELECT 1 AS yes FROM children WHERE user_id = $1 LIMIT 1', [user.id]);
  if (old || child) known.first = 'No';
  if (old && /^\d{1,2}$/.test(String(intake.prev ?? ''))) known.prev = String(Number(intake.prev) + 1);
  await t.run('UPDATE users SET intake = (intake - $2::text[]) || $3::jsonb WHERE id = $1', [user.id, OF_A_PREGNANCY, JSON.stringify(known)]);

  if (lmp) {
    /*
     * Her weight before this pregnancy: the one measured nearest to its start,
     * or what she gave while planning it. An old pregnancy's would put her in
     * the wrong range for forty weeks, so without either it stays unknown.
     */
    const weighed = await t.one(
      `SELECT weight_kg FROM vitals WHERE user_id = $1 AND weight_kg IS NOT NULL AND date BETWEEN $2::date - 90 AND $2::date + 56
        ORDER BY abs(date - $2::date), id DESC LIMIT 1`, [user.id, lmp],
    );
    await pregnancyModel.save(user.id, {
      lmp,
      heightCm: user.height_cm || old?.height_cm || undefined,
      preWeightKg: weighed?.weight_kg ?? (user.stage === 'planning' ? user.weight_kg : null) ?? undefined,
    }, t);
  }
}

/** The pregnancy she was in is over. Its doctor's date goes with it, and must not hold back the next one's. */
async function endPregnancy(t, user, to, birth) {
  const p = await t.one('SELECT lmp FROM pregnancies WHERE user_id = $1 AND closed_at IS NULL', [user.id]);
  if (!p) return;
  const born = birth && birth > p.lmp ? birth : null;
  const outcome = to === 'loss' ? 'loss' : born ? 'birth' : 'unknown';
  await t.run(
    `UPDATE pregnancies SET closed_at = now(), outcome = $2, ended_on = $3, own_lmp = NULL, edd_set_by = NULL, edd_set_at = NULL
      WHERE user_id = $1`, [user.id, outcome, born],
  );
}

/** The baby she has just told us about: a new one, or the birthday of the one on record. */
async function welcomeChild(t, user, child, before, fresh) {
  const was = await childModel.forUser(user.id, t);
  const now = await childModel.save(user.id, { ...child, arrived: fresh }, t);
  if (was && was.id === now.id) {
    before.child = { id: was.id, name: was.name, dob: was.dob, gender: was.gender, delivery: was.delivery };
    return;
  }
  before.newChild = now.id;
  const intake = user.intake || {};
  before.intake = Object.fromEntries(OF_A_BABY.filter((k) => k in intake).map((k) => [k, intake[k]]));
  before.reset = OF_A_BABY;
  // the exercise plan waits longer after an operation
  const known = child.delivery ? { ex_delivery: child.delivery === 'c-section' ? 'csection' : 'vaginal' } : {};
  await t.run('UPDATE users SET intake = (intake - $2::text[]) || $3::jsonb WHERE id = $1', [user.id, OF_A_BABY, JSON.stringify(known)]);
}

/**
 * One change, inside the caller's transaction. `user` is her row, locked.
 * `facts`: { lmp } for a pregnancy, { child } for a birth or a birthday.
 */
async function move(t, user, to, facts = {}) {
  const from = user.stage || 'pregnant';
  if (!(await ready(t))) {
    await t.run('UPDATE users SET stage = $2 WHERE id = $1', [user.id, to]);
    if (to !== 'pregnant') await t.run('UPDATE pregnancies SET own_lmp = NULL, edd_set_by = NULL, edd_set_at = NULL WHERE user_id = $1 AND edd_set_at IS NOT NULL', [user.id]);
    if (facts.lmp) await pregnancyModel.save(user.id, { lmp: facts.lmp }, t);
    if (facts.child) await childModel.save(user.id, { ...facts.child, arrived: to === 'new-mother' && from !== 'new-mother' }, t);
    return;
  }
  const old = await t.one('SELECT to_jsonb(p) AS row FROM pregnancies p WHERE user_id = $1', [user.id]);
  const before = { stage: from, pregnancy: old?.row ?? null };

  if (to === 'pregnant') await beginPregnancy(t, user, facts, before);
  else {
    if (to !== 'general') await endPregnancy(t, user, to, facts.child?.dob);
    if (facts.child) await welcomeChild(t, user, facts.child, before, to === 'new-mother' && from !== 'new-mother');
    if (to === 'loss' && from === 'new-mother') {
      // the baby itself: kept on her record, and on no screen again
      const lost = await t.one(
        `UPDATE children SET lost_at = now() WHERE id = (
           SELECT id FROM children WHERE user_id = $1 AND lost_at IS NULL AND dob > CURRENT_DATE - 366 ORDER BY dob DESC, id LIMIT 1) RETURNING id`, [user.id],
      );
      if (lost) before.lostChild = lost.id;
    }
  }

  await t.run('UPDATE users SET stage = $2 WHERE id = $1', [user.id, to]);
  await t.run('INSERT INTO stage_changes (user_id, from_stage, to_stage, before) VALUES ($1, $2, $3, $4)', [user.id, from, to, JSON.stringify(before)]);
  await t.run(
    `INSERT INTO stage_asks (user_id, stage, since) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET stage = EXCLUDED.stage, since = EXCLUDED.since,
            next_on = NULL, laters = 0, never = FALSE, pushed_on = NULL`, [user.id, to, todayInDhaka()],
  );
}

const locked = (t, id) => t.one('SELECT * FROM users WHERE id = $1 FOR UPDATE', [id]);

/** What she says in the pop-up → what `move` needs, checked before anything is written. */
function factsFor(to, body, { child: onRecord, lmp: expecting }) {
  const today = todayInDhaka();
  if (to === 'pregnant') {
    if (body.dates === 'unknown') return { to, facts: {} };
    const given = realDay(body.date);
    if (!given) throw refuse('Choose a date, or say that you do not know it', 'BAD_DATE', 'date');
    const lmp = body.dates === 'due' ? shift(given, -280) : given;
    const days = between(lmp, today);
    if (days < 0) throw refuse(body.dates === 'due' ? 'That is more than 40 weeks from today. Please check the date' : 'That date is in the future', 'BAD_DATE', 'date');
    if (days > OVER) throw refuse(body.dates === 'due' ? 'That is more than 4 weeks ago. Please check the date' : 'That date is more than 44 weeks ago — please check it', 'BAD_DATE', 'date');
    if (onRecord && lmp <= onRecord.dob) throw refuse('That is before your youngest child was born. Please check the date', 'BAD_DATE', 'date');
    return { to, facts: { lmp } };
  }
  if (to !== 'new-mother' && to !== 'parent') return { to, facts: {} };

  if (!body.birthDate) {
    // her child has turned one: nothing to ask, the birthday is on record
    if (to === 'parent' && onRecord && turnedOne(onRecord.dob, today)) return { to, facts: {} };
    throw refuse('Choose the date of birth', 'BAD_DATE', 'birthDate');
  }
  const dob = realDay(body.birthDate);
  if (!dob) throw refuse('Choose the date of birth', 'BAD_DATE', 'birthDate');
  if (dob > today) throw refuse('That date is in the future', 'BAD_DATE', 'birthDate');
  // a year typed wrong must not end a pregnancy that is still going on: no birth before 20 weeks
  if (to === 'new-mother' && expecting && between(expecting, dob) < 140) throw refuse('That is too early for this pregnancy. Please check the date', 'BAD_DATE', 'birthDate');
  if (between(dob, today) > 366 * 6) throw refuse('This tracks children up to about five years old', 'BAD_DATE', 'birthDate');
  const child = {
    dob,
    name: String(body.name || '').trim().slice(0, 60) || undefined,
    gender: ['male', 'female'].includes(body.sex) ? body.sex : undefined,
    delivery: ['vaginal', 'c-section'].includes(body.delivery) ? body.delivery : undefined,
  };
  // the birthday decides which of the two it is, whichever she pressed
  return { to: turnedOne(dob, today) ? 'parent' : 'new-mother', facts: { child } };
}

/** A child born on 29 February turns one on 1 March. */
const firstBirthday = (dob) => {
  const [y, m, d] = String(dob).split('-').map(Number);
  return new Date(Date.UTC(y + 1, m - 1, d)).toISOString().slice(0, 10);
};
const turnedOne = (dob, today) => today >= firstBirthday(dob);

/** What stays with her, counted: the lines on the screen while the change is made are true ones. */
async function carried(userId) {
  const row = await db.one(
    `SELECT (SELECT count(*) FROM vitals WHERE user_id = $1)::int AS readings,
            (SELECT count(*) FROM daily_logs WHERE user_id = $1)::int AS days,
            (SELECT count(*) FROM documents WHERE user_id = $1)::int AS files,
            (SELECT count(*) FROM appointments WHERE user_id = $1 AND status IN ('accepted', 'completed'))::int AS visits,
            (SELECT count(*) FROM reminders WHERE user_id = $1 AND (repeat <> 'once' OR due_at >= now()))::int AS reminders`, [userId],
  );
  return row;
}

/* -------------------------------------------------------------- when to ask */

/** Days between two questions, for each kind of question. */
const AGAIN = { planning: 30, longPlanning: 60, still: 30, away: 21, near: 7, parent: 90, birthdayLater: 7 };
/** The last month before the date: from here she is asked every week, and from the date every day. */
const NEAR = 259;   // 37 weeks
const DUE = 280;
/** 41 weeks: still no baby is something for a clinician today. */
const TALK_TODAY = 287;

/**
 * Is there something to ask her today? Pure: facts in, a question or null out.
 *
 *   planning     after a month, then once a month (every two when she has been
 *                trying for more than six months: the question hurts)
 *   pregnant     weekly from 37 weeks, daily from the due date; before that
 *                only when she has been away for three weeks. Without dates,
 *                once a month
 *   new mother   on the first birthday, daily for three days, then weekly
 *   parent       every three months
 *   loss         never. The button in her profile is there when she wants it
 */
function askFor({ stage, today, lmp = null, childDob = null, since = null, nextOn = null, never = false, lastDay = null }) {
  if (never || (nextOn && nextOn > today)) return null;
  const waited = (days) => Boolean(nextOn) || (since !== null && between(since, today) >= days);
  if (stage === 'planning') return waited(AGAIN.planning) ? { kind: 'planning', to: 'pregnant' } : null;
  if (stage === 'parent') return waited(AGAIN.parent) ? { kind: 'parent', to: 'pregnant' } : null;
  if (stage === 'new-mother') return childDob && turnedOne(childDob, today) ? { kind: 'birthday', to: 'parent' } : null;
  if (stage !== 'pregnant') return null;
  if (!lmp) return waited(AGAIN.still) ? { kind: 'still' } : null;
  const days = between(lmp, today);
  if (days >= DUE) return { kind: 'due', to: 'new-mother', past: days - DUE };
  if (days >= NEAR) return { kind: 'near', to: 'new-mother', left: DUE - days };
  return lastDay && between(lastDay, today) >= AGAIN.away ? { kind: 'still' } : null;
}

/** She said "not yet": the next day to ask, and what she should hear now. */
function afterLater(ask, { today, lmp, trying, laters }) {
  const long = ['6–12 months', 'Over a year'].includes(trying);
  const wait = {
    planning: long ? AGAIN.longPlanning : AGAIN.planning,
    parent: AGAIN.parent,
    birthday: laters < 3 ? 1 : AGAIN.birthdayLater,
    due: 1,
    near: Math.max(1, Math.min(AGAIN.near, ask.left ?? AGAIN.near)),
    still: lmp ? AGAIN.away : AGAIN.still,
  }[ask.kind];
  const days = lmp ? between(lmp, today) : 0;
  const advice = ask.kind !== 'due' ? null : days > OVER ? 'dates' : days >= TALK_TODAY ? 'overdue' : null;
  return { nextOn: shift(today, wait), advice };
}

async function factsAbout(userId, today) {
  const row = await db.one(
    `SELECT u.stage, u.intake ->> 'trying' AS trying,
            to_char(COALESCE(a.since, (u.created_at AT TIME ZONE 'Asia/Dhaka')::date), 'YYYY-MM-DD') AS since,
            to_char(a.next_on, 'YYYY-MM-DD') AS "nextOn", COALESCE(a.never, FALSE) AS never, COALESCE(a.laters, 0) AS laters,
            to_char(p.lmp, 'YYYY-MM-DD') AS lmp,
            to_char(b.dob, 'YYYY-MM-DD') AS "childDob", b.name AS "childName",
            (SELECT to_char(max(d.day), 'YYYY-MM-DD') FROM active_days d WHERE d.user_id = u.id AND d.day < $2::date) AS "lastDay"
       FROM users u
       LEFT JOIN stage_asks a ON a.user_id = u.id AND a.stage = u.stage
       LEFT JOIN pregnancies p ON p.user_id = u.id AND p.closed_at IS NULL
       LEFT JOIN LATERAL (SELECT c.name, c.dob FROM children c WHERE c.user_id = u.id AND c.lost_at IS NULL ORDER BY c.dob DESC, c.id LIMIT 1) b ON TRUE
      WHERE u.id = $1 AND u.role = 'mother'`, [userId, today],
  );
  return row && { ...row, today };
}

/** The last change, while it can still be taken back. */
const undoable = (userId, t = db) => t.one(
  `SELECT id, from_stage, to_stage, before FROM stage_changes
    WHERE user_id = $1 AND undone_at IS NULL AND changed_at > now() - $2::interval ORDER BY id DESC LIMIT 1`, [userId, TAKE_BACK],
);

/* --------------------------------------------------------- word to her phone */

/** Days past the date (or the birthday) on which the phone says something: not every day. */
const PUSH_ON = { due: [0, 3, 7, 14], birthday: [0, 3] };
const EVERY_MS = 30 * 60 * 1000;
/** Ten in the morning to eight in the evening, Dhaka time. */
const DAYTIME = { from: 10, to: 20 };
// a lock screen is read by whoever is near it, and the answer may be a loss
const WORDS = {
  en: { title: 'MaternalCare+', body: 'We have one small question for you.' },
  bn: { title: 'MaternalCare+', body: 'আপনার জন্য ছোট একটি প্রশ্ন আছে।' },
};

module.exports = {
  STAGES,
  askFor,
  afterLater,

  /** The stage alone (older apps, scripts): the history and the pregnancy follow it all the same. */
  async set(userId, to) {
    await db.attempt((t) => this.within(t, userId, to));
  },

  /** For the questionnaire, which saves the stage together with its answers. */
  async within(t, userId, to, facts) {
    if (!STAGES.includes(to)) throw new Error(`Unknown stage: ${to}`);
    const user = await locked(t, userId);
    if (user && user.stage !== to) await move(t, user, to, facts);
  },

  /**
   * The change she makes in the pop-up, with its dates.
   * `body`: { from, to, dates: 'lmp' | 'due' | 'unknown', date } or
   *         { from, to, birthDate, name, sex, delivery }.
   */
  async change(userId, body = {}) {
    if (!STAGES.includes(body.to) || body.to === 'general') throw refuse('Choose your current stage', 'BAD_STAGE', 'to');
    const result = await db.attempt(async (t) => {
      const user = await locked(t, userId);
      // another phone was first, or the page was open since yesterday
      if (body.from && user.stage !== body.from) throw refuse('Your stage was already changed. Please look again.', 'ALREADY_CHANGED');
      const { to, facts } = factsFor(body.to, body, {
        child: await childModel.forUser(userId, t),
        lmp: user.stage === 'pregnant' ? (await pregnancyModel.forUser(userId, t))?.lmp : null,
      });
      if (to === user.stage) {
        throw to === 'new-mother' && facts.child
          ? refuse('Your baby is not one year old yet. We will ask you on the first birthday.', 'SAME_STAGE', 'birthDate')
          : refuse('You are already in this stage', 'SAME_STAGE');
      }
      await move(t, user, to, facts);
      return { from: user.stage, to };
    });
    return { ...result, carried: await carried(userId) };
  },

  /** Pressed by mistake: everything as it stood, for a day. What she logged since stays. */
  async undo(userId) {
    return db.attempt(async (t) => {
      const user = await locked(t, userId);
      const last = await undoable(userId, t);
      if (!last || last.to_stage !== user.stage) throw refuse('There is nothing to take back', 'NOTHING_TO_UNDO');
      const b = last.before;

      if (b.newChild) {
        const used = await t.one(
          `SELECT EXISTS (SELECT 1 FROM child_logs WHERE child_id = $1) OR EXISTS (SELECT 1 FROM growth_records WHERE child_id = $1)
               OR EXISTS (SELECT 1 FROM symptoms WHERE child_id = $1) OR EXISTS (SELECT 1 FROM symptom_days WHERE child_id = $1)
               OR EXISTS (SELECT 1 FROM vaccinations WHERE child_id = $1) OR EXISTS (SELECT 1 FROM milestones WHERE child_id = $1) AS yes`, [b.newChild],
        );
        if (used.yes) throw refuse('You have already logged something for your baby, so this cannot be taken back. Change your stage instead.', 'NOTHING_TO_UNDO');
        await t.run('DELETE FROM children WHERE id = $1 AND user_id = $2', [b.newChild, userId]);
      }
      if (b.child) {
        await t.run('UPDATE children SET name = $2, dob = $3, gender = $4, delivery = $5 WHERE id = $1 AND user_id = $6',
          [b.child.id, b.child.name, b.child.dob, b.child.gender, b.child.delivery, userId]);
      }
      if (b.lostChild) await t.run('UPDATE children SET lost_at = NULL WHERE id = $1 AND user_id = $2', [b.lostChild, userId]);

      if (b.archived) await t.run('DELETE FROM past_pregnancies WHERE id = $1 AND user_id = $2', [b.archived, userId]);
      await t.run('DELETE FROM pregnancies WHERE user_id = $1', [userId]);
      if (b.pregnancy) {
        await t.run(
          `INSERT INTO pregnancies (user_id, lmp, height_cm, pre_weight_kg, own_lmp, edd_set_by, edd_set_at, closed_at, ended_on, outcome)
           SELECT $1, r.lmp, r.height_cm, r.pre_weight_kg, r.own_lmp, (SELECT id FROM doctors WHERE id = r.edd_set_by), r.edd_set_at, r.closed_at, r.ended_on, r.outcome
             FROM jsonb_populate_record(NULL::pregnancies, $2::jsonb) r`, [userId, JSON.stringify(b.pregnancy)],
        );
      }
      await t.run('UPDATE users SET stage = $2, intake = (intake - $3::text[]) || $4::jsonb WHERE id = $1',
        [userId, b.stage, b.reset || [], JSON.stringify(b.intake || {})]);
      await t.run('UPDATE stage_changes SET undone_at = now() WHERE id = $1', [last.id]);
      // not asked the same thing again a minute later
      await t.run('UPDATE stage_asks SET stage = $2, since = $3, next_on = $4, laters = 0, never = FALSE, pushed_on = NULL WHERE user_id = $1',
        [userId, b.stage, todayInDhaka(), shift(todayInDhaka(), 1)]);
      return { from: last.to_stage, to: b.stage };
    });
  },

  /**
   * Asked each time the app opens: a question for today or null, whether the
   * last change can be taken back, and the child the question may be about.
   */
  async check(userId, at = new Date()) {
    const nothing = { ask: null, undo: null, child: null };
    try {
      const facts = await factsAbout(userId, todayInDhaka(at));
      if (!facts) return nothing;
      const last = await undoable(userId);
      return {
        ask: askFor(facts),
        undo: last && last.to_stage === facts.stage ? { from: last.from_stage, to: last.to_stage } : null,
        child: facts.childDob ? { name: facts.childName, dob: facts.childDob, turnedOne: turnedOne(facts.childDob, facts.today) } : null,
      };
    } catch (err) {
      if (notYet(err)) return nothing;
      throw err;
    }
  },

  /** "Not yet", or the pop-up closed: ask again another day, on whichever phone. */
  async later(userId, { never = false } = {}, at = new Date()) {
    const facts = await factsAbout(userId, todayInDhaka(at)).catch((err) => { if (notYet(err)) return null; throw err; });
    const ask = facts && askFor(facts);
    if (!ask) return { advice: null };
    const { nextOn, advice } = afterLater(ask, facts);
    // only the questions about a pregnancy she may be hoping for can be switched off
    const stop = Boolean(never) && ['planning', 'parent'].includes(ask.kind);
    await db.run(
      `INSERT INTO stage_asks (user_id, stage, since, next_on, laters, never) VALUES ($1, $2, $3, $4, 1, $5)
       ON CONFLICT (user_id) DO UPDATE SET stage = EXCLUDED.stage, since = EXCLUDED.since, next_on = EXCLUDED.next_on,
              laters = CASE WHEN stage_asks.stage = EXCLUDED.stage THEN stage_asks.laters + 1 ELSE 1 END, never = EXCLUDED.never`,
      [userId, facts.stage, facts.since, nextOn, stop],
    );
    return { advice };
  },

  /**
   * A word to the phones of those who have not opened the app: on the due
   * date and on the first birthday, and a few times after. Answers how many.
   */
  async remind(at = new Date()) {
    const hour = hourInDhaka(at);
    if (hour < DAYTIME.from || hour >= DAYTIME.to) return 0;
    const today = todayInDhaka(at);
    const waiting = await db.sql(
      `SELECT u.id, u.stage, u.language, to_char(p.lmp + 280, 'YYYY-MM-DD') AS due,
              to_char(b.dob, 'YYYY-MM-DD') AS dob, to_char(a.next_on, 'YYYY-MM-DD') AS "nextOn", to_char(a.pushed_on, 'YYYY-MM-DD') AS "pushedOn"
         FROM users u
         LEFT JOIN stage_asks a ON a.user_id = u.id AND a.stage = u.stage
         LEFT JOIN pregnancies p ON p.user_id = u.id AND p.closed_at IS NULL
         LEFT JOIN LATERAL (SELECT max(dob) AS dob FROM children WHERE user_id = u.id AND lost_at IS NULL) b ON TRUE
        WHERE u.role = 'mother' AND u.deleted_at IS NULL AND u.suspended_at IS NULL
          AND ((u.stage = 'pregnant'   AND p.lmp + 280 BETWEEN $1::date - 17 AND $1::date)
            OR (u.stage = 'new-mother' AND b.dob BETWEEN $1::date - 380 AND $1::date - 365))`, [today],
    );
    let told = 0;
    for (const w of waiting) {
      const kind = w.stage === 'pregnant' ? 'due' : 'birthday';
      const start = kind === 'due' ? w.due : firstBirthday(w.dob);
      const past = between(start, today);
      const step = PUSH_ON[kind].filter((d) => d <= past).pop();
      // answered today, or told since this step came up
      if (step === undefined || (w.nextOn && w.nextOn > today) || (w.pushedOn && w.pushedOn >= shift(start, step))) continue;
      // claimed before it is sent, so two servers cannot both send it
      const claimed = await db.run(
        `INSERT INTO stage_asks (user_id, stage, since, pushed_on) VALUES ($1, $2, $3, $3)
         ON CONFLICT (user_id) DO UPDATE SET pushed_on = EXCLUDED.pushed_on
          WHERE stage_asks.pushed_on IS NULL OR stage_asks.pushed_on < $4::date`, [w.id, w.stage, today, shift(start, step)],
      );
      if (!claimed) continue;
      await pushModel.sendToUser(w.id, { ...WORDS[w.language === 'bn' ? 'bn' : 'en'], kind: 'stage', tag: 'stage', url: '/mother' });
      told += 1;
    }
    return told;
  },

  start() {
    const pass = () => this.remind()
      .then((n) => { if (n) console.log(`  [stages] ${n} mother(s) asked`); })
      .catch((err) => { if (!notYet(err)) console.error(`  [stages] ${err.message}`); });
    pass();
    const timer = setInterval(pass, EVERY_MS);
    timer.unref();
    return timer;
  },
};
