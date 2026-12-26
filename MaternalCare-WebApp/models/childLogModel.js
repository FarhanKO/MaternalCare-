/**
 * Child Log Model — the daily check-in for a baby or young child.
 *
 * Mirrors `dailyLogModel`, which asks a woman about herself. That set of
 * questions — mood, kicks, water, sleep — is right while she is pregnant and
 * wrong the day after. A mother of a four-month-old is not counting kicks; she
 * is counting feeds and wet nappies, and those are the first numbers a
 * paediatrician asks for when something is wrong.
 *
 * Same partial-update rule as the mother's log: sending one field must not
 * blank the others, because the check-in is answered in pieces across a day
 * that a parent does not control.
 */
const db = require('../config/db');
const clinical = require('../clinical/index.mjs');

const MOODS = ['Content', 'Fussy', 'Sleepy', 'Playful', 'Unsettled'];
const MAX_NOTE = 2000;

const pad = (n) => String(n).padStart(2, '0');
/** Local calendar date — their "today", not UTC's. */
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const toDTO = (r) => ({
  date: r.date,
  feeds: r.feeds ?? undefined,
  wetNappies: r.wet_nappies ?? undefined,
  sleepHours: r.sleep_hours ?? undefined,
  tempC: r.temp_c ?? undefined,
  mood: r.mood || undefined,
  note: r.note || undefined,
});

/**
 * Whether a day's counts are still being added to. Before six in the evening
 * in Bangladesh "3 feeds" is a morning, not a day.
 */
function stillToday(date) {
  const now = new Date();
  const day = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  const hour = Number(now.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', hour12: false }));
  return hour < 18 && (!date || date >= day);
}

/** How the screens name the three strengths of a flag. */
const FLAG = {
  emergency: 'urgent', today: 'urgent', check: 'warn', soon: 'warn', watch: 'watch',
};

/**
 * What is worth saying back about a day's entry, worst first.
 *
 * The limits are the library's, and age decides most of them. A cold newborn
 * raised nothing here before, a toddler at 41 °C got the same line as one at
 * 38, and a one-year-old with no wet nappy all day raised nothing because the
 * rule stopped at twelve months.
 */
function flagsFor(entry, ageMonths, lang = 'en') {
  return clinical.assessChild({ ageMonths, log: entry }, lang).findings
    .map((f) => ({
      level: FLAG[f.level], urgency: f.level, title: f.title, text: `${f.title}. ${f.text}`,
    }));
}

/** What the form accepts. A slipped decimal point (3.85, 385) is refused. */
const RANGE = {
  feeds: [0, 40, 'Feeds'], wetNappies: [0, 40, 'Wet nappies'],
  sleepHours: [0, 24, 'Sleep'], tempC: [28, 45, 'Temperature'],
};
function validate(entry) {
  for (const [k, [min, max, label]] of Object.entries(RANGE)) {
    const v = entry[k];
    if (v === null || v === undefined || v === '') continue;
    if (!Number.isFinite(Number(v)) || Number(v) < min || Number(v) > max) {
      throw new Error(`${label} must be between ${min} and ${max}`);
    }
  }
}

module.exports = {
  MOODS,
  todayISO,
  flagsFor,
  stillToday,

  /** One day, or an empty shape so the form has something to bind to. */
  async forDate(childId, date = todayISO()) {
    const row = await db.one(
      'SELECT * FROM child_logs WHERE child_id = $1 AND date = $2', [childId, date],
    );
    return row ? toDTO(row) : {
      date,
      feeds: undefined,
      wetNappies: undefined,
      sleepHours: undefined,
      tempC: undefined,
      mood: undefined,
      note: undefined,
    };
  },

  /** Oldest first, which is the order a chart wants to plot. */
  async history(childId, days = 14) {
    const rows = await db.sql(
      'SELECT * FROM child_logs WHERE child_id = $1 ORDER BY date DESC LIMIT $2',
      [childId, days],
    );
    return rows.reverse().map(toDTO);
  },

  /**
   * Write one day.
   *
   * COALESCE on every column so a partial update leaves the rest alone — the
   * same bug that had to be fixed on the mother's check-in, where sending
   * `{ kicks }` blanked her mood.
   */
  async save(childId, {
    date, feeds, wetNappies, sleepHours, tempC, mood, note,
  } = {}) {
    if (mood != null && !MOODS.includes(mood)) throw new Error(`Unknown mood: ${mood}`);
    validate({ feeds, wetNappies, sleepHours, tempC });
    const day = date || todayISO();
    const noteText = String(note || '').trim();
    if (noteText.length > MAX_NOTE) throw new Error('Child log notes must be 2,000 characters or fewer');

    await db.run(
      `INSERT INTO child_logs (child_id, date, feeds, wet_nappies, sleep_hours, temp_c, mood, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (child_id, date) DO UPDATE SET
         feeds       = COALESCE(EXCLUDED.feeds,       child_logs.feeds),
         wet_nappies = COALESCE(EXCLUDED.wet_nappies, child_logs.wet_nappies),
         sleep_hours = COALESCE(EXCLUDED.sleep_hours, child_logs.sleep_hours),
         temp_c      = COALESCE(EXCLUDED.temp_c,      child_logs.temp_c),
         mood        = COALESCE(EXCLUDED.mood,        child_logs.mood),
         note        = COALESCE(EXCLUDED.note,        child_logs.note)`,
      [childId, day,
        feeds ?? null, wetNappies ?? null, sleepHours ?? null,
        tempC ?? null, mood ?? null, noteText || null],
    );

    return this.forDate(childId, day);
  },

  /** Averages over the recent days, for the summary strip. */
  async summary(childId, days = 7) {
    const row = await db.one(
      `SELECT count(*)                              AS days,
              round(avg(feeds)::numeric, 1)         AS avg_feeds,
              round(avg(wet_nappies)::numeric, 1)   AS avg_nappies,
              round(avg(sleep_hours)::numeric, 1)   AS avg_sleep,
              mode() WITHIN GROUP (ORDER BY mood)   AS common_mood
         FROM (
           SELECT * FROM child_logs WHERE child_id = $1 ORDER BY date DESC LIMIT $2
         ) recent`,
      [childId, days],
    );

    return {
      days: row?.days ?? 0,
      avgFeeds: row?.avg_feeds ?? null,
      avgNappies: row?.avg_nappies ?? null,
      avgSleepHours: row?.avg_sleep ?? null,
      commonMood: row?.common_mood ?? null,
    };
  },
};
