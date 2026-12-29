/**
 * Timeline Model — one patient's whole record, day by day, for the clinician
 * looking after her.
 *
 * It reads what the other models already store and groups it by the day it
 * happened. Pages are counted in days that have something on them, not in
 * calendar days, so a quiet month does not come back as an empty page.
 *
 * What belongs to one clinician stays with them: calls and photographs from a
 * conversation are only those between her and the clinician asking.
 */
const db = require('../config/db');
const documentModel = require('./documentModel');
const { outside } = require('./vitalModel');

const PAGE_DAYS = 14;
const DAY = 86400000;

/** The day a moment fell on, where the clinician is: $4 is their time zone. */
const on = (column) => `(${column} AT TIME ZONE $4)::date`;

/*
 * Every source, as rows with a `date`. $1 her id, $2 the clinician's doctors
 * id, $3 the clinician's user id, $4 the time zone.
 */
const SOURCES = {
  symptoms: `
    SELECT s.date, s.name, s.intensity, s.day_number, c.name AS child
      FROM symptom_days s LEFT JOIN children c ON c.id = s.child_id
     WHERE s.user_id = $1`,
  readings: `
    SELECT date, systolic, diastolic, sugar, weight_kg, temp_c, fetal_bpm, heart_bpm
      FROM vitals WHERE user_id = $1`,
  logs: `
    SELECT date, mood, kicks, water_litres, sleep_hours
      FROM daily_logs WHERE user_id = $1`,
  childLogs: `
    SELECT l.date, l.feeds, l.wet_nappies, l.sleep_hours, l.temp_c, l.mood, l.note, c.name AS child
      FROM child_logs l JOIN children c ON c.id = l.child_id WHERE c.user_id = $1`,
  growth: `
    SELECT g.date, g.weight_kg, g.height_cm, g.head_cm, c.name AS child
      FROM growth_records g JOIN children c ON c.id = g.child_id WHERE c.user_id = $1`,
  milestones: `
    SELECT m.achieved_on AS date, m.title, c.name AS child
      FROM milestones m JOIN children c ON c.id = m.child_id
     WHERE c.user_id = $1 AND m.achieved AND m.achieved_on IS NOT NULL`,
  files: `
    SELECT taken_on AS date, id FROM documents WHERE user_id = $1 AND kind <> 'note'`,
  photos: `
    SELECT ${on('sent_at')} AS date, id, sender, body, file_name, sent_at
      FROM messages WHERE user_id = $1 AND doctor_id = $2 AND file_name IS NOT NULL`,
  visits: `
    SELECT a.date, a.id, a.time, a.reason, a.status, a.note, d.name AS doctor
      FROM appointments a JOIN doctors d ON d.id = a.doctor_id
     WHERE a.user_id = $1 AND a.status IN ('accepted', 'completed', 'cancelled')`,
  calls: `
    SELECT ${on('c.created_at')} AS date, c.id, c.kind, c.status, c.created_at,
           round(extract(epoch FROM c.ended_at - c.answered_at))::int AS seconds,
           NULLIF(n.summary, '') AS summary
      FROM video_calls c
      LEFT JOIN video_call_notes n ON n.call_id = c.id AND n.user_id = $3
     WHERE c.mother_id = $1 AND c.doctor_id = $2 AND c.status <> 'ringing'`,
  care: `
    SELECT ${on('due_at')} AS date, id, kind, title, note, repeat, assigned_by, due_at
      FROM reminders WHERE user_id = $1 AND assigned_by IS NOT NULL`,
  vaccines: `
    SELECT v.completed_on AS date, v.name, v.dose, c.name AS child
      FROM vaccinations v LEFT JOIN children c ON c.id = v.child_id
     WHERE v.user_id = $1 AND v.status = 'done' AND v.completed_on IS NOT NULL`,
  sos: `
    SELECT ${on('triggered_at')} AS date, triggered_at, status
      FROM sos_alerts WHERE user_id = $1`,
};

/** What each filter on the screen reads. */
const SHOW = {
  all: Object.keys(SOURCES),
  symptoms: ['symptoms'],
  files: ['files', 'photos'],
  readings: ['readings', 'logs', 'childLogs', 'growth'],
  care: ['visits', 'calls', 'care', 'vaccines', 'milestones', 'sos'],
};

/**
 * Every query is given all four values. Postgres refuses a parameter it
 * cannot type, so one that a source does not use is mentioned here.
 */
const PARAMS = 'WITH given AS (SELECT $1::int AS a, $2::int AS b, $3::int AS c, $4::text AS d)';

const CLEAN = {
  symptoms: (r) => ({ name: r.name, intensity: r.intensity, dayNumber: r.day_number, child: r.child }),
  readings: (r, stage) => ({
    systolic: r.systolic, diastolic: r.diastolic, sugar: r.sugar, weightKg: r.weight_kg,
    tempC: r.temp_c, fetalBpm: r.fetal_bpm, heartBpm: r.heart_bpm,
    /** the measurements outside their safe range, by column */
    outside: outside(r, stage),
  }),
  logs: (r) => ({ mood: r.mood, kicks: r.kicks, waterLitres: r.water_litres, sleepHours: r.sleep_hours }),
  childLogs: (r) => ({
    child: r.child, feeds: r.feeds, wetNappies: r.wet_nappies, sleepHours: r.sleep_hours,
    tempC: r.temp_c, mood: r.mood, note: r.note,
  }),
  growth: (r) => ({ child: r.child, weightKg: r.weight_kg, heightCm: r.height_cm, headCm: r.head_cm }),
  milestones: (r) => ({ child: r.child, title: r.title }),
  photos: (r) => ({
    id: String(r.id), url: `/api/messages/attachments/${r.file_name}`, from: r.sender, caption: r.body || '', at: r.sent_at,
  }),
  visits: (r) => ({
    id: String(r.id), time: r.time, reason: r.reason || '', status: r.status, note: r.note || '', doctor: r.doctor,
  }),
  calls: (r) => ({
    id: String(r.id), kind: r.kind, status: r.status, at: r.created_at, seconds: r.seconds, summary: r.summary,
  }),
  care: (r) => ({
    id: String(r.id), kind: r.kind, title: r.title, note: r.note || '', repeat: r.repeat, by: r.assigned_by, at: r.due_at,
  }),
  vaccines: (r) => ({ name: r.name, dose: r.dose || '', child: r.child }),
  sos: (r) => ({ at: r.triggered_at, status: r.status }),
};

const zone = (tz) => {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'UTC' }).resolvedOptions().timeZone;
  } catch { return 'UTC'; }
};

const nextDay = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) + DAY).toISOString().slice(0, 10);

/** Pregnancy week on a day, or null outside of one. */
const weekOn = (pregnancies, date) => {
  for (const { lmp, ended_on: ended } of pregnancies) {
    const week = Math.floor((Date.parse(date) - Date.parse(lmp)) / (7 * DAY));
    // the week of the birth is still a week of the pregnancy, the one after is not
    if (week >= 0 && week <= 42 && !(ended && date > ended)) return week;
  }
  return null;
};
/** Hers now and the ones before it, newest first: an old day keeps the week it was. */
const pregnanciesOf = (userId) => db.sql(
  `SELECT lmp, ended_on FROM pregnancies WHERE user_id = $1
    UNION ALL SELECT lmp, ended_on FROM past_pregnancies WHERE user_id = $1 ORDER BY lmp DESC`, [userId],
).catch((err) => {
  if (!['42P01', '42703'].includes(err.code)) throw err;
  return db.sql('SELECT lmp FROM pregnancies WHERE user_id = $1', [userId]);
});

module.exports = {
  SHOW,

  /**
   * One page of days, newest first. `before` is the day to continue from (the
   * `next` of the page before); without it the page starts today.
   */
  async forPatient(userId, doctor, { before, show = 'all', tz } = {}) {
    const keys = Object.hasOwn(SHOW, show) ? SHOW[show] : SHOW.all;
    const timeZone = zone(tz);
    const args = [userId, doctor.id, doctor.userId, timeZone];
    const today = new Date().toLocaleDateString('en-CA', { timeZone });
    const until = /^\d{4}-\d{2}-\d{2}$/.test(before || '') ? before : nextDay(today);

    const found = await db.sql(
      `${PARAMS}
       SELECT DISTINCT date FROM (${keys.map((k) => `SELECT date FROM (${SOURCES[k]}) AS ${k}`).join(' UNION ALL ')}) AS every
        WHERE date < $5::date ORDER BY date DESC LIMIT ${PAGE_DAYS + 1}`,
      [...args, until],
    );
    const dates = found.slice(0, PAGE_DAYS).map((r) => r.date);
    if (!dates.length) return { days: [], next: null };
    const from = dates[dates.length - 1];

    const [her, pregnancies, documents, ...rows] = await Promise.all([
      db.one('SELECT stage FROM users WHERE id = $1', [userId]),
      pregnanciesOf(userId),
      keys.includes('files') ? documentModel.forUser(userId) : [],
      ...keys.filter((k) => k !== 'files').map((k) => db.sql(
        `${PARAMS} SELECT * FROM (${SOURCES[k]}) AS ${k} WHERE date >= $5::date AND date < $6::date`,
        [...args, from, until],
      )),
    ]);

    const days = new Map(dates.map((date) => [date, { date, week: weekOn(pregnancies, date) }]));
    const add = (date, key, item) => {
      const day = days.get(date);
      if (day) (day[key] ??= []).push(item);
    };
    keys.filter((k) => k !== 'files').forEach((k, i) => {
      for (const r of rows[i]) add(r.date, k, CLEAN[k](r, her?.stage || 'pregnant'));
    });
    for (const d of documents) add(d.takenOn, 'files', d);

    return { days: [...days.values()], next: found.length > PAGE_DAYS ? from : null };
  },

  /** The figures beside the roadmap: how much there is, and how it has gone. */
  async overview(userId, doctor, { tz } = {}) {
    const args = [userId, doctor.id, doctor.userId, zone(tz)];
    const [counts, symptoms, readings] = await Promise.all([
      db.one(
        `${PARAMS}
         SELECT (SELECT min(date) FROM (${SHOW.all.map((k) => `SELECT date FROM (${SOURCES[k]}) AS ${k}`).join(' UNION ALL ')}) AS every) AS since,
                (SELECT count(*) FROM (${SOURCES.files}) AS f) + (SELECT count(*) FROM (${SOURCES.photos}) AS p) AS files,
                (SELECT count(*) FROM (${SOURCES.visits}) AS v WHERE v.status <> 'cancelled' AND v.date <= (now() AT TIME ZONE $4)::date) AS visits,
                (SELECT count(*) FROM (${SOURCES.calls}) AS c WHERE c.seconds IS NOT NULL) AS calls,
                (SELECT count(DISTINCT date) FROM symptom_days WHERE user_id = $1 AND child_id IS NULL) AS symptom_days`,
        args,
      ),
      db.sql(
        `SELECT name, count(*) AS days, max(date) AS last,
                max(array_position(ARRAY['mild', 'mid', 'high', 'severe'], intensity)) AS worst
           FROM symptom_days WHERE user_id = $1 AND child_id IS NULL
          GROUP BY name ORDER BY days DESC, last DESC, name LIMIT 6`,
        [userId],
      ),
      db.sql(
        `SELECT date, systolic, diastolic FROM (
           SELECT date, systolic, diastolic, id FROM vitals
            WHERE user_id = $1 AND systolic IS NOT NULL AND diastolic IS NOT NULL
            ORDER BY date DESC, id DESC LIMIT 60) AS latest
          ORDER BY date, id`,
        [userId],
      ),
    ]);
    return {
      since: counts.since,
      counts: { symptomDays: counts.symptom_days, files: counts.files, visits: counts.visits, calls: counts.calls },
      symptoms: symptoms.map((s) => ({
        name: s.name, days: s.days, last: s.last, worst: ['mild', 'mid', 'high', 'severe'][s.worst - 1],
      })),
      bloodPressure: readings,
    };
  },
};
