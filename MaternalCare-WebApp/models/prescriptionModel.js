/**
 * Prescription Model — from a photo to reminders, with her in between.
 *
 *   read(user, file)   sends the photo to Sonnet and gives back a list for her
 *                      to check. Nothing of it is stored.
 *   save(user, paper)  she pressed "Add to record": files the paper and, with
 *                      it, what she left on the list. All of it, or none.
 *
 * Where each confirmed thing goes:
 *   medicine, exercise, vaccination, test, visit   her reminders
 *   a diagnosis the rules know                     her health conditions
 *   blood pressure, weight, temperature, pulse     her readings, on that date
 *   all of it                                      what the AI keeps in mind
 *                                                  (models/ai/prescribed)
 * From there the app's own rules use them exactly as if she had typed them.
 */
const clinical = require('../clinical/index.mjs');
const db = require('../config/db');
const claude = require('./ai/claudeClient');
const reader = require('./ai/prescription');
const { identityOf } = require('./ai/privacy');
const { shift, daysBetween } = require('./ai/dates');
const plans = require('./aiPlanModel');
const dailyLogModel = require('./dailyLogModel');
const documentModel = require('./documentModel');
const pushModel = require('./pushModel');
const reminderModel = require('./reminderModel');
const vitalModel = require('./vitalModel');

const { DocumentError } = documentModel;
const FILE = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/;
/** What Claude takes in one picture, in base64 characters. */
const MAX_FILE = 5 * 1024 * 1024;
const DAILY = new Set(['medicine', 'exercise']);

const bad = (message) => { throw new DocumentError(message, 'INVALID_PRESCRIPTION'); };
const knownNow = (text, user) => clinical.conditionsIn(text, { pregnant: user.stage === 'pregnant', stage: user.stage }).filter((c) => !c.past);

/* ------------------------------------------------- what she sends back */

const text = (v, n, what) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (t.length > n) bad(`${what} must be ${n} characters or fewer`);
  return t;
};
const texts = (v, what) => (Array.isArray(v) ? v : []).slice(0, 12).map((x) => text(x, 120, what)).filter(Boolean);
const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/** One line of the list, checked. `remind` says whether she wants a reminder for it. */
function checkItem(i) {
  if (!reader.KINDS.includes(i?.kind)) bad('Unknown kind of entry');
  const name = text(i.name, 160, 'A name');
  if (!name) bad('An entry has no name. Write one or leave it out.');
  const daily = DAILY.has(i.kind);
  const times = [...new Set(Array.isArray(i.times) ? i.times : [])].filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)).sort().slice(0, daily ? 6 : 1);
  const item = {
    kind: i.kind,
    name,
    note: text(i.note, 300, 'Directions'),
    times,
    every: daily && whole(i.every, 1, 30) ? i.every : 1,
    days: daily && !i.ongoing && whole(i.days, 1, reader.MAX_DAYS) ? i.days : null,
    ongoing: daily && i.ongoing === true,
    asNeeded: i.asNeeded === true,
    date: !daily && reader.isDay(i.date) ? i.date : null,
    remind: i.remind === true,
  };
  if (item.remind) {
    if (!times.length) bad(`Choose a time for ${name}, or turn its reminder off`);
    if (daily && !item.days && !item.ongoing) bad(`Say for how many days ${name} is, or turn its reminder off`);
    if (!daily && !item.date) bad(`Choose a day for ${name}, or turn its reminder off`);
  }
  return item;
}

function check(taken) {
  if (!taken || typeof taken !== 'object') return null;
  if (Array.isArray(taken.items) && taken.items.length > 40) bad('That is too many entries for one prescription');
  const seen = new Set();
  const out = {
    items: (Array.isArray(taken.items) ? taken.items : []).map(checkItem),
    conditions: texts(taken.conditions, 'A condition'),
    complaints: texts(taken.complaints, 'A complaint'),
    readings: (Array.isArray(taken.readings) ? taken.readings : []).slice(0, 12)
      .filter((r) => reader.READINGS.includes(r?.name) && !seen.has(r.name) && seen.add(r.name))
      .map((r) => ({ name: r.name, value: text(r.value, 30, 'A reading') })).filter((r) => r.value),
  };
  return out.items.length || out.conditions.length || out.complaints.length || out.readings.length ? out : null;
}

/* ---------------------------------------------------------- reminders */

/**
 * The reminders one entry makes. `tz` is her clock's offset in minutes, as
 * Date.getTimezoneOffset() gives it, so that 8:00 is 8:00 where she is. Each
 * time of day is one repeating reminder when it goes on, or a series that ends
 * with the course. A time that has passed today starts tomorrow.
 */
function schedule(item, { now = Date.now(), tz = -360 } = {}) {
  if (!item.remind) return [];
  const today = new Date(now - tz * 60000).toISOString().slice(0, 10);
  const at = (day, time) => new Date(Date.parse(`${day}T${time}:00Z`) + tz * 60000).toISOString();
  const base = { kind: item.kind, title: item.name, note: item.note || undefined };
  if (!DAILY.has(item.kind)) {
    const due = at(item.date, item.times[0]);
    return Date.parse(due) > now ? [{ ...base, repeat: 'once', times: [due] }] : [];
  }
  return item.times.map((time) => {
    const first = Date.parse(at(today, time)) > now ? today : shift(today, 1);
    if (item.ongoing && (item.every === 1 || item.every === 7)) {
      return { ...base, repeat: item.every === 1 ? 'daily' : 'weekly', times: [at(first, time)] };
    }
    const count = Math.ceil((item.days || reader.MAX_DAYS) / item.every);
    return { ...base, repeat: 'once', times: Array.from({ length: count }, (_, n) => at(shift(first, n * item.every), time)) };
  });
}

/* ------------------------------------------------- readings, conditions */

const number = (s) => { const m = /\d+(?:\.\d+)?/.exec(String(s).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d))); return m ? Number(m[0]) : null; };

/**
 * The measurements that can go with her own, or null. Sugar and haemoglobin
 * stay on the prescription: the paper rarely says whether she was fasting, and
 * there is no place for haemoglobin among the readings.
 */
function vitalsFrom(readings) {
  const out = {};
  for (const { name, value } of readings) {
    if (name === 'bloodPressure') {
      const m = /(\d{2,3})\s*\/\s*(\d{2,3})/.exec(String(value).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)));
      if (m) { out.systolic = Number(m[1]); out.diastolic = Number(m[2]); }
    } else if (name === 'weightKg') out.weight_kg = number(value);
    else if (name === 'temperatureC') { const n = number(value); out.temp_c = n > 60 ? Math.round(((n - 32) / 1.8) * 10) / 10 : n; } else if (name === 'pulse') out.heart_bpm = number(value);
  }
  for (const k of Object.keys(out)) if (out[k] === null) delete out[k];
  return Object.keys(out).length ? out : null;
}

/** { all, added }: her conditions with these, and which of them were not there. */
function conditionsWith(user, names) {
  let all = String(user.conditions || '').trim();
  const added = [];
  for (const name of names) {
    const [hit] = knownNow(name, user);
    if (!hit || hit.private || knownNow(all, user).some((c) => c.id === hit.id)) continue;
    const one = name.replace(/,/g, ' ');
    const next = all && !/^none$/i.test(all) ? `${all}, ${one}` : one;
    if (next.length > 300) continue;
    all = next;
    added.push(one);
  }
  return { all, added };
}

/* ------------------------------------------------------- notification */

const timers = new Map();

/** Once for a batch of papers, a few seconds after the last. It names no medicine: a lock screen is not private. */
function tell({ id: userId, language }, count) {
  const before = timers.get(userId);
  clearTimeout(before?.timer);
  const total = (before?.count || 0) + count;
  const timer = setTimeout(() => {
    timers.delete(userId);
    pushModel.sendToUser(userId, {
      ...(language === 'bn' ? {
        title: 'প্রেসক্রিপশন থেকে নেওয়া হয়েছে',
        body: total ? `${total.toLocaleString('bn-BD')}টি রিমাইন্ডার বসানো হয়েছে। দেখে নিতে চাপ দিন।` : 'এটি আপনার রেকর্ডে আছে। দেখে নিতে চাপ দিন।',
      } : {
        title: 'Taken from your prescription',
        body: total ? `${total} ${total === 1 ? 'reminder was' : 'reminders were'} set. Tap to check them.` : 'It is on your record. Tap to check it.',
      }),
      kind: 'care',
      tag: 'prescription',
      url: '/mother?tab=reminders&prescription=new',
    }).catch((err) => console.error(`  [prescription] notification: ${err.message}`));
  }, 8000);
  timer.unref();
  timers.set(userId, { timer, count: total });
}

const toDTO = (r) => ({
  documentId: String(r.document_id), title: r.title, takenOn: r.taken_on, confirmedAt: r.confirmed_at, reminders: r.reminders, taken: r.taken,
});
const SELECT = 'SELECT p.*, d.title, d.taken_on FROM prescription_readings p JOIN documents d ON d.id = p.document_id';

module.exports = {
  schedule, check, vitalsFrom, conditionsWith,

  /** May a prescription be read for her now? { status, left, waiting }: waiting is what she has not looked at yet. */
  async state(user) {
    const gate = await plans.gate(user, 'prescription');
    let status = user.stage === 'loss' && gate.why !== 'off' ? 'quiet' : gate.why || 'ok';
    let waiting = [];
    try {
      waiting = (await db.sql(`${SELECT} WHERE p.user_id = $1 AND p.seen_at IS NULL AND p.confirmed_at > now() - interval '7 days' ORDER BY p.confirmed_at DESC LIMIT 20`, [user.id])).map(toDTO);
    } catch (err) {
      if (!plans.missing(err)) throw err;
      status = 'off'; // migration 0048 is not there yet
    }
    return { status, left: status === 'ok' ? await plans.left(user.id, 'prescription', gate.plan) : 0, waiting };
  },

  /**
   * { status, reading?, left? }. Any status but 'ok' means she files the paper
   * without a list, as before.
   *   nothing      it is not a prescription, or it cannot be read
   *   too-long     a PDF of too many pages
   *   unavailable  Claude did not answer
   */
  async read(user, { dataUrl, takenOn } = {}) {
    const file = FILE.exec(String(dataUrl || ''));
    if (!file) bad('Send a photo (JPG, PNG, WEBP) or a PDF');
    if (file[2].length > MAX_FILE) return { status: 'too-long' };
    if (user.stage === 'loss') return { status: 'quiet' };
    const gate = await plans.gate(user, 'prescription');
    if (!gate.ok) return { status: gate.why };
    const [who, upcoming] = await Promise.all([identityOf(user.id), reminderModel.all(user.id)]);
    const call = await plans.reserve(user.id, 'prescription');
    if (call.why) return { status: call.why };

    const today = dailyLogModel.todayISO();
    let answer;
    try {
      ({ data: answer } = await plans.spend(call.id, () => claude.ask('complex', {
        system: reader.SYSTEM, input: { today }, files: [{ mime: file[1], data: file[2] }], schema: reader.SCHEMA, who, effort: 'medium',
      })));
    } catch (err) { return { status: claude.reason(err) === 'too-long' ? 'too-long' : 'unavailable' }; }
    const reading = reader.tidy(answer, {
      who,
      today,
      takenOn,
      titles: new Set(upcoming.filter((r) => r.repeat !== 'once' || Date.parse(r.at) > Date.now()).map((r) => r.title.toLowerCase())),
      have: new Set(knownNow(user.conditions, user).map((c) => c.id)),
      pregnant: user.stage === 'pregnant',
      stage: user.stage,
    });
    return { status: reading ? 'ok' : 'nothing', reading, left: await plans.left(user.id, 'prescription', gate.plan) };
  },

  /** { document, reminders } — how many entries of hers now have a reminder. */
  async save(user, body = {}) {
    const taken = check(body.taken);
    const tz = whole(body.tz, -840, 720) ? body.tz : -360;
    const made = taken ? taken.items.map((i) => schedule(i, { tz })) : [];
    const vitals = taken && vitalsFrom(taken.readings);
    if (vitals) {
      try { vitalModel.validateReading(vitals); } catch (err) { bad(`${err.message} Correct it or leave it out.`); }
    }
    const document = await documentModel.create(user.id, {
      kind: 'prescription', title: body.title, note: body.note, dataUrl: body.dataUrl, originalName: body.originalName, takenOn: body.takenOn,
    });
    if (!taken) return { document, reminders: 0 };
    const reminders = made.filter((m) => m.length).length;
    try {
      await db.tx(async (t) => {
        await reminderModel.addAll(t, user.id, made.flat());
        // an old paper's numbers are history, and the readings take two years back at most
        if (vitals && daysBetween(document.takenOn, dailyLogModel.todayISO()) <= 365) {
          const cols = Object.keys(vitals);
          await t.run(
            `INSERT INTO vitals (user_id, date, ${cols.join(', ')}) SELECT $1, $2::date, ${cols.map((_, n) => `$${n + 3}::numeric`).join(', ')}
              WHERE NOT EXISTS (SELECT 1 FROM vitals WHERE user_id = $1 AND date = $2::date AND ${cols.map((c, n) => `${c} = $${n + 3}::numeric`).join(' AND ')})`,
            [user.id, document.takenOn, ...cols.map((c) => vitals[c])],
          );
        }
        const now = await t.one('SELECT stage, conditions FROM users WHERE id = $1 FOR UPDATE', [user.id]);
        const { all, added } = conditionsWith(now, taken.conditions);
        if (added.length) await t.run('UPDATE users SET conditions = $2 WHERE id = $1', [user.id, all]);
        await t.run(
          'INSERT INTO prescription_readings (document_id, user_id, taken, reminders) VALUES ($1, $2, $3, $4)',
          [document.id, user.id, JSON.stringify({ ...taken, addedConditions: added }), reminders],
        );
      });
    } catch (err) {
      await documentModel.remove(document.id, user.id);
      throw err;
    }
    tell(user, reminders);
    return { document, reminders };
  },

  /**
   * Before a paper is deleted: a condition it put on her profile comes off
   * again, unless another of her prescriptions says the same. Her reminders
   * stay; she removes those herself.
   */
  async forget(documentId, userId) {
    let row;
    try { row = await db.one('SELECT taken FROM prescription_readings WHERE document_id = $1 AND user_id = $2', [documentId, userId]); } catch (err) { if (plans.missing(err)) return; throw err; }
    const added = row?.taken.addedConditions || [];
    if (!added.length) return;
    await db.tx(async (t) => {
      const user = await t.one('SELECT stage, conditions FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const others = await t.sql('SELECT taken FROM prescription_readings WHERE user_id = $1 AND document_id <> $2', [userId, documentId]);
      const ids = (names) => names.flatMap((n) => knownNow(n, user).map((c) => c.id));
      const still = new Set(ids(others.flatMap((o) => o.taken.conditions)));
      const off = new Set(added.filter((n) => !ids([n]).some((id) => still.has(id))));
      const left = String(user.conditions || '').split(',').map((c) => c.trim()).filter((c) => c && !off.has(c));
      await t.run('UPDATE users SET conditions = $2 WHERE id = $1', [userId, left.join(', ') || null]);
    });
  },

  /** What was taken from one paper, or null. */
  async of(documentId, userId) {
    const row = await db.one(`${SELECT} WHERE p.document_id = $1 AND p.user_id = $2`, [documentId, userId]);
    return row ? toDTO(row) : null;
  },

  async seen(userId) {
    await db.run('UPDATE prescription_readings SET seen_at = now() WHERE user_id = $1 AND seen_at IS NULL', [userId]);
  },
};
