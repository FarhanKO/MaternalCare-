/**
 * Patient Model — the clinician's view of the mothers under their care.
 *
 * Assembles each patient from her own account, pregnancy, vitals and
 * symptoms, and derives the triage fields the caseload screen needs.
 *
 * This was the worst N+1 in the codebase: one query for the list, then four
 * more per patient for her pregnancy, blood-pressure trend, symptoms and
 * score. Twenty-five round trips for six patients, which is three and a half
 * seconds against a database in Sydney. It is two queries now — the roster
 * with its trend aggregated in SQL, and everyone's symptoms in one pass.
 */
const db = require('../config/db');
const symptomModel = require('./symptomModel');
const intakeModel = require('./intakeModel');

const DAY = 86400000;

/** Human "2 weeks ago" / "in 3 days" from a date string. */
function relative(dateStr) {
  if (!dateStr) return '—';
  const days = Math.round((new Date(`${dateStr}T00:00:00`) - Date.now()) / DAY);
  const abs = Math.abs(days);
  if (abs === 0) return 'today';
  const unit = abs < 7 ? [abs, abs === 1 ? 'day' : 'days']
    : abs < 30 ? [Math.round(abs / 7), Math.round(abs / 7) === 1 ? 'week' : 'weeks']
    : [Math.round(abs / 30), Math.round(abs / 30) === 1 ? 'month' : 'months'];
  return days < 0 ? `${unit[0]} ${unit[1]} ago` : `in ${unit[0]} ${unit[1]}`;
}

/**
 * Triage level from the newest blood pressure, history and age.
 * Supports the clinician's judgement — it does not replace it.
 */
function riskFor({
  sys, dia, conditions, age, history,
}) {
  const flagged = /hypertension|diabetes|Rh negative|anaemia|anemia|pre-eclampsia/i
    .test(conditions || '')
    // what she told the questionnaire counts the same as what she typed
    || Boolean(history && (history.hadPreeclampsia || history.hadGdm
      || (history.multiples && history.multiples !== 'none')));
  if (sys >= 140 || dia >= 90) return 'high';
  if (flagged && (sys >= 130 || age >= 35)) return 'high';
  if (sys >= 130 || dia >= 85 || flagged || age >= 35) return 'moderate';
  return 'low';
}

/**
 * The roster, with each mother's gestational week and her last five blood
 * pressure readings resolved in the same statement.
 *
 * LATERAL is what makes this possible: a correlated subquery that can return
 * several rows, aggregated back into arrays per patient.
 */
const ROSTER = `
  SELECT u.*,
         -- LEAST ignores NULLs, so LEAST(42, NULL) is 42: a mother with no
         -- last-period date showed her doctor "week 42". No date, no week.
         -- and only while she is expecting: the row outlives the pregnancy,
         -- so a new mother was listed to her doctor as "week 42"
         CASE WHEN p.lmp IS NULL OR COALESCE(u.stage, 'pregnant') <> 'pregnant' THEN NULL
              ELSE LEAST(42, FLOOR((CURRENT_DATE - p.lmp) / 7))::int END AS week,
         t.systolics,
         t.diastolics
  FROM users u
  LEFT JOIN pregnancies p ON p.user_id = u.id
  LEFT JOIN LATERAL (
    SELECT array_agg(v.systolic  ORDER BY v.date) AS systolics,
           array_agg(v.diastolic ORDER BY v.date) AS diastolics
    FROM (
      SELECT systolic, diastolic, date FROM vitals
      WHERE user_id = u.id ORDER BY date DESC LIMIT 5
    ) v
  ) t ON TRUE
  WHERE u.role = 'mother'
`;

/** Row + her symptoms → the shape the caseload screen reads. */
function toDTO(u, symptoms) {
  const systolics = u.systolics ?? [];
  const diastolics = u.diastolics ?? [];
  // null when she has logged none — a made-up 118/76 used to read as a
  // normal measured blood pressure on her doctor's screen
  const latest = {
    systolic: systolics.length ? systolics[systolics.length - 1] : null,
    diastolic: diastolics.length ? diastolics[diastolics.length - 1] : null,
  };

  const conditions = (u.conditions || '').split(',').map((c) => c.trim()).filter(Boolean);
  const history = intakeModel.historyFor(u);

  const flags = [
    ...symptoms
      .filter((s) => symptomModel.URGENT.has(s.name) || s.daysPresent >= 5)
      .map((s) => `${s.name} · day ${s.daysPresent}`),
    ...(latest.systolic >= 140 ? ['Raised BP'] : []),
  ];

  const bpPenalty = latest.systolic >= 140 ? 30 : latest.systolic >= 130 ? 15 : 0;
  const score = Math.max(0, Math.min(100,
    Math.round(100 - symptomModel.burdenOf(symptoms) - bpPenalty)));

  return {
    id: String(u.id),
    name: u.name,
    age: u.age,
    /** null when there is no pregnancy date — never a guessed week */
    week: u.week ?? null,
    /** pregnant | new-mother | parent | planning — not everyone on a list is pregnant */
    stage: u.stage || 'pregnant',
    risk: riskFor({
      sys: latest.systolic, dia: latest.diastolic, conditions: u.conditions, age: u.age, history,
    }),
    bloodGroup: u.blood_group,
    /* what she told the questionnaire — the clinician's record shows both;
       allergies on their own line because they are the one that must not
       be scrolled past */
    allergies: history.allergies,
    history: intakeModel.linesFor(history, u.stage || 'pregnant')
      .filter((l) => l.id !== 'allergies'),
    lastVisit: relative(u.last_visit),
    nextVisit: relative(u.next_visit),
    /** null until she logs a reading */
    bp: latest.systolic == null ? null : { sys: latest.systolic, dia: latest.diastolic },
    flags,
    conditions,
    score,
    trend: systolics,
  };
}

/** Everyone's symptoms in one query, grouped by patient. */
async function symptomsByPatient(userIds) {
  if (!userIds.length) return new Map();
  const rows = await db.sql(
    `SELECT * FROM symptoms WHERE user_id = ANY($1::int[]) AND child_id IS NULL
     ORDER BY days_present DESC, id ASC`,
    [userIds.map(Number)],
  );

  const grouped = new Map(userIds.map((id) => [Number(id), []]));
  for (const r of rows) {
    grouped.get(r.user_id)?.push({
      id: String(r.id),
      name: r.name,
      intensity: r.intensity,
      daysPresent: r.days_present,
      confirmedToday: r.confirmed_today,
      fromVoice: r.from_voice,
      loggedAt: r.logged_at,
    });
  }
  return grouped;
}

module.exports = {
  async all() {
    const rows = await db.sql(`${ROSTER} ORDER BY u.id`);
    const symptoms = await symptomsByPatient(rows.map((r) => r.id));
    return rows.map((u) => toDTO(u, symptoms.get(u.id) ?? []));
  },

  async allForDoctor(doctorId) {
    const rows = await db.sql(`${ROSTER}
      AND EXISTS (
        SELECT 1 FROM appointments a
        WHERE a.user_id = u.id AND a.doctor_id = $1
          AND a.status IN ('requested', 'accepted', 'completed')
      ) ORDER BY u.id`, [doctorId]);
    const symptoms = await symptomsByPatient(rows.map((r) => r.id));
    return rows.map((u) => toDTO(u, symptoms.get(u.id) ?? []));
  },

  async find(id) {
    const u = await db.one(`${ROSTER} AND u.id = $1`, [id]);
    if (!u) return null;
    const symptoms = await symptomsByPatient([u.id]);
    return toDTO(u, symptoms.get(u.id) ?? []);
  },

  async findForDoctor(id, doctorId) {
    const u = await db.one(`${ROSTER} AND u.id = $1
      AND EXISTS (
        SELECT 1 FROM appointments a
        WHERE a.user_id = u.id AND a.doctor_id = $2
          AND a.status IN ('requested', 'accepted', 'completed')
      )`, [id, doctorId]);
    if (!u) return null;
    const symptoms = await symptomsByPatient([u.id]);
    return toDTO(u, symptoms.get(u.id) ?? []);
  },

  /** True when the id belongs to a real patient — guards clinician writes. */
  async exists(id) {
    return Boolean(await db.one(
      "SELECT 1 FROM users WHERE id = $1 AND role = 'mother'", [id],
    ));
  },

  async existsForDoctor(id, doctorId) {
    return Boolean(await db.one(
      `SELECT 1 FROM users u
       WHERE u.id = $1 AND u.role = 'mother'
         AND EXISTS (
           SELECT 1 FROM appointments a
           WHERE a.user_id = u.id AND a.doctor_id = $2
             AND a.status IN ('requested', 'accepted', 'completed')
         )`, [id, doctorId],
    ));
  },

  /**
   * May this clinician put care on her schedule?
   *
   * Seeing her on the caseload is not enough: a booking she has only
   * requested makes her visible so the clinician can decide whether to accept
   * it, but nothing has been agreed yet. Assigning needs a visit the clinician
   * accepted (or has held), and a care relationship that neither side has
   * ended — ending it leaves past visits marked completed, so the visits alone
   * would keep the door open.
   *
   * Returns `{ ok, reason }` so the clinician is told why, not just refused.
   */
  async assignability(id, doctorId) {
    const row = await db.one(
      `SELECT
         EXISTS (SELECT 1 FROM appointments a
                  WHERE a.user_id = $1 AND a.doctor_id = $2
                    AND a.status IN ('accepted', 'completed')) AS agreed,
         EXISTS (SELECT 1 FROM care_terminations ct
                  WHERE ct.user_id = $1 AND ct.doctor_id = $2
                    AND ct.resumed_at IS NULL) AS ended`,
      [id, doctorId],
    );
    if (row?.ended) {
      return { ok: false, reason: 'Your care relationship with this patient has ended' };
    }
    if (!row?.agreed) {
      return { ok: false, reason: 'Accept her appointment request before assigning care' };
    }
    return { ok: true, reason: null };
  },
};
