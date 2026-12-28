/**
 * AI Plan Model — who may use the AI, how often, and what it costs.
 *
 * Every AI call for a mother passes `gate` (may she at all?) and `reserve`
 * (is there one left?). Both answer with a reason, so the screen can say why
 * instead of just showing nothing. Prices and limits are in config/plans.js.
 *
 * Before migration 0038 is applied there are no tables to ask, and the answer
 * is no: nobody's record is sent on the strength of a missing table.
 */
const db = require('../config/db');
const {
  PLANS, planOf, mayBuy, MONTHLY_BUDGET_USD, CONSENT_VERSION, COMPANION_CONSENT_VERSION, PRESCRIPTION_CONSENT_VERSION, REPORT_CONSENT_VERSION, MIN_AGE,
} = require('../config/plans');
const claude = require('./ai/claudeClient');
const openai = require('./ai/openaiClient');
const infermedica = require('./ai/infermedicaClient');
const { ageInYears } = require('./ai/record');

const NO_TABLE = '42P01';
const NO_COLUMN = '42703';
const missing = (err) => err.code === NO_TABLE || err.cause?.code === NO_TABLE;

/** Days and months here are Bangladesh's, whatever clock the server keeps. */
const START = (unit) => `(date_trunc('${unit}', now() AT TIME ZONE 'Asia/Dhaka') AT TIME ZONE 'Asia/Dhaka')`;
/** A call that never finished stops counting after a while: the server restarted. */
const COUNTS = "(outcome = 'ok' OR (outcome = 'started' AND created_at > now() - interval '10 minutes'))";

/** What each kind of call is limited by. */
const LIMIT = {
  everyday: { per: 'day', of: (p) => p.everydayPerDay },
  review: { per: 'month', of: (p) => p.reviewsPerMonth },
  vaccine: { per: 'day', of: (p) => p.explainPerDay },
  exercise: { per: 'day', of: (p) => p.explainPerDay },
  companion: { per: 'day', of: (p) => p.companionPerDay },
  prescription: { per: 'month', of: (p) => p.prescriptionsPerMonth },
  report: { per: 'month', of: (p) => p.reportsPerMonth },
};

const ACTIVE = "status = 'active' AND ends_at > now()";

/** How many of one mother's calls in the month of `at` were analysed. `analysed_at` comes with 0055 and may not be there yet. */
const CALLS_ANALYSED = (mother, at) => `(SELECT count(*)::int FROM video_calls o
   WHERE o.mother_id = ${mother} AND to_jsonb(o) ->> 'analysed_at' IS NOT NULL
     AND date_trunc('month', o.answered_at AT TIME ZONE 'Asia/Dhaka') = date_trunc('month', ${at} AT TIME ZONE 'Asia/Dhaka'))`;
const callsThisMonth = async (userId, q = db) => (await q.one(`SELECT ${CALLS_ANALYSED('$1::int', 'now()')} AS n`, [userId])).n;

async function activePlan(userId, q = db) {
  const row = await q.one(`SELECT plan, ends_at FROM subscriptions WHERE user_id = $1 AND ${ACTIVE}`, [userId]);
  return { plan: planOf(row?.plan), endsAt: row?.ends_at ?? null };
}

/** Read through to_jsonb: these columns come with 0039, 0048 and 0053 and may not be there yet. */
async function consents(userId) {
  const row = await db.one("SELECT consent_at, consent_version, to_jsonb(s) ->> 'companion_consent_version' AS companion, to_jsonb(s) ->> 'prescription_consent_version' AS prescription, to_jsonb(s) ->> 'report_consent_version' AS report FROM ai_settings s WHERE user_id = $1", [userId]);
  return {
    log: Boolean(row?.consent_at) && row.consent_version === CONSENT_VERSION,
    companion: row?.companion === COMPANION_CONSENT_VERSION,
    prescription: row?.prescription === PRESCRIPTION_CONSENT_VERSION,
    report: row?.report === REPORT_CONSENT_VERSION,
  };
}
/** Her yes to AI reading her log, written down. */
const sayYes = (userId, q) => q.run(
  `INSERT INTO ai_settings (user_id, consent_at, consent_version) VALUES ($1, now(), $2)
   ON CONFLICT (user_id) DO UPDATE SET consent_at = EXCLUDED.consent_at, consent_version = EXCLUDED.consent_version, updated_at = now()`,
  [userId, CONSENT_VERSION],
);
/** A request that came to nothing takes the yes that came with it along, unless a paid plan is running. */
const unsayYes = async (userId, q) => {
  if (!(await activePlan(userId, q)).plan.priceBdt) await q.run('UPDATE ai_settings SET consent_at = NULL, consent_version = NULL, updated_at = now() WHERE user_id = $1', [userId]);
};
const consented = async (userId, kind) => (await consents(userId))[['companion', 'prescription', 'report'].includes(kind) ? kind : 'log'];
/** The companion is OpenAI's, everything else is Claude's. Each works without the other. */
const available = (kind) => (kind === 'companion' ? openai.available() : claude.available());

const spentThisMonth = async (q = db) => Number((await q.one(
  `SELECT COALESCE(sum(cost_usd), 0)::float8 AS usd FROM ai_usage WHERE created_at >= ${START('month')}`,
)).usd);

const used = async (userId, kind, q = db) => (await q.one(
  `SELECT count(*) AS n FROM ai_usage WHERE user_id = $1 AND kind = $2 AND ${COUNTS} AND created_at >= ${START(LIMIT[kind].per)}`,
  [userId, kind],
)).n;

module.exports = {
  /**
   * May the AI see anything of hers? { ok, why, plan }
   *   off      no key on the server, or migration 0038 not applied
   *   age      under 18, or her age is not on record
   *   plan     her plan does not include it
   *   consent  her switch is off, or her yes was to an older notice
   */
  async gate(user, kind = 'everyday') {
    if (!available(kind)) return { ok: false, why: 'off', plan: PLANS.free };
    try {
      const [{ plan }, yes] = await Promise.all([activePlan(user.id), consented(user.id, kind)]);
      const age = ageInYears(user);
      const why = age === null || age < MIN_AGE ? 'age' : !LIMIT[kind].of(plan) ? 'plan' : !yes ? 'consent' : null;
      return { ok: !why, why, plan };
    } catch (err) {
      if (missing(err)) return { ok: false, why: 'off', plan: PLANS.free };
      throw err;
    }
  },

  /**
   * May her age and symptom names go to Infermedica's triage, when its keys are
   * set? It is not one of the plans, but it is another company reading her
   * symptoms: 18 or over, on a paid plan, and only while her switch is on. On
   * Free she has no switch, so nothing goes.
   */
  async mayTriage(user) {
    const age = ageInYears(user);
    if (age === null || age < MIN_AGE) return false;
    try { return (await activePlan(user.id)).plan.priceBdt > 0 && await consented(user.id); } catch (err) { if (missing(err)) return false; throw err; }
  },

  /**
   * Takes one call out of her allowance, before it is made. Two tabs asking at
   * once wait for each other here, so a limit of three is three.
   * Returns { id } or { why: 'limit' | 'budget' | 'plan' }.
   */
  async reserve(userId, kind) {
    return db.tx(async (t) => {
      await t.run('SELECT pg_advisory_xact_lock(38, $1)', [userId]);
      const { plan } = await activePlan(userId, t);
      const most = LIMIT[kind].of(plan);
      if (!most) return { why: 'plan' };
      if (await used(userId, kind, t) >= most) return { why: 'limit' };
      if (await spentThisMonth(t) >= MONTHLY_BUDGET_USD) return { why: 'budget' };
      const row = await t.one('INSERT INTO ai_usage (user_id, kind) VALUES ($1, $2) RETURNING id', [userId, kind]);
      return { id: row.id };
    });
  },

  /**
   * May these consultations be analysed, that is, turned into a written
   * summary? It goes by the mother's plan, also for the doctor's summary. A Map
   * of call id to:
   *   state     'ok', 'plan' (hers has none) or 'limit' (that month's are used)
   *   done      analysed before: written again, it costs her nothing more
   *   auto      without being asked. Not a call from before her plan began:
   *             that one would use up what she has just paid for
   *   perMonth  how many her plan has
   * The month is the call's own, so a call over the limit stays over it.
   */
  async callAnalysis(ids, q = db) {
    const rows = await q.sql(
      `SELECT c.id, to_jsonb(c) ->> 'analysed_at' IS NOT NULL AS done, s.plan,
              c.answered_at IS NULL OR c.answered_at >= s.starts_at AS since,
              ${CALLS_ANALYSED('c.mother_id', 'COALESCE(c.answered_at, now())')} AS used
         FROM video_calls c
         LEFT JOIN subscriptions s ON s.user_id = c.mother_id AND ${ACTIVE.replace(/status|ends_at/g, 's.$&')}
        WHERE c.id = ANY($1::int[])`,
      [ids.map(Number)],
    ).catch((err) => { if (missing(err)) return []; throw err; });
    const found = new Map(rows.map((r) => {
      const perMonth = planOf(r.plan).callsPerMonth;
      const state = !perMonth ? 'plan' : r.done || r.used < perMonth ? 'ok' : 'limit';
      return [Number(r.id), { state, done: r.done, auto: state === 'ok' && (r.done || r.since), perMonth }];
    }));
    return new Map(ids.map((id) => [Number(id), found.get(Number(id)) ?? { state: 'plan', done: false, auto: false, perMonth: 0 }]));
  },

  /**
   * Counts a call as analysed, before its summary is written. Returns its
   * state: only on 'ok' may it be written. `asked`: she pressed the button
   * herself, so a call from before her plan began may be one of them.
   */
  async takeCall(id, motherId, asked = false) {
    try {
      return await db.tx(async (t) => {
        await t.run('SELECT pg_advisory_xact_lock(38, $1)', [motherId]);
        const a = (await this.callAnalysis([id], t)).get(Number(id));
        if (a.state === 'ok' && !a.auto && !asked) return 'plan';
        if (a.state === 'ok' && !a.done) await t.run('UPDATE video_calls SET analysed_at = now() WHERE id = $1', [id]);
        return a.state;
      });
    } catch (err) {
      // before 0055 there is nowhere to count them; a paid plan still has them
      if (NO_COLUMN !== (err.code ?? err.cause?.code)) throw err;
      return 'ok';
    }
  },

  /** The same for a call she is about to be on. */
  async nextCall(userId) {
    try {
      const most = (await activePlan(userId)).plan.callsPerMonth;
      return !most ? 'plan' : await callsThisMonth(userId) < most ? 'ok' : 'limit';
    } catch (err) { if (missing(err)) return 'plan'; throw err; }
  },

  /** One AI request for a call summary: the plan was asked in takeCall, the monthly budget is asked here. */
  async start(kind, userId = null) {
    try {
      if (await spentThisMonth() >= MONTHLY_BUDGET_USD) return { why: 'budget' };
      const row = await db.one('INSERT INTO ai_usage (user_id, kind) VALUES ($1, $2) RETURNING id', [userId, kind]);
      return { id: row.id };
    } catch (err) {
      if (missing(err)) return { id: null };
      throw err;
    }
  },

  /** How many are left of today's (or this month's) allowance. */
  async left(userId, kind, plan) {
    return Math.max(0, LIMIT[kind].of(plan) - await used(userId, kind));
  },

  /**
   * The visit discount of her plan: { percent, maxBdt, perMonth, left }, or
   * null when her plan has none. A cancelled or declined visit gives its
   * discount back. Before migration 0040 there is nowhere to write one down,
   * so none is given.
   */
  async visitDiscount(userId, q = db) {
    try {
      const { plan } = await activePlan(userId, q);
      if (!plan.visitDiscount) return null;
      const row = await q.one(
        `SELECT (SELECT count(*) FROM information_schema.columns
                  WHERE table_schema = current_schema() AND table_name = 'appointments' AND column_name = 'discount_bdt')::int AS known,
                (SELECT count(*) FROM appointments a
                  WHERE a.user_id = $1 AND a.status NOT IN ('cancelled', 'declined')
                    AND (to_jsonb(a) ->> 'discount_bdt')::int > 0 AND a.paid_at >= ${START('month')})::int AS used`,
        [userId],
      );
      if (!row.known) return null;
      return { ...plan.visitDiscount, left: Math.max(0, plan.visitDiscount.perMonth - row.used) };
    } catch (err) {
      if (missing(err)) return null;
      throw err;
    }
  },

  /** How the call ended and what it cost. Never throws: the answer matters more. */
  async finish(id, { ok, error = null, model = null, usage = null, ms = null }) {
    if (!id) return;
    try {
      await db.run(
        `UPDATE ai_usage SET outcome = $2, error = $3, model = $4, input_tokens = $5, output_tokens = $6, cost_usd = $7, ms = $8 WHERE id = $1`,
        [id, ok ? 'ok' : 'failed', error, model, usage?.input_tokens ?? 0, usage?.output_tokens ?? 0, usage?.cost ?? 0, ms],
      );
    } catch (err) { console.error(`  [ai] usage not recorded: ${err.message}`); }
  },

  /** Runs one paid call: `work` returns { data, model, usage } or throws. */
  async spend(id, work) {
    const began = Date.now();
    try {
      const out = await work();
      await this.finish(id, { ok: true, model: out.model, usage: out.usage, ms: Date.now() - began });
      return out;
    } catch (err) {
      const error = claude.reason(err);
      await this.finish(id, { ok: false, error, usage: err.usage, ms: Date.now() - began });
      console.warn(`  [ai] no answer: ${error}`);
      throw err;
    }
  },

  /** Everything her plan card shows. */
  async overview(user) {
    const age = ageInYears(user);
    const base = {
      plans: Object.values(PLANS).map((p) => ({ ...p, open: mayBuy(p, user.email) })), consentVersion: CONSENT_VERSION, ready: claude.available(), companionReady: openai.available(), triage: infermedica.available(), adult: age !== null && age >= MIN_AGE, ageKnown: age !== null,
    };
    try {
      const [{ plan, endsAt }, yes, asked, everyday, reviews, prescriptions, reports, calls, visitDiscount] = await Promise.all([
        activePlan(user.id), consents(user.id),
        db.one("SELECT plan, requested_at FROM subscriptions WHERE user_id = $1 AND status = 'requested'", [user.id]),
        used(user.id, 'everyday'), used(user.id, 'review'), used(user.id, 'prescription'), used(user.id, 'report'), callsThisMonth(user.id), this.visitDiscount(user.id),
      ]);
      return {
        ...base, plan: plan.id, endsAt, consent: yes.log, companionConsent: yes.companion, prescriptionConsent: yes.prescription, reportConsent: yes.report, requested: asked?.plan ?? null, used: { everydayToday: everyday, reviewsThisMonth: reviews, prescriptionsThisMonth: prescriptions, reportsThisMonth: reports, callsThisMonth: calls }, visitDiscount,
      };
    } catch (err) {
      if (!missing(err)) throw err;
      return {
        ...base, ready: false, companionReady: false, triage: false, plan: 'free', endsAt: null, consent: false, companionConsent: false, prescriptionConsent: false, reportConsent: false, requested: null, used: { everydayToday: 0, reviewsThisMonth: 0, prescriptionsThisMonth: 0, reportsThisMonth: 0, callsThisMonth: 0 }, visitDiscount: null,
      };
    }
  },

  /** Saying no also removes what the AI wrote for her and any review nobody has answered. */
  async setConsent(userId, yes) {
    await db.tx(async (t) => {
      await t.run(
        `INSERT INTO ai_settings (user_id, consent_at, consent_version) VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE SET consent_at = EXCLUDED.consent_at, consent_version = EXCLUDED.consent_version, updated_at = now()`,
        [userId, yes ? new Date().toISOString() : null, yes ? CONSENT_VERSION : null],
      );
      if (!yes) {
        await t.run('DELETE FROM ai_suggestions WHERE user_id = $1', [userId]);
        await t.run("DELETE FROM ai_reviews WHERE user_id = $1 AND status = 'waiting'", [userId]);
      }
    });
  },

  /** Her yes or no to the companion. The caller deletes the chat after a no. */
  async setCompanionConsent(userId, yes) {
    await db.run(
      `INSERT INTO ai_settings (user_id, companion_consent_at, companion_consent_version) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET companion_consent_at = EXCLUDED.companion_consent_at, companion_consent_version = EXCLUDED.companion_consent_version, updated_at = now()`,
      [userId, yes ? new Date().toISOString() : null, yes ? COMPANION_CONSENT_VERSION : null],
    );
  },

  /** Her yes or no to having prescriptions read. What she confirmed stays on her record; no AI is given it after a no. */
  async setPrescriptionConsent(userId, yes) {
    await db.run(
      `INSERT INTO ai_settings (user_id, prescription_consent_at, prescription_consent_version) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET prescription_consent_at = EXCLUDED.prescription_consent_at, prescription_consent_version = EXCLUDED.prescription_consent_version, updated_at = now()`,
      [userId, yes ? new Date().toISOString() : null, yes ? PRESCRIPTION_CONSENT_VERSION : null],
    );
  },

  /** The same for test reports. What was read and not confirmed yet is thrown away with a no. */
  async setReportConsent(userId, yes) {
    await db.tx(async (t) => {
      await t.run(
        `INSERT INTO ai_settings (user_id, report_consent_at, report_consent_version) VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE SET report_consent_at = EXCLUDED.report_consent_at, report_consent_version = EXCLUDED.report_consent_version, updated_at = now()`,
        [userId, yes ? new Date().toISOString() : null, yes ? REPORT_CONSENT_VERSION : null],
      );
      if (!yes) await t.run("DELETE FROM report_readings WHERE user_id = $1 AND status <> 'confirmed'", [userId]);
    });
  },

  /**
   * She asks for a plan. The Plans page says that AI reads her log on it, so
   * asking from Free is her yes and the switch is on when the plan starts.
   * Asking from a paid plan (more months, or the other plan) leaves the switch
   * as she has it: a mother who turned it off keeps it off.
   */
  async request(userId, planId, email = null) {
    const refuse = (m) => { throw Object.assign(new Error(m), { code: 'INVALID_PLAN', field: 'plan' }); };
    if (!PLANS[planId]?.priceBdt) refuse('Choose one of the paid plans');
    if (!mayBuy(PLANS[planId], email)) refuse(`${PLANS[planId].name} is not open yet`);
    await db.tx(async (t) => {
      await t.run(
        `INSERT INTO subscriptions (user_id, plan, status) VALUES ($1, $2, 'requested')
         ON CONFLICT (user_id) WHERE status = 'requested' DO UPDATE SET plan = EXCLUDED.plan, requested_at = now()`,
        [userId, planId],
      );
      if (!(await activePlan(userId, t)).plan.priceBdt) await sayYes(userId, t);
    });
  },
  async withdraw(userId) {
    await db.tx(async (t) => {
      const gone = await t.run("DELETE FROM subscriptions WHERE user_id = $1 AND status = 'requested'", [userId]);
      if (gone) await unsayYes(userId, t);
    });
  },

  /* ----------------------------------------------------------- admin */

  /** Requests first, then the plans running now, soonest to end first. */
  async list() {
    const rows = await db.sql(
      `SELECT s.id, s.user_id, s.plan, s.status, s.starts_at, s.ends_at, s.note, s.requested_at, u.name, u.email, u.phone
         FROM subscriptions s JOIN users u ON u.id = s.user_id
        WHERE u.deleted_at IS NULL AND (s.status = 'requested' OR (${ACTIVE.replace(/status|ends_at/g, 's.$&')}))
        ORDER BY s.status = 'requested' DESC, COALESCE(s.ends_at, s.requested_at) LIMIT 300`,
    );
    return rows.map((r) => ({
      id: String(r.id), plan: r.plan, status: r.status, startsAt: r.starts_at, endsAt: r.ends_at, note: r.note, requestedAt: r.requested_at,
      from: { name: r.name, email: r.email ?? null, phone: r.phone ?? null },
    }));
  },

  /**
   * Turns a request on, once the money has arrived. Time left on the plan she
   * has now is kept when it is the same plan: paying early never costs her days.
   * What was paid goes in the books: `amountBdt`, or the full price.
   */
  async activate(id, adminId, { months, note, amountBdt } = {}) {
    if (![1, 3, 6, 12].includes(months)) throw Object.assign(new Error('Choose 1, 3, 6 or 12 months'), { code: 'INVALID_PLAN', field: 'months' });
    if (amountBdt !== undefined && !(Number.isInteger(amountBdt) && amountBdt >= 0 && amountBdt <= 100000)) {
      throw Object.assign(new Error('Write the amount in whole taka, 0 to 100,000'), { code: 'INVALID_PLAN', field: 'amountBdt' });
    }
    const words = String(note || '').trim().slice(0, 200) || null;
    return db.tx(async (t) => {
      const asked = await t.one("SELECT user_id, plan FROM subscriptions WHERE id = $1 AND status = 'requested' FOR UPDATE", [id]);
      if (!asked) return false;
      const now = await t.one("SELECT plan, ends_at FROM subscriptions WHERE user_id = $1 AND status = 'active' FOR UPDATE", [asked.user_id]);
      await t.run("UPDATE subscriptions SET status = 'ended' WHERE user_id = $1 AND status = 'active'", [asked.user_id]);
      const from = now?.plan === asked.plan && new Date(now.ends_at) > new Date() ? now.ends_at : new Date().toISOString();
      await t.run(
        `UPDATE subscriptions SET status = 'active', starts_at = now(), ends_at = $2::timestamptz + make_interval(months => $3::int),
                note = $4, decided_by = $5, decided_at = now() WHERE id = $1`,
        [id, from, months, words, adminId],
      );
      await t.run(
        'INSERT INTO plan_payments (user_id, plan, months, amount_bdt, note, recorded_by) VALUES ($1, $2, $3, $4, $5, $6)',
        [asked.user_id, asked.plan, months, amountBdt ?? PLANS[asked.plan].priceBdt * months, words, adminId],
      );
      return true;
    });
  },

  /** Declines a request, or ends a plan that is running. */
  async end(id, adminId) {
    return db.tx(async (t) => {
      const row = await t.one(
        `UPDATE subscriptions SET status = CASE status WHEN 'requested' THEN 'declined' ELSE 'ended' END, decided_by = $2, decided_at = now()
          WHERE id = $1 AND status IN ('requested', 'active') RETURNING user_id, status`, [id, adminId],
      );
      if (row?.status === 'declined') await unsayYes(row.user_id, t);
      return Boolean(row);
    });
  },

  /** This month's calls and cost, and the visit discounts given, for the admin. */
  async month() {
    const rows = await db.sql(
      `SELECT kind, count(*) FILTER (WHERE outcome = 'ok') AS ok, count(*) FILTER (WHERE outcome = 'failed') AS failed, sum(cost_usd)::float8 AS usd
         FROM ai_usage WHERE created_at >= ${START('month')} GROUP BY kind ORDER BY kind`,
    );
    const last = await db.one("SELECT error, created_at FROM ai_usage WHERE outcome = 'failed' ORDER BY id DESC LIMIT 1");
    const discounts = await db.one(
      `SELECT count(*)::int AS visits, COALESCE(sum(off), 0)::int AS bdt
         FROM (SELECT (to_jsonb(a) ->> 'discount_bdt')::int AS off FROM appointments a
                WHERE a.paid_at >= ${START('month')} AND a.status NOT IN ('cancelled', 'declined')) x WHERE off > 0`,
    );
    return {
      ready: claude.available(), companionReady: openai.available(), budgetUsd: MONTHLY_BUDGET_USD, spentUsd: rows.reduce((n, r) => n + r.usd, 0), kinds: rows, discounts, lastError: last ? { reason: last.error, at: last.created_at } : null,
    };
  },

  missing,
};
