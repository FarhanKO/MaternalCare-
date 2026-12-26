const db = require('../config/db');

const clinical = require('../clinical/index.mjs');

/** Every measurement a reading can carry, as the table names it. */
const COLS = ['systolic', 'diastolic', 'sugar', 'weight_kg', 'temp_c', 'fetal_bpm', 'heart_bpm'];

const NAMES = {
  systolic: 'Systolic BP', diastolic: 'Diastolic BP', sugar: 'Fasting glucose', weight_kg: 'Weight',
  temp_c: 'Temperature', fetal_bpm: 'Fetal heart rate', heart_bpm: 'Pulse',
};

/**
 * What an alert is called. The charts find their own alert by these words, so
 * blood pressure is one alert and not one for each of its two numbers.
 */
const METRIC = {
  bp: ['Blood pressure', 'mmHg'], sugar: ['Fasting glucose', 'mg/dL'], temp: ['Temperature', '°C'],
  heart: ['Pulse', 'bpm'], fetal: ['Fetal heart rate', 'bpm'],
};

/** How the screens have always named the three strengths of an alert. */
const ALERT_LEVEL = {
  emergency: 'emergency', today: 'critical', soon: 'warning', watch: 'warning',
};

/**
 * Refuses what cannot be a reading, and nothing else. The limits used to stop
 * at 250/150, 400 mg/dL and 60 bpm, so the most dangerous numbers a mother
 * could type were turned away as mistakes.
 */
function validateReading(reading) {
  for (const k of COLS) {
    const v = reading[k];
    if (v === null || v === undefined) continue;
    if (!Number.isFinite(v)) throw new Error(`${NAMES[k]} must be a number`);
    const { min, max, unit } = clinical.ACCEPT[k];
    if (v < min || v > max) throw new Error(`${NAMES[k]} must be between ${min} and ${max} ${unit}`);
  }
  // 80/120 was saved as a real reading and fed the trends and the risk score
  if (reading.systolic != null && reading.diastolic != null && reading.diastolic >= reading.systolic) {
    throw new Error('The lower number (diastolic) must be below the upper number (systolic)');
  }
}

/** The measurements in one stored row that are outside their safe range, by column. */
function outside(row, stage = 'pregnant') {
  const found = clinical.readVitals(row, { stage }).filter((f) => clinical.atLeast(f.level, 'soon')).map((f) => f.id);
  const cols = { bp: ['systolic', 'diastolic'], sugar: ['sugar'], temp: ['temp_c'], heart: ['heart_bpm'], fetal: ['fetal_bpm'] };
  return found.flatMap((id) => cols[id]).filter((c) => row[c] != null);
}

/** YYYY-MM-DD, a real day, not after today — a reading "from 2030" skewed every chart. */
function validateDate(date) {
  if (date === undefined || date === null || date === '') return;
  const v = String(date);
  const d = new Date(`${v}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    throw new Error('The date must be a real day, as YYYY-MM-DD');
  }
  // a day of slack for time zones: Dhaka is ahead of the server's UTC clock
  if (d.getTime() > Date.now() + 86400000) throw new Error('A reading cannot be dated in the future');
  if (d.getTime() < Date.now() - 2 * 365 * 86400000) throw new Error('That date is more than two years ago — please check it');
}

module.exports = {
  validateReading,
  outside,

  /**
   * The newest readings, oldest first as a chart reads them. This used to take
   * the first sixty she ever logged, so after two months of daily readings the
   * charts and the report stopped moving.
   */
  async history(userId, limit = 60) {
    const rows = await db.sql(
      'SELECT * FROM vitals WHERE user_id = $1 ORDER BY date DESC, id DESC LIMIT $2',
      [userId, limit],
    );
    return rows.reverse();
  },

  async latest(userId) {
    return db.one(
      'SELECT * FROM vitals WHERE user_id = $1 ORDER BY date DESC, id DESC LIMIT 1',
      [userId],
    );
  },

  /**
   * The most recent value of each measurement, which is not the same thing as
   * the most recent row.
   *
   * A reading can carry any subset of the columns — weighing yourself writes a
   * row with only weight_kg. Reading alerts off the newest row alone therefore
   * let a partial entry hide an abnormal blood pressure taken an hour earlier.
   * Each column is resolved independently, newest non-null wins.
   */
  async current(userId) {
    const newest = (col, out) => `(SELECT ${col} FROM vitals
       WHERE user_id = $1 AND ${col} IS NOT NULL
       ORDER BY date DESC, id DESC LIMIT 1) AS ${out}`;
    const takenOn = (col) => `(SELECT date FROM vitals
       WHERE user_id = $1 AND ${col} IS NOT NULL
       ORDER BY date DESC, id DESC LIMIT 1) AS ${col}_on`;

    const parts = COLS.map((c) => newest(c, c)).concat(COLS.map(takenOn));
    return db.one(`SELECT ${parts.join(', ')}`, [userId]);
  },

  /**
   * Log a reading. Returns the stored row, so a caller can answer with what
   * was actually saved rather than echoing back what it was sent.
   */
  async add(userId, {
    date, systolic, diastolic, sugar, weight_kg, temp_c, fetal_bpm, heart_bpm,
  }) {
    validateReading({
      systolic, diastolic, sugar, weight_kg, temp_c, fetal_bpm, heart_bpm,
    });
    validateDate(date);
    return db.insert(
      `INSERT INTO vitals (user_id, date, systolic, diastolic, sugar, weight_kg, temp_c, fetal_bpm, heart_bpm)
       VALUES ($1, COALESCE($2, CURRENT_DATE), $3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [userId, date || null, systolic, diastolic, sugar, weight_kg, temp_c, fetal_bpm, heart_bpm],
    );
  },

  /**
   * Alerts across her most recent value of each measurement.
   *
   * `who` is what the limits depend on: the same 145/92 needs someone today in
   * pregnancy or just after a birth, and this week otherwise.
   */
  async alerts(userId, who, lang = 'en') {
    const [v, person] = await Promise.all([
      this.current(userId),
      who ?? db.one(
        `SELECT u.stage, u.language, (CURRENT_DATE - max(c.dob))::int AS "postpartumDays"
           FROM users u LEFT JOIN children c ON c.user_id = u.id WHERE u.id = $1 GROUP BY u.id`, [userId],
      ),
    ]);
    if (!v) return [];
    return clinical.readVitals(v, person || {}, lang)
      .filter((f) => ALERT_LEVEL[f.level] && f.title)
      .sort((a, b) => clinical.RANK[b.level] - clinical.RANK[a.level])
      .map((f) => ({
        level: ALERT_LEVEL[f.level],
        metric: METRIC[f.id][0],
        value: `${f.value} ${METRIC[f.id][1]}`,
        message: f.text,
        /** the day it was measured, so an old number never reads as today's */
        on: f.on,
      }));
  },
};
