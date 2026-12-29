const db = require('../config/db');

const DAY = 86400000;

/** Not a baby she has lost (0056). Read this way it also works before that migration. */
const HERE = "(to_jsonb(c) ->> 'lost_at') IS NULL";

/*
 * Growth against the WHO Child Growth Standards.
 *
 * What was here before: one hand-typed table of approximate P3/P50/P97 values
 * for *girls' weight*, applied to every child without ever reading
 * `children.gender`. A boy was silently graded against girls' curves and told
 * "healthy range" or "below the 3rd percentile" on the wrong reference, and
 * the height and head circumference this app records were compared to nothing
 * at all — two thirds of what a parent measures went nowhere.
 *
 * It read as working because the only seeded child is female.
 *
 * Now: the published WHO LMS parameters for all three measures and both sexes,
 * which give an exact percentile rather than a band chosen by eye.
 */
const { WHO, MAX_MONTHS } = require('./data/whoGrowth');

/** Cumulative normal, so a z-score can be stated as a percentile. */
function phi(z) {
  // Abramowitz & Stegun 7.1.26 — accurate to ~7.5e-8, far beyond what a
  // percentile printed to the nearest whole number needs.
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-z * z / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782
    + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

/** Linear interpolation between the whole-month rows the table carries. */
function at(series, months) {
  const clamped = Math.max(0, Math.min(MAX_MONTHS, months));
  const lo = Math.floor(clamped);
  const hi = Math.min(MAX_MONTHS, lo + 1);
  if (lo === hi) return series[lo];
  return series[lo] + (clamped - lo) * (series[hi] - series[lo]);
}

/**
 * Where one measurement sits on the WHO curve for a child of this sex and age.
 *
 * Returns null rather than guessing when the sex is unknown. Picking one
 * silently is what the previous implementation did, and a growth assessment
 * against the wrong reference is worse than no assessment: it is wrong in a
 * way a parent has no way to detect.
 */
function zScore(measure, sex, months, value) {
  const table = WHO[sex]?.[measure];
  if (!table || !Number.isFinite(value) || !Number.isFinite(months)) return null;

  const L = at(table.L, months);
  const M = at(table.M, months);
  const S = at(table.S, months);

  const z = Math.abs(L) < 1e-7
    ? Math.log(value / M) / S
    : ((value / M) ** L - 1) / (L * S);

  return Number.isFinite(z) ? z : null;
}

/**
 * How to describe a z-score.
 *
 * The wording follows what WHO says the bands mean, and deliberately does not
 * say "normal" for the middle band — a child tracking along the 5th centile
 * can be perfectly well, and one crossing downward through the 50th may not
 * be. The band is where they are; the trend is the clinical question, and only
 * the paediatrician holding the chart can answer it.
 */
function band(measure, z) {
  const LOW = {
    weight: { severe: 'Severely underweight', mild: 'Underweight' },
    height: { severe: 'Severely stunted', mild: 'Stunted' },
    head: { severe: 'Severe microcephaly', mild: 'Small head circumference' },
  }[measure];
  const HIGH = {
    weight: 'Above the expected range',
    height: 'Taller than the expected range',
    head: 'Large head circumference',
  }[measure];

  if (z < -3) return { key: 'severe-low', label: LOW.severe, tone: 'alert' };
  if (z < -2) return { key: 'low', label: LOW.mild, tone: 'warn' };
  if (z > 3) return { key: 'severe-high', label: HIGH, tone: 'warn' };
  if (z > 2) return { key: 'high', label: HIGH, tone: 'watch' };
  return { key: 'expected', label: 'Within the expected range', tone: 'ok' };
}

/** z at the 3rd and 97th centiles — the band the growth chart shades. */
const Z_P3 = -1.8808;
const Z_P97 = 1.8808;

/**
 * The reference curve to draw behind a child's readings.
 *
 * Computed from the same LMS parameters as the percentile, so the shaded band
 * and the number under it can never disagree. Sex-specific, which the previous
 * hardcoded curve was not: every child's chart was drawn against girls'
 * weight, whoever they were.
 */
function referenceCurve(sex, measure = 'weight', maxMonths = 24) {
  const table = WHO[sex]?.[measure];
  if (!table) return null;
  const value = (i, z) => {
    const L = table.L[i];
    const M = table.M[i];
    const S = table.S[i];
    const v = Math.abs(L) < 1e-7 ? M * Math.exp(S * z) : M * (1 + L * S * z) ** (1 / L);
    return Math.round(v * 100) / 100;
  };
  const months = [];
  const p3 = [];
  const p50 = [];
  const p97 = [];
  for (let m = 0; m <= Math.min(maxMonths, MAX_MONTHS); m += 1) {
    months.push(m);
    p3.push(value(m, Z_P3));
    p50.push(value(m, 0));
    p97.push(value(m, Z_P97));
  }
  return { sex, measure, months, p3, p50, p97 };
}

/**
 * "57th", "61st", "<1st". Emitted by the model so every consumer — the EJS
 * page, the React client and the PDF — spells it the same way, rather than
 * each appending "th" and producing "61th".
 */
function ordinal(centile) {
  if (centile === '<1') return 'below the 1st';
  if (centile === '>99') return 'above the 99th';
  const n = Number(centile);
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
}

const MEASURES = [
  { key: 'weight', column: 'weight_kg', label: 'Weight for age', unit: 'kg' },
  { key: 'height', column: 'height_cm', label: 'Height for age', unit: 'cm' },
  { key: 'head', column: 'head_cm', label: 'Head circumference', unit: 'cm' },
];

/** 'male' / 'boy' / 'M' all mean the same thing to a parent filling a form. */
function sexOf(child) {
  const raw = String(child?.gender || '').trim().toLowerCase();
  if (/^(m|male|boy)/.test(raw)) return 'boys';
  if (/^(f|female|girl)/.test(raw)) return 'girls';
  return null;
}

module.exports = {
  HERE,

  WHO,
  zScore,
  sexOf,
  referenceCurve,

  /**
   * Record the child onboarding asked about, or correct the details later.
   *
   * A new mother and the parent of a young child are both asked for a date of
   * birth during onboarding, and until now the answer was discarded — which is
   * why a registered parent reached a dashboard with no child on it at all.
   *
   * The sex matters clinically rather than decoratively: every centile on the
   * growth screen is read from the WHO curve for that sex, and the comparator
   * refuses to state one when it is unknown. It is optional here because a
   * mother who has not been told should not be forced to guess.
   */
  async save(userId, {
    name, dob, gender, feeding, delivery, birthWeightKg, weightKg, heightCm, arrived = false,
  } = {}, t = db) {
    const day = String(dob || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      throw new Error("The child's date of birth is needed, as YYYY-MM-DD");
    }
    const born = new Date(`${day}T00:00:00`);
    if (Number.isNaN(born.getTime())) throw new Error('That is not a real date');
    if (born.getTime() > Date.now()) throw new Error('That date is in the future');
    // the growth standards this app uses stop at five years
    if ((Date.now() - born.getTime()) / DAY > 366 * 6) {
      throw new Error('This tracks children up to about five years old');
    }

    // null when not given: an update that brings only a measurement must
    // not rename the child to "Baby" on the way past
    const called = String(name || '').trim() || null;
    const sex = ['male', 'female'].includes(String(gender || '').toLowerCase())
      ? String(gender).toLowerCase()
      : null;

    const feed = ['breastfeeding', 'formula', 'mixed'].includes(String(feeding || '').toLowerCase())
      ? String(feeding).toLowerCase() : null;
    const birth = ['vaginal', 'c-section'].includes(String(delivery || '').toLowerCase())
      ? String(delivery).toLowerCase() : null;

    const youngest = await t.one(
      `SELECT id, name, dob::text AS dob FROM children c WHERE user_id = $1 AND ${HERE} ORDER BY dob DESC, id LIMIT 1`, [userId],
    );
    /*
     * A new baby, or a corrected birthday? Every save used to be a correction,
     * so a second birth wrote over the first child, who then "had" the new
     * baby's age with their own weights and vaccines. Two births are at least
     * six months apart; a birthday moved that far under the same name, with no
     * pregnancy since, is a typing mistake put right. `arrived`: she has just
     * said a baby arrived, so then it is always a new one.
     */
    let existing = youngest;
    if (youngest && (Date.parse(day) - Date.parse(youngest.dob)) / DAY >= 180) {
      const since = arrived || await t.one('SELECT 1 AS yes FROM pregnancies WHERE user_id = $1 AND lmp > $2::date', [userId, youngest.dob]);
      if (since || (called && called.toLowerCase() !== youngest.name.toLowerCase())) existing = null;
    }

    let childId;
    if (existing) {
      // COALESCE throughout: correcting a name must not blank the feeding
      // method she gave at registration and has not been asked again since
      await t.run(
        `UPDATE children
            SET name = COALESCE($2, name), dob = $3,
                gender = COALESCE($4, gender),
                feeding = COALESCE($5, feeding),
                delivery = COALESCE($6, delivery)
          WHERE id = $1`,
        [existing.id, called, day, sex, feed, birth],
      );
      childId = existing.id;
    } else {
      const row = await t.one(
        `INSERT INTO children (user_id, name, dob, gender, feeding, delivery)
              VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [userId, called || 'Baby', day, sex, feed, birth],
      );
      childId = row.id;
    }

    /*
     * Birth weight is the first point on the growth curve, not a field of its
     * own. Without it the curve starts at whatever the first clinic visit
     * happened to be, which for a three-month-old means three months of
     * invisible growth. Given again it corrects the row dated the day of the
     * birth, never a measurement taken later in the first month.
     */
    const bw = Number(birthWeightKg);
    if (Number.isFinite(bw) && bw >= 0.5 && bw <= 7) {
      const already = await t.one(
        'SELECT id, date = $2::date AS birth FROM growth_records WHERE child_id = $1 AND age_months = 0 ORDER BY date LIMIT 1',
        [childId, day],
      );
      if (already?.birth) {
        await t.run('UPDATE growth_records SET weight_kg = $2 WHERE id = $1', [already.id, Math.round(bw * 100) / 100]);
      } else if (!already) {
        await t.run(
          `INSERT INTO growth_records (child_id, date, age_months, weight_kg)
                VALUES ($1, $2, 0, $3)`,
          [childId, day, Math.round(bw * 100) / 100],
        );
      }
    }

    /*
     * A measurement taken today, at the age the child is today.
     *
     * Recorded against the month rather than the day, because that is the
     * resolution the WHO tables are published at and the resolution a centile
     * is read at. Measuring twice in the same month replaces the earlier
     * reading instead of drawing two points a few days apart, which would
     * show as growth when it is measurement noise.
     */
    const w = Number(weightKg);
    const h = Number(heightCm);
    const haveWeight = Number.isFinite(w) && w >= 0.5 && w <= 40;
    const haveHeight = Number.isFinite(h) && h >= 30 && h <= 130;
    if (haveWeight || haveHeight) {
      const months = Math.max(0, Math.floor((Date.now() - born.getTime()) / DAY / 30.44));
      const now = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      const today = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;

      const at = await t.one(
        'SELECT id FROM growth_records WHERE child_id = $1 AND age_months = $2',
        [childId, months],
      );
      if (at) {
        await t.run(
          `UPDATE growth_records
              SET date = $2,
                  weight_kg = COALESCE($3, weight_kg),
                  height_cm = COALESCE($4, height_cm)
            WHERE id = $1`,
          [at.id, today, haveWeight ? w : null, haveHeight ? h : null],
        );
      } else {
        await t.run(
          `INSERT INTO growth_records (child_id, date, age_months, weight_kg, height_cm)
                VALUES ($1, $2, $3, $4, $5)`,
          [childId, today, months, haveWeight ? w : null, haveHeight ? h : null],
        );
      }
    }

    return this.forUser(userId, t);
  },

  /**
   * Whether her app is about a child as well. A pregnant woman with a toddler
   * still has that child on record, and her pregnancy pages were showing the
   * child's symptoms, doses and growth. Kept on the account, and back on
   * screen when she says she is a new mother or a parent.
   */
  shownFor(user) {
    return user?.stage === 'new-mother' || user?.stage === 'parent';
  },

  /** The youngest: the one a missed danger sign would cost the most. */
  async forUser(userId, t = db) {
    const c = await t.one(
      `SELECT * FROM children c WHERE user_id = $1 AND ${HERE} ORDER BY dob DESC, id LIMIT 1`, [userId],
    );
    if (!c) return null;

    const ageDays = Math.floor((Date.now() - new Date(`${c.dob}T00:00:00`)) / DAY);
    const ageMonths = Math.floor(ageDays / 30.44);
    // as it is said aloud, by the calendar: by 30.44-day months a child was "11 months" on the first birthday
    const [y, m, d] = c.dob.split('-').map(Number);
    const now = new Date();
    const said = Math.max(0, (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m - (now.getDate() < d ? 1 : 0));
    const years = Math.floor(said / 12);
    return {
      ...c,
      ageMonths,
      agePretty: `${years ? `${years} y ` : ''}${said % 12} months`,
    };
  },

  async growth(childId) {
    return db.sql(
      'SELECT * FROM growth_records WHERE child_id = $1 ORDER BY age_months ASC', [childId],
    );
  },

  async addGrowth(childId, { date, age_months, weight_kg, height_cm, head_cm }) {
    await db.run(
      `INSERT INTO growth_records (child_id, date, age_months, weight_kg, height_cm, head_cm)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [childId, date, age_months, weight_kg, height_cm, head_cm],
    );
  },

  /**
   * Where the child's latest measurements sit on the WHO curves.
   *
   * All three measures, against the reference for their sex, as an exact
   * percentile from the published LMS parameters.
   *
   * Returns `{ sexKnown: false }` when the child's sex is not recorded rather
   * than picking a reference. That is the whole of the bug this replaced: a
   * growth assessment made against the wrong curves is not a rough answer, it
   * is a wrong one, and a parent has no way to see that it is wrong.
   */
  async percentileSummary(childId) {
    const [child, rows] = await Promise.all([
      db.one('SELECT * FROM children WHERE id = $1', [childId]),
      this.growth(childId),
    ]);
    if (!child || !rows.length) return null;

    const last = rows[rows.length - 1];
    const sex = sexOf(child);
    const months = last.age_months;

    if (!sex) {
      return {
        sexKnown: false,
        ageMonths: months,
        measures: [],
        note: `The WHO curves are different for boys and girls, so ${child.name}'s sex is needed before any of these measurements can be placed on one. You can add it on their profile.`,
      };
    }

    const beyond = months > MAX_MONTHS;

    const measures = MEASURES.map((m) => {
      const value = last[m.column];
      if (!Number.isFinite(value) || beyond) {
        return {
          key: m.key, label: m.label, unit: m.unit, value: value ?? null, available: false,
        };
      }
      const z = zScore(m.key, sex, months, value);
      if (z === null) {
        return {
          key: m.key, label: m.label, unit: m.unit, value, available: false,
        };
      }
      const centile = phi(z) * 100;
      return {
        key: m.key,
        label: m.label,
        unit: m.unit,
        value,
        available: true,
        z: Math.round(z * 100) / 100,
        /* under 1 and over 99 are reported as bounds: the difference between
           the 0.2nd and the 0.4th centile is not a distinction a parent can
           use, and printing it implies a precision the measurement lacks */
        centile: centile < 1 ? '<1' : centile > 99 ? '>99' : String(Math.round(centile)),
        centileLabel: ordinal(centile < 1 ? '<1' : centile > 99 ? '>99' : String(Math.round(centile))),
        median: Math.round(at(WHO[sex][m.key].M, months) * 10) / 10,
        band: band(m.key, z),
      };
    });

    const flagged = measures.filter((m) => m.available && m.band.tone !== 'ok');

    return {
      sexKnown: true,
      sex,
      ageMonths: months,
      measuredOn: last.date,
      beyondReference: beyond,
      measures,
      note: beyond
        ? `The WHO standards used here run to ${MAX_MONTHS} months, and ${child.name} is past that.`
        : flagged.length === 0
          ? 'All three measurements sit within the expected range for their age.'
          : `${flagged.map((m) => m.label.toLowerCase()).join(' and ')} sit outside the expected range — worth raising at the next visit. A single reading matters less than the direction of travel, which your paediatrician can read from the chart.`,
    };
  },

  async milestones(childId) {
    return db.sql('SELECT * FROM milestones WHERE child_id = $1 ORDER BY id', [childId]);
  },

  /**
   * Flipped in one statement rather than read-then-write, so two taps in
   * quick succession cannot both read the same stale value.
   */
  async toggleMilestone(id) {
    await db.run(
      `UPDATE milestones
       SET achieved = NOT achieved,
           achieved_on = CASE WHEN achieved THEN NULL ELSE CURRENT_DATE END
       WHERE id = $1`,
      [id],
    );
  },
};
