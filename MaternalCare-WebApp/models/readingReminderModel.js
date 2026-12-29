/**
 * "Good to update": telling a mother which readings are due, on the website.
 *
 * What is due, and how often, is in clinical/cadence.mjs. The bell on her page
 * says it while she is there; this says it once in the evening when she is not.
 * The Android app is left out: it sets the same reminders as alarms of its own
 * (frontend/src/lib/panels.ts), which need no network.
 *
 * The words name a kind of reading and never a number.
 */
const db = require('../config/db');
const clinical = require('../clinical/index.mjs');
const childModel = require('./childModel');
const pregnancyModel = require('./pregnancyModel');
const pushModel = require('./pushModel');
const riskModel = require('./riskModel');
const vitalModel = require('./vitalModel');

/** In Dhaka: late enough that the day's water and sleep can be answered, and not at night. */
const EVENING = { from: 19, to: 21 };
const EVERY_MS = 10 * 60 * 1000;

const inDhaka = (at, options) => at.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', ...options });
const hourOf = (at) => Number(inDhaka(at, { hour: '2-digit', hour12: false })) % 24;
const dayOf = (at) => at.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
/** Before migration 0057 there is no table, and nothing is sent. */
const notYet = (err) => (err.code ?? err.cause?.code) === '42P01';

/** The last day each thing was logged. */
const lastLogged = (userId, childId) => db.one(
  `SELECT v.*, l.*, c.* FROM
     (SELECT max(date) FILTER (WHERE systolic IS NOT NULL)::text AS bp, max(date) FILTER (WHERE weight_kg IS NOT NULL)::text AS weight,
             max(date) FILTER (WHERE sugar IS NOT NULL)::text AS sugar FROM vitals WHERE user_id = $1) v,
     (SELECT max(date) FILTER (WHERE water_litres IS NOT NULL)::text AS water, max(date) FILTER (WHERE sleep_hours IS NOT NULL)::text AS sleep,
             max(date) FILTER (WHERE mood IS NOT NULL)::text AS mood, max(date) FILTER (WHERE kicks IS NOT NULL)::text AS kicks
        FROM daily_logs WHERE user_id = $1) l,
     (SELECT max(date) FILTER (WHERE feeds IS NOT NULL)::text AS feeds, max(date) FILTER (WHERE wet_nappies IS NOT NULL)::text AS "wetNappies"
        FROM child_logs WHERE child_id = $2) c`,
  [userId, childId],
);

module.exports = {
  /** What she would be told on `day`: {title, body}, or null. */
  async textFor(user, day) {
    const [pregnancy, child, vitals, sinceBirth] = await Promise.all([
      pregnancyModel.ongoing(user), childModel.forUser(user.id), vitalModel.current(user.id), riskModel.postpartumDays(user.id),
    ]);
    const last = await lastLogged(user.id, child?.id ?? null);
    const cadence = clinical.cadenceFor(
      riskModel.inputFor(user, { week: pregnancy?.week ?? null, vitals, sinceBirth, today: day }),
      { childMonths: child?.ageMonths ?? null },
    );
    const due = clinical.remindOn(cadence, last, day, user.created_at ?? null);
    return clinical.reminderText(due, user.language === 'bn' ? 'bn' : 'en');
  },

  /** One pass. Answers how many were told. */
  async remind(at = new Date()) {
    const hour = hourOf(at);
    if (hour < EVENING.from || hour >= EVENING.to) return 0;
    const today = dayOf(at);
    const waiting = await db.sql(
      `SELECT u.* FROM users u LEFT JOIN reading_reminders r ON r.user_id = u.id
        WHERE u.role = 'mother' AND u.stage IS DISTINCT FROM 'loss' AND u.deleted_at IS NULL AND u.suspended_at IS NULL
          AND (r.sent_on IS NULL OR r.sent_on < $1::date)
          AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u.id)`, [today],
    );
    let told = 0;
    for (const user of waiting) {
      // claimed before it is sent, so two servers cannot both send it
      const claimed = await db.run(
        `INSERT INTO reading_reminders (user_id, sent_on) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET sent_on = EXCLUDED.sent_on WHERE reading_reminders.sent_on < EXCLUDED.sent_on`, [user.id, today],
      );
      if (!claimed) continue;
      try {
        const text = await this.textFor(user, today);
        if (!text) continue;
        await pushModel.sendToUser(user.id, { ...text, kind: 'readings', tag: 'readings', url: '/mother?log=today' }, { app: false });
        told += 1;
      } catch (err) {
        console.error(`  [readings] #${user.id}: ${err.message}`);
      }
    }
    return told;
  },

  start() {
    const pass = () => this.remind()
      .then((n) => { if (n) console.log(`  [readings] ${n} mother(s) reminded`); })
      .catch((err) => { if (!notYet(err)) console.error(`  [readings] ${err.message}`); });
    pass();
    const timer = setInterval(pass, EVERY_MS);
    timer.unref();
    return timer;
  },
};
