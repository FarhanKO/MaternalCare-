/**
 * Admin Stats Model — the figures behind the admin page.
 *
 * Every number is counted from the tables when it is asked for. Two rules:
 *
 *   Nobody's health entries come out of here. The admin sees how many days
 *   somebody logged, never what they logged; how many messages, never a word
 *   of one. SOS and urgent warnings are counts without names.
 *
 *   Demo accounts are left out unless asked for (`demo: true`), so a figure
 *   shown to somebody else is about real people.
 *
 * Days and months are Bangladesh's. "Previous" is the same length of time
 * just before, so half a month is compared with half a month.
 */
const db = require('../config/db');
const { PLANS, MONTHLY_BUDGET_USD } = require('../config/plans');
const claude = require('./ai/claudeClient');
const openai = require('./ai/openaiClient');
const infermedica = require('./ai/infermedicaClient');
const mail = require('../config/mail');
const conductModel = require('./conductModel');
const doctorCheckModel = require('./doctorCheckModel');
const feedbackModel = require('./feedbackModel');
const moderationModel = require('./moderationModel');

const DEMO_EMAIL = '@(example\\.com|stage\\.demo|demo\\.maternalcare\\.app)$';
/** SQL that is true for the people being counted. `u` is the users alias. */
const notDemo = (email) => `COALESCE(${email}, '') !~* '${DEMO_EMAIL}'`;
const counted = (u, demo) => (demo ? 'TRUE' : notDemo(`${u}.email`));
/** A moment, as the day it was in Bangladesh. */
const dayOf = (x) => `((${x}) AT TIME ZONE 'Asia/Dhaka')::date`;
const LAST_SEEN = `GREATEST(u.last_login_at,
  (SELECT max(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id),
  (SELECT max(d.day)::timestamp AT TIME ZONE 'Asia/Dhaka' FROM active_days d WHERE d.user_id = u.id))`;
const RUNNING = "s.status = 'active' AND s.ends_at > now()";
const KEPT = "a.status NOT IN ('cancelled', 'declined')";

/* ------------------------------------------------------------- the period */

const RANGES = ['7d', '30d', '90d', '12m'];
const at = (day) => new Date(`${day}T00:00:00Z`);
const iso = (date) => date.toISOString().slice(0, 10);
const plus = (day, n) => iso(new Date(at(day).getTime() + n * 86400000));
const plusMonths = (day, n) => {
  const d = at(day);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), last))));
};
const todayInDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

/** { from, to, prevFrom, prevTo, unit, buckets: [{ start, end }] }, every day included. */
function period(range, today = todayInDhaka()) {
  const key = RANGES.includes(range) ? range : '30d';
  if (key === '12m') {
    const from = plusMonths(`${today.slice(0, 7)}-01`, -11);
    const buckets = Array.from({ length: 12 }, (_, i) => {
      const start = plusMonths(from, i);
      return { start, end: i === 11 ? today : plus(plusMonths(from, i + 1), -1) };
    });
    return {
      range: key, unit: 'month', from, to: today, prevFrom: plusMonths(from, -12), prevTo: plusMonths(today, -12), buckets,
    };
  }
  // thirteen whole weeks for "3 months", so no week is cut short
  const [length, step] = { '7d': [7, 1], '30d': [30, 1], '90d': [91, 7] }[key];
  const from = plus(today, 1 - length);
  return {
    range: key,
    unit: step === 1 ? 'day' : 'week',
    from,
    to: today,
    prevFrom: plus(from, -length),
    prevTo: plus(from, -1),
    buckets: Array.from({ length: length / step }, (_, i) => ({ start: plus(from, i * step), end: plus(from, (i + 1) * step - 1) })),
  };
}

/** Rows of { day, ...numbers } → the sum now, the sum before, and one per bucket. */
function tally(w, rows, field = 'n') {
  const sum = (from, to) => rows.reduce((t, r) => (r.day >= from && r.day <= to ? t + Number(r[field]) : t), 0);
  return { now: sum(w.from, w.to), before: sum(w.prevFrom, w.prevTo), series: w.buckets.map((b) => sum(b.start, b.end)) };
}
const pointsOf = (w, fields) => w.buckets.map((b, i) => ({ start: b.start, end: b.end, ...Object.fromEntries(Object.entries(fields).map(([k, t]) => [k, t.series[i]])) }));
const about = (w) => ({
  range: w.range, unit: w.unit, from: w.from, to: w.to, prevFrom: w.prevFrom, prevTo: w.prevTo,
});
const perDay = (w, sql, more = []) => db.sql(sql, [w.prevFrom, w.to, ...more]);

/** Different mothers active in each bucket, in the whole period, and in the one before. */
async function activeMothers(w, demo) {
  const spans = [...w.buckets, { start: w.from, end: w.to }, { start: w.prevFrom, end: w.prevTo }];
  const rows = await db.sql(
    `SELECT b.i, count(DISTINCT u.id) AS n
       FROM unnest($1::date[], $2::date[]) WITH ORDINALITY AS b(s, e, i)
       LEFT JOIN active_days a ON a.day BETWEEN b.s AND b.e
       LEFT JOIN users u ON u.id = a.user_id AND u.role = 'mother' AND ${counted('u', demo)}
      GROUP BY b.i ORDER BY b.i`,
    [spans.map((s) => s.start), spans.map((s) => s.end)],
  );
  const n = rows.map((r) => r.n);
  return { series: n.slice(0, -2), now: n.at(-2), before: n.at(-1) };
}

const joinedPerDay = (w, demo) => perDay(w,
  `SELECT ${dayOf('u.created_at')} AS day, count(*) FILTER (WHERE u.role = 'mother') AS mothers, count(*) FILTER (WHERE u.role = 'clinician') AS doctors
     FROM users u WHERE u.role <> 'admin' AND ${counted('u', demo)} AND ${dayOf('u.created_at')} BETWEEN $1 AND $2 GROUP BY 1`);

/** Payments whose account is gone stay in: real people paid them. */
const paidPerDay = (w, demo) => perDay(w,
  `SELECT ${dayOf('p.paid_at')} AS day, sum(p.amount_bdt) AS all, count(*) AS payments,
          COALESCE(sum(p.amount_bdt) FILTER (WHERE p.plan = 'care'), 0) AS care,
          COALESCE(sum(p.amount_bdt) FILTER (WHERE p.plan = 'care-plus'), 0) AS plus
     FROM plan_payments p LEFT JOIN users u ON u.id = p.user_id
    WHERE ${counted('u', demo)} AND ${dayOf('p.paid_at')} BETWEEN $1 AND $2 GROUP BY 1`);

const visitsPerDay = (w, demo) => perDay(w,
  `SELECT ${dayOf('a.requested_at')} AS day, count(*) AS n,
          count(*) FILTER (WHERE a.status = 'completed') AS completed,
          count(*) FILTER (WHERE a.status IN ('requested', 'accepted')) AS open,
          count(*) FILTER (WHERE a.status IN ('cancelled', 'declined')) AS lost,
          count(*) FILTER (WHERE a.paid_at IS NOT NULL AND ${KEPT}) AS paid,
          COALESCE(sum(a.fee_bdt) FILTER (WHERE a.paid_at IS NOT NULL AND ${KEPT}), 0) AS fees,
          COALESCE(sum(a.discount_bdt) FILTER (WHERE a.paid_at IS NOT NULL AND ${KEPT}), 0) AS discounts,
          count(*) FILTER (WHERE a.discount_bdt > 0 AND ${KEPT}) AS discounted,
          COALESCE(sum(a.fee_bdt) FILTER (WHERE a.paid_at IS NOT NULL AND NOT (${KEPT})), 0) AS refunds,
          count(*) FILTER (WHERE a.paid_at IS NOT NULL AND NOT (${KEPT})) AS refunded
     FROM appointments a JOIN users u ON u.id = a.user_id
    WHERE ${counted('u', demo)} AND ${dayOf('a.requested_at')} BETWEEN $1 AND $2 GROUP BY 1`);

const accounts = (demo) => db.one(
  `SELECT count(*) FILTER (WHERE u.role = 'mother' AND ${counted('u', demo)}) AS mothers,
          count(*) FILTER (WHERE u.role = 'clinician' AND ${counted('u', demo)}) AS doctors,
          count(*) FILTER (WHERE u.role <> 'admin' AND NOT (${counted('u', false)})) AS demo
     FROM users u WHERE u.deleted_at IS NULL`,
);
const paying = (demo) => db.sql(
  `SELECT s.plan, count(*) AS n FROM subscriptions s JOIN users u ON u.id = s.user_id
    WHERE ${RUNNING} AND u.deleted_at IS NULL AND ${counted('u', demo)} GROUP BY 1`,
);
/** What the running plans are worth in a month, at today's prices. */
const monthly = (rows) => rows.reduce((t, r) => t + r.n * PLANS[r.plan].priceBdt, 0);

const endingSoon = (demo) => db.sql(
  `SELECT s.id, u.id AS user_id, u.name, u.phone, u.email, s.plan, s.ends_at
     FROM subscriptions s JOIN users u ON u.id = s.user_id
    WHERE ${RUNNING} AND s.ends_at <= now() + interval '14 days' AND u.deleted_at IS NULL AND ${counted('u', demo)}
      AND NOT EXISTS (SELECT 1 FROM subscriptions r WHERE r.user_id = u.id AND r.status = 'requested')
    ORDER BY s.ends_at LIMIT 50`,
);

/* -------------------------------------------------------------- work waiting */

/** What is waiting for an admin. Demo accounts count here: they are in the lists too. */
async function waiting() {
  const [n, reported, conduct, feedback] = await Promise.all([
    db.one(
      `SELECT (SELECT count(*) FROM doctors d WHERE ${doctorCheckModel.WAITING}) AS licences,
              (SELECT count(*) FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE s.status = 'requested' AND u.deleted_at IS NULL) AS plans`,
    ),
    moderationModel.openCount(), conductModel.openCount(), feedbackModel.unreadCount(),
  ]);
  return { ...n, reported, conduct, feedback };
}

/* ------------------------------------------------------------ the sections */

async function overview({ range, demo }) {
  const w = period(range);
  const [who, active, joined, paid, visits, plans, ending, sos, feed] = await Promise.all([
    accounts(demo), activeMothers(w, demo), joinedPerDay(w, demo), paidPerDay(w, demo), visitsPerDay(w, demo), paying(demo), endingSoon(demo),
    db.one(`SELECT count(*) AS open FROM sos_alerts x JOIN users u ON u.id = x.user_id WHERE x.status = 'active' AND u.deleted_at IS NULL AND ${counted('u', demo)}`),
    db.sql(
      `SELECT * FROM (
         SELECT u.created_at AS at, 'joined' AS kind, u.name AS who, u.role AS detail FROM users u WHERE u.role <> 'admin' AND u.created_at IS NOT NULL AND ${counted('u', demo)}
         UNION ALL SELECT s.requested_at, 'plan', u.name, s.plan FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE ${counted('u', demo)}
         UNION ALL SELECT p.paid_at, 'payment', u.name, p.amount_bdt::text FROM plan_payments p LEFT JOIN users u ON u.id = p.user_id WHERE ${counted('u', demo)}
         UNION ALL SELECT a.requested_at, 'visit', NULL, d.name FROM appointments a JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = a.user_id WHERE a.requested_at IS NOT NULL AND ${counted('u', demo)}
         UNION ALL SELECT f.created_at, 'feedback', u.name, f.kind FROM feedback f JOIN users u ON u.id = f.user_id WHERE ${counted('u', demo)}
         UNION ALL SELECT x.triggered_at, 'sos', NULL, x.status FROM sos_alerts x JOIN users u ON u.id = x.user_id WHERE ${counted('u', demo)}
         UNION ALL SELECT r.created_at, 'report', NULL, r.reason FROM content_reports r
         UNION ALL SELECT x.requested_at, 'left', NULL, x.reason FROM account_deletions x LEFT JOIN users u ON u.id = x.user_id WHERE ${counted('u', demo)}
       ) e ORDER BY at DESC LIMIT 12`,
    ),
  ]);
  const mothers = tally(w, joined, 'mothers');
  const doctors = tally(w, joined, 'doctors');
  const income = tally(w, paid, 'all');
  const booked = tally(w, visits);
  return {
    ...about(w),
    demoAccounts: who.demo,
    accounts: { mothers: who.mothers, doctors: who.doctors },
    paying: plans.reduce((t, r) => t + r.n, 0),
    endingSoon: ending.length,
    sosOpen: sos.open,
    active: { now: active.now, before: active.before },
    joined: { now: mothers.now, before: mothers.before },
    visits: { now: booked.now, before: booked.before },
    income: { now: income.now, before: income.before },
    points: pointsOf(w, {
      active, mothers, doctors, visits: booked, income,
    }),
    feed,
  };
}

async function revenue({ range, demo }) {
  const w = period(range);
  const [who, paid, visits, plans, ending, methods, byDoctor, asked, ai, payments] = await Promise.all([
    accounts(demo), paidPerDay(w, demo), visitsPerDay(w, demo), paying(demo), endingSoon(demo),
    db.sql(
      `SELECT a.payment_method AS method, count(*) AS visits, sum(a.fee_bdt) AS fees FROM appointments a JOIN users u ON u.id = a.user_id
        WHERE a.paid_at IS NOT NULL AND ${KEPT} AND ${counted('u', demo)} AND ${dayOf('a.requested_at')} BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 3 DESC`, [w.from, w.to],
    ),
    db.sql(
      `SELECT d.id, d.name, count(*) AS visits, sum(a.fee_bdt) AS fees, COALESCE(sum(a.discount_bdt), 0) AS discounts
         FROM appointments a JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = a.user_id
        WHERE a.paid_at IS NOT NULL AND ${KEPT} AND ${counted('u', demo)} AND ${dayOf('a.requested_at')} BETWEEN $1 AND $2
        GROUP BY d.id, d.name ORDER BY fees DESC, d.name LIMIT 100`, [w.from, w.to],
    ),
    db.sql(
      `SELECT s.plan, count(*) AS asked, count(*) FILTER (WHERE s.status IN ('active', 'ended')) AS started, count(*) FILTER (WHERE s.status = 'declined') AS declined
         FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE ${counted('u', demo)} AND ${dayOf('s.requested_at')} BETWEEN $1 AND $2 GROUP BY 1`, [w.from, w.to],
    ),
    // the bill is the bill, whoever ran it up: demo accounts are not left out
    perDay(w, `SELECT ${dayOf('created_at')} AS day, sum(cost_usd)::float8 AS usd FROM ai_usage WHERE ${dayOf('created_at')} BETWEEN $1 AND $2 GROUP BY 1`),
    db.sql(
      `SELECT p.id, p.paid_at, p.plan, p.months, p.amount_bdt, p.note, u.name, b.name AS recorded_by
         FROM plan_payments p LEFT JOIN users u ON u.id = p.user_id LEFT JOIN users b ON b.id = p.recorded_by
        WHERE ${counted('u', demo)} AND ${dayOf('p.paid_at')} BETWEEN $1 AND $2 ORDER BY p.paid_at DESC, p.id DESC LIMIT 500`, [w.from, w.to],
    ),
  ]);
  const care = tally(w, paid, 'care');
  const plusPlan = tally(w, paid, 'plus');
  const income = tally(w, paid, 'all');
  const fees = tally(w, visits, 'fees');
  const pair = (t) => ({ now: t.now, before: t.before });
  const count = plans.reduce((t, r) => t + r.n, 0);
  return {
    ...about(w),
    demoAccounts: who.demo,
    income: pair(income),
    payments: pair(tally(w, paid, 'payments')),
    fees: pair(fees),
    paidVisits: pair(tally(w, visits, 'paid')),
    discounts: { ...pair(tally(w, visits, 'discounts')), visits: tally(w, visits, 'discounted').now },
    refunds: { bdt: tally(w, visits, 'refunds').now, visits: tally(w, visits, 'refunded').now },
    aiUsd: pair(tally(w, ai, 'usd')),
    monthlyBdt: monthly(plans),
    paying: { care: plans.find((r) => r.plan === 'care')?.n ?? 0, plus: plans.find((r) => r.plan === 'care-plus')?.n ?? 0, share: who.mothers ? count / who.mothers : 0 },
    points: pointsOf(w, { care, plus: plusPlan, fees }),
    methods,
    byDoctor: byDoctor.map((r) => ({ ...r, id: String(r.id) })),
    asked,
    ending: ending.map((r) => ({
      id: String(r.id), userId: String(r.user_id), name: r.name, phone: r.phone, email: r.email, plan: r.plan, endsAt: r.ends_at,
    })),
    list: payments.map((p) => ({
      id: String(p.id), paidAt: p.paid_at, plan: p.plan, months: p.months, amountBdt: p.amount_bdt, note: p.note, name: p.name, recordedBy: p.recorded_by,
    })),
  };
}

/** One row for each thing a mother did. Only who and which day: never what it said. */
const EVENTS = `
  SELECT 'log' AS f, user_id, date AS day FROM daily_logs
  UNION ALL SELECT 'readings', user_id, date FROM vitals
  UNION ALL SELECT 'symptoms', user_id, date FROM symptom_days
  UNION ALL SELECT 'child', c.user_id, l.date FROM child_logs l JOIN children c ON c.id = l.child_id
  UNION ALL SELECT 'chat', user_id, ${dayOf('sent_at')} FROM messages WHERE sender = 'mother'
  UNION ALL SELECT 'community', user_id, ${dayOf('created_at')} FROM posts
  UNION ALL SELECT 'community', user_id, ${dayOf('created_at')} FROM post_comments
  UNION ALL SELECT 'community', user_id, ${dayOf('created_at')} FROM post_hearts
  UNION ALL SELECT 'documents', user_id, ${dayOf('uploaded_at')} FROM documents WHERE uploaded_by = 'mother'
  UNION ALL SELECT 'visits', user_id, ${dayOf('requested_at')} FROM appointments
  UNION ALL SELECT 'calls', mother_id, ${dayOf('created_at')} FROM video_calls WHERE answered_at IS NOT NULL
  UNION ALL SELECT 'ai', user_id, ${dayOf('created_at')} FROM ai_usage WHERE outcome = 'ok' AND kind IN ('everyday', 'vaccine', 'exercise', 'prescription', 'report')
  UNION ALL SELECT 'companion', user_id, ${dayOf('created_at')} FROM companion_messages WHERE who = 'her'`;
const LOGGED = ['daily_logs', 'vitals', 'symptom_days'].map((t) => `EXISTS (SELECT 1 FROM ${t} x WHERE x.user_id = u.id)`)
  .concat('EXISTS (SELECT 1 FROM child_logs x JOIN children c ON c.id = x.child_id WHERE c.user_id = u.id)').join(' OR ');
const WEEKS = [1, 2, 4, 8, 12];

async function behaviour({ range, demo }) {
  const w = period(range);
  const mother = `u.role = 'mother' AND u.deleted_at IS NULL AND ${counted('u', demo)}`;
  const [who, active, now, features, weekdays, via, days, steps, groups, cohorts, reasons, words] = await Promise.all([
    accounts(demo), activeMothers(w, demo),
    db.one(
      `SELECT count(DISTINCT a.user_id) FILTER (WHERE a.day = $1::date) AS today,
              count(DISTINCT a.user_id) FILTER (WHERE a.day > $1::date - 7) AS week,
              count(DISTINCT a.user_id) AS month
         FROM active_days a JOIN users u ON u.id = a.user_id WHERE ${mother} AND a.day > $1::date - 30 AND a.day <= $1::date`, [w.to],
    ),
    db.sql(
      `SELECT e.f AS feature,
              count(*) FILTER (WHERE e.day >= $1) AS times, count(DISTINCT e.user_id) FILTER (WHERE e.day >= $1) AS people,
              count(DISTINCT e.user_id) FILTER (WHERE e.day <= $4) AS people_before
         FROM (${EVENTS}) e JOIN users u ON u.id = e.user_id
        WHERE u.role = 'mother' AND ${counted('u', demo)} AND e.day BETWEEN $3 AND $2 GROUP BY 1`, [w.from, w.to, w.prevFrom, w.prevTo],
    ),
    db.sql(
      `SELECT extract(isodow FROM a.day)::int AS dow, count(DISTINCT (a.user_id, a.day)) AS n FROM active_days a JOIN users u ON u.id = a.user_id
        WHERE u.role = 'mother' AND ${counted('u', demo)} AND a.day BETWEEN $1 AND $2 GROUP BY 1`, [w.from, w.to],
    ),
    db.sql(
      `SELECT a.via AS key, count(DISTINCT a.user_id) AS n FROM active_days a JOIN users u ON u.id = a.user_id
        WHERE u.role = 'mother' AND ${counted('u', demo)} AND a.via <> 'earlier' AND a.day BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 2 DESC`, [w.from, w.to],
    ),
    db.one(
      `SELECT count(DISTINCT (a.user_id, a.day)) AS days FROM active_days a JOIN users u ON u.id = a.user_id
        WHERE u.role = 'mother' AND ${counted('u', demo)} AND a.day BETWEEN $1 AND $2`, [w.from, w.to],
    ),
    db.one(
      `SELECT count(*) AS joined, count(*) FILTER (WHERE ${LOGGED}) AS logged,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM appointments x WHERE x.user_id = u.id)) AS booked,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM emergency_contacts x WHERE x.user_id = u.id AND x.app_linked)) AS guardian,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM plan_payments x WHERE x.user_id = u.id)) AS paid,
              count(*) FILTER (WHERE COALESCE(${LAST_SEEN}, u.created_at, 'epoch') < now() - interval '14 days') AS quiet
         FROM users u WHERE ${mother}`,
    ),
    db.one(
      `SELECT (SELECT json_object_agg(k, n) FROM (SELECT COALESCE(u.stage, 'general') AS k, count(*) AS n FROM users u WHERE ${mother} GROUP BY 1) x) AS stage,
              (SELECT json_object_agg(k, n) FROM (SELECT COALESCE(u.language, 'en') AS k, count(*) AS n FROM users u WHERE ${mother} GROUP BY 1) x) AS language,
              (SELECT json_object_agg(k, n) FROM (SELECT CASE WHEN y IS NULL THEN 'unknown' WHEN y < 25 THEN 'under25' WHEN y < 30 THEN '25to29' WHEN y < 35 THEN '30to34' WHEN y < 40 THEN '35to39' ELSE '40up' END AS k, count(*) AS n
                 FROM (SELECT COALESCE(extract(year FROM age(u.dob))::int, u.age) AS y FROM users u WHERE ${mother}) a GROUP BY 1) x) AS age`,
    ),
    db.sql(
      `SELECT to_char(j, 'YYYY-MM') AS month, count(*) AS size,
              ${WEEKS.map((k) => `count(*) FILTER (WHERE $1::date >= j + ${7 * k}) AS of_${k},
              count(*) FILTER (WHERE $1::date >= j + ${7 * k} AND EXISTS (SELECT 1 FROM active_days a WHERE a.user_id = id AND a.day > j + ${7 * (k - 1)} AND a.day <= j + ${7 * k})) AS on_${k}`).join(',\n')}
         FROM (SELECT u.id, ${dayOf('u.created_at')} AS j FROM users u WHERE ${mother} AND u.created_at IS NOT NULL) x
        WHERE j >= date_trunc('month', $1::date) - interval '5 months' GROUP BY 1 ORDER BY 1 DESC`, [w.to],
    ),
    db.sql(
      `SELECT x.reason AS key, count(*) AS n FROM account_deletions x LEFT JOIN users u ON u.id = x.user_id
        WHERE ${counted('u', demo)} AND ${dayOf('x.requested_at')} BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 2 DESC`, [w.from, w.to],
    ),
    db.sql(
      `SELECT x.feedback AS text, x.requested_at AS at FROM account_deletions x LEFT JOIN users u ON u.id = x.user_id
        WHERE x.feedback IS NOT NULL AND ${counted('u', demo)} AND ${dayOf('x.requested_at')} BETWEEN $1 AND $2 ORDER BY 2 DESC LIMIT 10`, [w.from, w.to],
    ),
  ]);
  const length = Math.round((at(w.to) - at(w.from)) / 86400000) + 1;
  const thatMany = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < length; i += 1) thatMany[(at(plus(w.from, i)).getUTCDay() + 6) % 7] += 1;
  const list = (o) => Object.entries(o ?? {}).map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n);
  return {
    ...about(w),
    demoAccounts: who.demo,
    today: now.today,
    week: now.week,
    month: now.month,
    active: { now: active.now, before: active.before },
    daysEach: active.now ? days.days / active.now : 0,
    points: pointsOf(w, { active }),
    features: features.map((f) => ({
      key: f.feature, times: f.times, people: f.people, before: f.people_before,
    })).filter((f) => f.people || f.before).sort((a, b) => b.people - a.people || b.times - a.times),
    // the average number of mothers on that day of the week
    weekdays: thatMany.map((n, i) => ({ dow: i + 1, average: n ? (weekdays.find((r) => r.dow === i + 1)?.n ?? 0) / n : 0 })),
    steps,
    via,
    stage: list(groups.stage),
    language: list(groups.language),
    age: list(groups.age),
    weeks: WEEKS,
    cohorts: cohorts.map((c) => ({ month: c.month, size: c.size, weeks: WEEKS.map((k) => (c[`of_${k}`] ? { of: c[`of_${k}`], came: c[`on_${k}`] } : null)) })),
    left: { reasons, words },
  };
}

async function visits({ range, demo }) {
  const w = period(range);
  const [who, booked, answer, calls, reasons, doctors, sos, reached, warnings] = await Promise.all([
    accounts(demo), visitsPerDay(w, demo),
    // paid bookings are confirmed at once, so only requests have an answer time
    db.one(
      `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM a.responded_at - a.requested_at) / 3600)::float8 AS hours, count(*) AS n
         FROM appointments a JOIN users u ON u.id = a.user_id
        WHERE a.paid_at IS NULL AND a.responded_at IS NOT NULL AND ${counted('u', demo)} AND ${dayOf('a.requested_at')} BETWEEN $1 AND $2`, [w.from, w.to],
    ),
    db.one(
      `SELECT count(*) AS all, count(*) FILTER (WHERE c.answered_at IS NOT NULL) AS answered,
              (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.ended_at - c.answered_at) / 60) FILTER (WHERE c.answered_at IS NOT NULL AND c.ended_at IS NOT NULL))::float8 AS minutes
         FROM video_calls c JOIN users u ON u.id = c.mother_id WHERE ${counted('u', demo)} AND ${dayOf('c.created_at')} BETWEEN $1 AND $2`, [w.from, w.to],
    ),
    db.sql(
      `SELECT COALESCE(a.cancelled_by, 'mother') AS by, COALESCE(a.cancel_reason, 'none') AS key, count(*) AS n FROM appointments a JOIN users u ON u.id = a.user_id
        WHERE a.status = 'cancelled' AND ${counted('u', demo)} AND ${dayOf('a.requested_at')} BETWEEN $1 AND $2 GROUP BY 1, 2 ORDER BY 3 DESC`, [w.from, w.to],
    ),
    db.sql(
      `SELECT d.id, d.name, d.specialty, d.verified_at IS NOT NULL AS verified,
              count(a.id) AS booked, count(a.id) FILTER (WHERE a.status = 'completed') AS completed, count(a.id) FILTER (WHERE a.status IN ('cancelled', 'declined')) AS lost,
              (SELECT count(*) FROM appointments q WHERE q.doctor_id = d.id AND q.status = 'requested') AS waiting,
              avg(extract(epoch FROM a.responded_at - a.requested_at) / 3600) FILTER (WHERE a.paid_at IS NULL AND a.responded_at IS NOT NULL)::float8 AS hours,
              COALESCE(sum(a.fee_bdt) FILTER (WHERE a.paid_at IS NOT NULL AND ${KEPT}), 0) AS fees,
              (SELECT avg(r.stars)::float8 FROM conduct_ratings r WHERE r.doctor_id = d.id AND r.author = 'mother') AS stars
         FROM doctors d LEFT JOIN (SELECT a.* FROM appointments a JOIN users u ON u.id = a.user_id WHERE ${counted('u', demo)} AND ${dayOf('a.requested_at')} BETWEEN $1 AND $2) a ON a.doctor_id = d.id
         LEFT JOIN users du ON du.id = d.user_id
        GROUP BY d.id, du.email
       -- a demo doctor still shows where counted mothers booked with them
       HAVING ${demo ? 'TRUE' : `(${notDemo('COALESCE(du.email, d.email)')} OR count(a.id) > 0)`} ORDER BY count(a.id) DESC, d.name LIMIT 200`, [w.from, w.to],
    ),
    db.one(
      `SELECT count(*) AS raised, count(*) FILTER (WHERE x.status = 'safe') AS safe, count(*) FILTER (WHERE x.status = 'cancelled') AS cancelled,
              (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM x.closed_at - x.triggered_at) / 60) FILTER (WHERE x.closed_at IS NOT NULL))::float8 AS minutes,
              (SELECT count(*) FROM sos_alerts y JOIN users u ON u.id = y.user_id WHERE y.status = 'active' AND u.deleted_at IS NULL AND ${counted('u', demo)}) AS open
         FROM sos_alerts x JOIN users u ON u.id = x.user_id WHERE ${counted('u', demo)} AND ${dayOf('x.triggered_at')} BETWEEN $1 AND $2`, [w.from, w.to],
    ),
    db.one(
      `SELECT count(*) FILTER (WHERE r.got) AS reached, count(*) AS of FROM (
         SELECT x.id, bool_or(n.state IN ('alerted', 'acknowledged')) AS got FROM sos_alerts x JOIN users u ON u.id = x.user_id LEFT JOIN sos_notifications n ON n.alert_id = x.id
          WHERE ${counted('u', demo)} AND ${dayOf('x.triggered_at')} BETWEEN $1 AND $2 GROUP BY x.id) r`, [w.from, w.to],
    ),
    db.one(
      `SELECT count(*) FILTER (WHERE c.level = 'emergency') AS emergency, count(*) FILTER (WHERE c.level = 'today') AS today, count(DISTINCT c.user_id) AS people
         FROM care_alerts c JOIN users u ON u.id = c.user_id WHERE ${counted('u', demo)} AND c.day BETWEEN $1 AND $2`, [w.from, w.to],
    ),
  ]);
  const t = Object.fromEntries(['n', 'completed', 'open', 'lost'].map((k) => [k, tally(w, booked, k)]));
  return {
    ...about(w),
    demoAccounts: who.demo,
    booked: { now: t.n.now, before: t.n.before },
    completed: t.completed.now,
    open: t.open.now,
    lost: { now: t.lost.now, before: t.lost.before },
    answer,
    calls,
    points: pointsOf(w, { completed: t.completed, open: t.open, lost: t.lost }),
    reasons,
    doctors: doctors.map((d) => ({ ...d, id: String(d.id) })),
    sos: { ...sos, reached: reached.reached },
    warnings,
  };
}

async function system({ range }) {
  const w = period(range);
  const [spend, kinds, errors, size, purge, done] = await Promise.all([
    db.one(`SELECT COALESCE(sum(cost_usd), 0)::float8 AS usd FROM ai_usage WHERE created_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Dhaka') AT TIME ZONE 'Asia/Dhaka')`),
    db.sql(
      `SELECT kind, count(*) FILTER (WHERE outcome = 'ok') AS ok, count(*) FILTER (WHERE outcome = 'failed') AS failed, sum(cost_usd)::float8 AS usd, (avg(ms) FILTER (WHERE outcome = 'ok'))::float8 AS ms
         FROM ai_usage WHERE ${dayOf('created_at')} BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 4 DESC`, [w.from, w.to],
    ),
    db.sql(
      `SELECT kind, error, count(*) AS n, max(created_at) AS last FROM ai_usage WHERE outcome = 'failed' AND ${dayOf('created_at')} BETWEEN $1 AND $2 GROUP BY 1, 2 ORDER BY 4 DESC LIMIT 8`, [w.from, w.to],
    ),
    db.one('SELECT pg_database_size(current_database())::float8 AS bytes'),
    db.one('SELECT count(*) AS n, min(purge_after) AS next FROM users WHERE deleted_at IS NOT NULL'),
    db.sql(
      `SELECT e.at, e.what, e.about, a.name AS admin FROM (
         SELECT COALESCE(verified_at, rejected_at) AS at, CASE WHEN verified_at IS NULL THEN 'rejected' ELSE 'verified' END AS what, name AS about, verified_by AS who FROM doctors WHERE verified_by IS NOT NULL
         UNION ALL SELECT c.at, c.what, d.name || ' (' || c.detail || ')', c.admin_id FROM doctor_checks c JOIN doctors d ON d.id = c.doctor_id WHERE c.admin_id IS NOT NULL AND c.what NOT IN ('verified', 'rejected')
         UNION ALL SELECT p.paid_at, 'payment', u.name, p.recorded_by FROM plan_payments p LEFT JOIN users u ON u.id = p.user_id
         UNION ALL SELECT s.decided_at, s.status, u.name, s.decided_by FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE s.decided_at IS NOT NULL AND s.status IN ('declined', 'ended')
         UNION ALL SELECT r.reviewed_at, 'report', r.state, r.reviewed_by_admin FROM content_reports r WHERE r.reviewed_by_admin IS NOT NULL
         UNION ALL SELECT c.reviewed_at, 'conduct', NULL, c.reviewed_by FROM conduct_ratings c WHERE c.reviewed_by IS NOT NULL
         UNION ALL SELECT u.suspended_at, CASE u.role WHEN 'admin' THEN 'admin-removed' ELSE 'suspended' END, u.name, u.suspended_by FROM users u WHERE u.suspended_at IS NOT NULL
         UNION ALL SELECT i.created_at, 'admin-invited', i.email, i.invited_by FROM admin_invites i
         UNION ALL SELECT i.used_at, 'admin-joined', b.name, i.user_id FROM admin_invites i LEFT JOIN users b ON b.id = i.invited_by WHERE i.used_at IS NOT NULL
       ) e LEFT JOIN users a ON a.id = e.who WHERE e.at IS NOT NULL ORDER BY e.at DESC LIMIT 20`,
    ),
  ]);
  return {
    ...about(w),
    services: {
      email: mail.configured(), ai: claude.available(), companion: openai.available(), triage: infermedica.available(), payments: false,
    },
    ai: {
      spentUsd: spend.usd, budgetUsd: MONTHLY_BUDGET_USD, kinds, errors,
    },
    databaseBytes: size.bytes,
    leaving: { count: purge.n, next: purge.next },
    decisions: done,
  };
}

module.exports = {
  RANGES, period, tally, counted, dayOf, LAST_SEEN, RUNNING, overview, revenue, behaviour, visits, system, waiting,
};
