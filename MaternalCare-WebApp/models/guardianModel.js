/**
 * Guardian Model — the narrow, read-only view of a mother that the companion
 * app is allowed to see.
 *
 * A guardian is not a clinician. They get what helps them help her: how she
 * is doing, what she may be struggling with, and what to actually do about
 * it. They do not get her symptom journal, her messages, her documents or
 * her clinical notes.
 */
const crypto = require('crypto');
const db = require('../config/db');
const clinical = require('../clinical/index.mjs');
const pregnancyModel = require('./pregnancyModel');
const riskModel = require('./riskModel');
const symptomModel = require('./symptomModel');
const vitalModel = require('./vitalModel');
const sosModel = require('./sosModel');

const DAY = 86400000;

/** The local calendar day, matching pregnancyModel — never shifted through UTC. */
const localISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function newToken() {
  return crypto.randomBytes(18).toString('base64url');
}

/** A phone has paired: her screen says so, and the code it used is spent. */
async function linked(contactId) {
  try {
    await db.run('UPDATE emergency_contacts SET app_linked = TRUE, pair_code = NULL, pair_code_until = NULL WHERE id = $1', [contactId]);
  } catch (err) { console.error(`  [guardian] not marked as paired: ${err.message}`); }
}

const BANGLA_ZERO = 0x09e6;
/** "4827 1936", "4827-1936" and "৪৮২৭ ১৯৩৬" are the same code. Null when it is not one. */
function readCode(text) {
  const digits = String(text ?? '')
    .replace(/[\u09e6-\u09ef]/g, (d) => String(d.charCodeAt(0) - BANGLA_ZERO))
    .replace(/[\s-]/g, '');
  return /^\d{8}$/.test(digits) ? digits : null;
}

/**
 * Resolve a link token to the guardian and the mother it belongs to.
 * One join rather than two lookups — this runs on every guardian request,
 * including the alert poll.
 * Automatically cleans URLs if a full link was passed, and updates app_linked status.
 */
async function resolve(token) {
  if (!token || token.length < 5) return null;

  // Extract raw token if user pasted a full URL or query parameter
  let cleanToken = String(token).trim();
  if (cleanToken.includes('t=')) {
    const match = cleanToken.match(/[?&]t=([^&]+)/);
    if (match) cleanToken = decodeURIComponent(match[1]);
  } else if (cleanToken.includes('/guardian/')) {
    const match = cleanToken.match(/\/guardian\/([^/?#]+)/);
    if (match) cleanToken = decodeURIComponent(match[1]);
  }

  const row = await db.one(`
    SELECT c.id AS contact_id, c.name AS contact_name, c.relation, c.app_linked,
           u.*
    FROM emergency_contacts c
    JOIN users u ON u.id = c.user_id
    WHERE c.access_token = $1
  `, [cleanToken]);
  if (!row) return null;

  if (!row.app_linked) await linked(row.contact_id);

  return {
    contact: { id: row.contact_id, name: row.contact_name, relation: row.relation, appLinked: true },
    mother: row,
    token: cleanToken,
  };
}

/**
 * Her pregnancy, her newest readings and her journal, fetched once, and the
 * one judgement of them that every screen shares.
 */
async function context(mother) {
  const [pregnancy, latest, symptoms] = await Promise.all([
    // only while she is expecting: a new mother's husband was still being told
    // that labour could start any day
    pregnancyModel.ongoing(mother),
    vitalModel.current(mother.id),
    symptomModel.all(mother.id),
  ]);
  const { raw } = await riskModel.forUser(mother, {
    pregnancy, vitals: latest || {}, symptoms, lang: 'en',
  });
  return {
    pregnancy, latest: latest || {}, symptoms, care: raw,
  };
}

/**
 * Where she is in the pregnancy, and how settled things look.
 *
 * The headline status is derived from the same insights shown underneath it,
 * not from a separate threshold table. Reading "Needs attention" above a list
 * with nothing urgent in it just teaches a guardian to distrust the badge.
 */
function overview(mother, { pregnancy, latest }, insights) {
  const worst = insights.some((i) => i.level === 'urgent') ? 'high'
    : insights.some((i) => i.level === 'watch') ? 'watch'
    : 'settled';

  const due = pregnancy && pregnancy.lmp
    ? new Date(new Date(`${pregnancy.lmp}T00:00:00`).getTime() + 280 * DAY)
    : null;
  const taken = Object.keys(latest).filter((k) => k.endsWith('_on') && latest[k]).map((k) => latest[k]).sort();

  return {
    motherName: mother.name,
    week: pregnancy ? pregnancy.week : null,
    dueDate: due ? localISO(due) : null,
    daysToGo: due ? Math.round((due - Date.now()) / DAY) : null,
    status: worst,
    lastReadingOn: taken[taken.length - 1] || null,
    vitals: {
      systolic: latest.systolic ?? null,
      diastolic: latest.diastolic ?? null,
      sugar: latest.sugar ?? null,
      weightKg: latest.weight_kg ?? null,
      tempC: latest.temp_c ?? null,
    },
  };
}

const HELP = {
  emergency: 'Take her to hospital now. Do not wait to see if it passes. If you cannot get there, call 999.',
  today: 'Help her reach her doctor or clinic today. If you cannot reach anyone, or she gets worse, take her to the nearest hospital.',
};

/**
 * What she may be going through, phrased for the person beside her, with
 * something concrete they can do. Built from her own readings and logged
 * symptoms rather than generic pregnancy advice.
 *
 * What the library marks private is left out altogether, not softened: a
 * guardian can be the person she is afraid of, and "she logged something we
 * can't show you" would say as much as the thing itself.
 *
 * The same goes for words the library could not read. They were printed here as
 * she typed them, and a private thing spelled an unexpected way is exactly what
 * it fails to read. She and her doctors are still told about them.
 */
function insight(mother, { pregnancy, care, symptoms }) {
  const stage = mother.stage || 'pregnant';
  const week = pregnancy ? pregnancy.week : 0;
  const out = [];
  const push = (level, facing, help) => out.push({ level, facing, help });

  for (const f of care.findings.filter((x) => !x.private && !x.id.startsWith('s:?'))) {
    if (clinical.atLeast(f.level, 'today')) {
      push('urgent', f.kind === 'symptom' ? `She has logged ${f.title.toLowerCase()}.` : `${f.title}.`, HELP[f.level]);
    } else {
      push('watch', f.kind === 'symptom' ? `She has logged ${f.title.toLowerCase()}.` : `${f.title}.`,
        'Not an emergency today. Help her show it to a health worker this week, sooner if it gets worse.');
    }
  }
  for (const v of care.vitals.filter((x) => x.level === 'watch' && x.title)) {
    push('watch', `${v.title}.`, 'Take something off her plate today, and remind her to measure again at the same time tomorrow.');
  }

  const shown = new Set(care.findings.map((f) => f.value));
  const hidden = new Set(care.judged.filter((j) => !j.known || j.signs.some((x) => x.sign.private)).map((j) => j.name));
  const lingering = symptoms.filter((s) => s.daysPresent >= 4 && !shown.has(s.name) && !hidden.has(s.name));
  if (lingering.length) {
    push('watch',
      `${lingering.map((s) => `${s.name} (day ${s.daysPresent})`).join(', ')} has not eased.`,
      'Ask how it is today rather than whether it is better — it is easier to answer honestly.');
  }
  // no recent blood pressure is a gap, and the badge must not call it settled
  if (['pregnant', 'new-mother', 'loss'].includes(stage) && care.vitals.find((v) => v.id === 'bp').band === 'missing') {
    push('watch', 'There is no recent blood pressure on her record.',
      'Help her have it measured this week, at home, a pharmacy or the clinic. High blood pressure often has no symptoms.');
  }

  // stage-based, so there is always something useful even on a good week
  if (stage === 'new-mother') {
    push('info', 'Her body is still recovering from the birth.',
      'Bring her water and food when she feeds the baby, and take one night waking if you can. Soaking a pad in an hour, fever, a severe headache or trouble breathing mean hospital now.');
  } else if (stage === 'loss') {
    push('info', 'She needs rest, food and company right now.',
      'Sit with her and let her talk or be quiet. Heavy bleeding, fever, bad-smelling discharge or fainting mean hospital now.');
  } else if (week >= 37) {
    push('info', 'She is full term, so labour could start any day.',
      'Know the route to the hospital, keep the bag by the door, and keep your phone loud overnight.');
  } else if (week >= 28) {
    push('info', 'Third trimester — sleep is usually broken and her back takes the load.',
      'Offer a pillow between her knees, take the night-time chores, and let her nap without guilt.');
  } else if (week >= 13) {
    push('info', 'Second trimester — usually the steadiest stretch.',
      'Good time to walk together, cook iron-rich meals, and go with her to a scan.');
  } else if (week > 0) {
    push('info', 'Early pregnancy — nausea and exhaustion are at their worst now.',
      'Small dry snacks before she gets up help. Take over cooking smells where you can.');
  }

  push('info', 'This page does not show everything she logs.',
    'Ask her how she is feeling today, and listen before you suggest anything.');

  const order = { urgent: 0, watch: 1, info: 2 };
  return out.sort((x, y) => order[x.level] - order[y.level]);
}

module.exports = {
  newToken,
  resolve,

  /**
   * The code she read out, for the token her guardian's phone keeps. The code
   * still works until that phone has opened her page once, so a reply lost on
   * the way costs nothing; after that it is spent. Null for a wrong or old one.
   */
  async pair(text) {
    const code = readCode(text);
    if (!code) return null;
    const row = await db.one('SELECT access_token FROM emergency_contacts WHERE pair_code = $1 AND pair_code_until > now()', [code]);
    return row ? { token: row.access_token } : null;
  },
  insight,

  /** Everything the app's home screen needs in one call. */
  async dashboard(token) {
    const found = await resolve(token);
    if (!found) return null;
    const { contact, mother } = found;

    // resolve() already returned the mother row, so her emergency number is
    // in hand — asking for it again would be a wasted round trip
    const [ctx, alert] = await Promise.all([
      context(mother),
      sosModel.active(mother.id),
    ]);
    const insights = insight(mother, ctx);

    return {
      guardian: { name: contact.name, relation: contact.relation || undefined },
      overview: overview(mother, ctx, insights),
      insight: insights,
      alert,
      emergencyNumber: mother.emergency_number || '999',
    };
  },

  /** Recent readings for the little charts. */
  async vitals(token, limit = 12) {
    const found = await resolve(token);
    if (!found) return null;

    const rows = await db.sql(
      `SELECT * FROM vitals WHERE user_id = $1 ORDER BY date DESC LIMIT $2`,
      [found.mother.id, limit],
    );
    return rows.reverse().map((v) => ({
      date: v.date,
      systolic: v.systolic,
      diastolic: v.diastolic,
      sugar: v.sugar,
      weightKg: v.weight_kg,
      tempC: v.temp_c,
    }));
  },

  /**
   * Just the alert. The guardian app polls this every few seconds, on a phone
   * over mobile data, so it is the hottest path in the system.
   *
   * The token lookup and the open-alert check are one statement, and the
   * fan-out is only fetched when there is something to fan out — so the
   * ordinary case, which is no emergency, costs a single round trip.
   */
  async alert(token) {
    if (!token || token.length < 5) return null;

    let cleanToken = String(token).trim();
    if (cleanToken.includes('t=')) {
      const match = cleanToken.match(/[?&]t=([^&]+)/);
      if (match) cleanToken = decodeURIComponent(match[1]);
    } else if (cleanToken.includes('/guardian/')) {
      const match = cleanToken.match(/\/guardian\/([^/?#]+)/);
      if (match) cleanToken = decodeURIComponent(match[1]);
    }

    const row = await db.one(`
      SELECT c.id AS contact_id, c.app_linked, u.id AS mother_id, u.emergency_number, s.id AS alert_id
      FROM emergency_contacts c
      JOIN users u ON u.id = c.user_id
      LEFT JOIN LATERAL (
        SELECT id FROM sos_alerts
        WHERE user_id = u.id AND status = 'active'
        ORDER BY id DESC LIMIT 1
      ) s ON TRUE
      WHERE c.access_token = $1
    `, [cleanToken]);

    if (!row) return null;
    if (!row.app_linked) await linked(row.contact_id);
    return {
      alert: row.alert_id ? await sosModel.find(row.alert_id) : null,
      emergencyNumber: row.emergency_number || '999',
    };
  },

  /**
   * "I am on my way." Flips this guardian's row on the alert so the mother
   * sees who is actually coming, rather than only who was told.
   */
  async acknowledge(token) {
    const found = await resolve(token);
    if (!found) return null;

    const active = await sosModel.active(found.mother.id);
    if (!active) return null;

    await db.run(`
      UPDATE sos_notifications SET state = 'acknowledged', detail = 'On the way'
      WHERE alert_id = $1 AND recipient = $2
    `, [active.id, found.contact.name]);

    return sosModel.find(active.id);
  },
};
