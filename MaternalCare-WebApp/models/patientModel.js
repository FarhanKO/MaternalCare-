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
const clinical = require('../clinical/index.mjs');
const riskModel = require('./riskModel');
const symptomModel = require('./symptomModel');
const intakeModel = require('./intakeModel');
const { visitDates } = require('./appointmentModel');

const DAY = 86400000;

/** Human "2 weeks ago" / "in 3 days" from a date string. */
function relative(dateStr) {
  if (!dateStr) return '—';
  // day against day: measured from this minute, a visit today read "1 day ago"
  // after noon and tomorrow's read "today"
  const days = Math.round((new Date(`${dateStr}T00:00:00`) - new Date().setHours(0, 0, 0, 0)) / DAY);
  const abs = Math.abs(days);
  if (abs === 0) return 'today';
  const unit = abs < 7 ? [abs, abs === 1 ? 'day' : 'days']
    : abs < 30 ? [Math.round(abs / 7), Math.round(abs / 7) === 1 ? 'week' : 'weeks']
    : [Math.round(abs / 30), Math.round(abs / 30) === 1 ? 'month' : 'months'];
  return days < 0 ? `${unit[0]} ${unit[1]} ago` : `in ${unit[0]} ${unit[1]}`;
}

/** A timestamp's day where the server is, as YYYY-MM-DD. */
const localDay = (at) => new Date(at).toLocaleDateString('en-CA');

/** Which columns a finding was read from. */
const READING_COLUMNS = {
  bp: ['systolic', 'diastolic'], sugar: ['sugar'], temp: ['temp_c'], fetal: ['fetal_bpm'], heart: ['heart_bpm'],
};

/** The words this screen has always used for the three levels. */
const RISK = { low: 'low', medium: 'moderate', high: 'high', unknown: 'unknown' };

/** Her newest value of each measurement, and the day it was taken. */
const newest = (col) => `
    (array_agg(${col} ORDER BY date DESC, id DESC) FILTER (WHERE ${col} IS NOT NULL))[1] AS ${col},
    (array_agg(date ORDER BY date DESC, id DESC) FILTER (WHERE ${col} IS NOT NULL))[1] AS ${col}_on`;

/**
 * The roster, with each mother's gestational week, her newest readings and
 * her last five blood pressures resolved in the same statement.
 *
 * The readings are per measurement, not per row: a row logged for weight alone
 * used to hide a 170/115 taken the day before from her doctor's list.
 *
 * `doctor` is the SQL parameter of the clinician asking: the visit dates are
 * the ones with them, not with somebody else.
 */
const roster = (doctor) => `
  SELECT u.*, vd.last_visit, vd.next_visit,
         -- LEAST ignores NULLs, so LEAST(42, NULL) is 42: a mother with no
         -- last-period date showed her doctor "week 42". No date, no week.
         -- and only while she is expecting: the row outlives the pregnancy,
         -- so a new mother was listed to her doctor as "week 42"
         CASE WHEN p.lmp IS NULL OR COALESCE(u.stage, 'pregnant') <> 'pregnant' THEN NULL
              ELSE LEAST(42, FLOOR((CURRENT_DATE - p.lmp) / 7))::int END AS week,
         p.lmp + 280 AS due_date, p.own_lmp + 280 AS own_due_date,
         p.edd_set_at IS NOT NULL AS due_by_doctor, ed.name AS due_doctor,
         t.systolics,
         t.diastolics,
         to_jsonb(n) AS readings,
         (CURRENT_DATE - b.dob)::int AS since_birth,
         (SELECT kicks FROM daily_logs WHERE user_id = u.id AND date = CURRENT_DATE) AS kicks_today
  FROM users u
  LEFT JOIN pregnancies p ON p.user_id = u.id
  LEFT JOIN doctors ed ON ed.id = p.edd_set_by
  LEFT JOIN LATERAL (
    SELECT array_agg(v.systolic  ORDER BY v.date, v.id) AS systolics,
           array_agg(v.diastolic ORDER BY v.date, v.id) AS diastolics
    FROM (
      SELECT id, systolic, diastolic, date FROM vitals
      WHERE user_id = u.id AND systolic IS NOT NULL ORDER BY date DESC, id DESC LIMIT 5
    ) v
  ) t ON TRUE
  LEFT JOIN LATERAL (
    SELECT ${['systolic', 'diastolic', 'sugar', 'temp_c', 'fetal_bpm', 'heart_bpm'].map(newest).join(',')}
    FROM vitals WHERE user_id = u.id AND date > CURRENT_DATE - 90
  ) n ON TRUE
  LEFT JOIN LATERAL (SELECT max(dob) AS dob FROM children WHERE user_id = u.id) b ON TRUE
  LEFT JOIN LATERAL (${visitDates('u.id', doctor)}
  ) vd ON TRUE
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

  // the same judgement she sees on her own screen, from the same record
  const a = clinical.assessPerson(riskModel.inputFor(u, {
    week: u.week ?? null, vitals: u.readings || {}, symptoms, sinceBirth: u.since_birth >= 0 ? u.since_birth : null,
    kicksToday: u.kicks_today ?? null,
  }));
  const daysOf = new Map(symptoms.map((s) => [s.name, s.daysPresent]));
  const flags = [
    ...a.findings.map((f) => (f.kind === 'symptom' && daysOf.get(f.value)
      ? `${f.title} · day ${daysOf.get(f.value)}` : f.title)),
    ...symptoms
      .filter((s) => s.daysPresent >= 5 && !a.findings.some((f) => f.value === s.name))
      .map((s) => `${s.name} · day ${s.daysPresent}`),
    ...(a.level === 'unknown' ? ['No recent blood pressure'] : []),
  ];

  /*
   * The same findings one by one, each with its own urgency and the day it was
   * logged. Her list used to call every line "critical" whenever one was, and
   * dated them all by her last clinic visit.
   */
  const read = u.readings || {};
  const newestDay = (list) => list.filter(Boolean).map((d) => String(d).slice(0, 10)).sort().pop();
  const loggedOn = (f) => {
    const s = symptoms.find((x) => x.name === f.value);
    if (s) return s.loggedAt && localDay(s.loggedAt);
    const cols = READING_COLUMNS[f.metric];
    return newestDay(cols ? cols.map((c) => read[`${c}_on`]) : []);
  };
  const concerns = a.findings.map((f, i) => ({
    title: flags[i], urgency: f.level, when: loggedOn(f) ? relative(loggedOn(f)) : null,
  }));

  const bp = a.vitals.find((v) => v.id === 'bp');
  const bpPenalty = clinical.atLeast(bp.level, 'soon') ? 30 : bp.band === 'raised' ? 15 : 0;
  const burden = symptomModel.burdenOf(symptoms, { stage: u.stage || 'pregnant', week: u.week ?? null });
  const score = Math.max(0, Math.min(clinical.SCORE_CAP[a.urgency],
    Math.round(100 - burden - bpPenalty)));

  return {
    id: String(u.id),
    name: u.name,
    age: u.age,
    /** null when there is no pregnancy date — never a guessed week */
    week: u.week ?? null,
    /** pregnant | new-mother | loss | parent | planning — not everyone on a list is pregnant */
    stage: u.stage || 'pregnant',
    /** her expected delivery date; null for anyone who is not pregnant now */
    due: (u.stage || 'pregnant') !== 'pregnant' ? null : {
      date: u.due_date ? String(u.due_date).slice(0, 10) : null,
      byDoctor: Boolean(u.due_by_doctor),
      doctor: u.due_doctor ?? null,
      /** her own date, while a doctor's is in use */
      own: u.own_due_date ? String(u.own_due_date).slice(0, 10) : null,
    },
    /** low | moderate | high | unknown: how much watching she needs */
    risk: RISK[a.level],
    /** emergency | today | check | soon | none: how fast something needs you */
    urgency: a.urgency,
    urgencyLabel: a.action.label,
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
    /** the findings behind them, with how fast each needs someone and when it was logged */
    concerns,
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
    const rows = await db.sql(`${roster()} ORDER BY u.id`);
    const symptoms = await symptomsByPatient(rows.map((r) => r.id));
    return rows.map((u) => toDTO(u, symptoms.get(u.id) ?? []));
  },

  async allForDoctor(doctorId) {
    const rows = await db.sql(`${roster('$1')}
      AND EXISTS (
        SELECT 1 FROM appointments a
        WHERE a.user_id = u.id AND a.doctor_id = $1
          AND a.status IN ('requested', 'accepted', 'completed')
      ) ORDER BY u.id`, [doctorId]);
    const symptoms = await symptomsByPatient(rows.map((r) => r.id));
    return rows.map((u) => toDTO(u, symptoms.get(u.id) ?? []));
  },

  async find(id) {
    const u = await db.one(`${roster()} AND u.id = $1`, [id]);
    if (!u) return null;
    const symptoms = await symptomsByPatient([u.id]);
    return toDTO(u, symptoms.get(u.id) ?? []);
  },

  async findForDoctor(id, doctorId) {
    const u = await db.one(`${roster('$2')} AND u.id = $1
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
  async assignability(id, doctorId, doing = 'assigning care') {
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
      return { ok: false, reason: `Accept her appointment request before ${doing}` };
    }
    return { ok: true, reason: null };
  },
};
