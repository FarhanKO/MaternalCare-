/**
 * Doctor Model — the clinicians a mother can request an appointment with,
 * and the ranking that decides who to recommend first.
 *
 * The ranking answers one question: of the doctors who could actually see her
 * soon, who is best qualified for what she needs? Qualification alone would
 * send everybody to the busiest consultant; availability alone would send them
 * to whoever happens to be idle. Both are scored, then added.
 *
 * There is deliberately nothing here for her to filter by. Every input the
 * list could be filtered on — what they specialise in, how they are rated,
 * whether they have room, how fast they answer — is already read, weighted
 * and ordered below. Handing a woman four dropdowns asks her to guess at
 * weightings the server can work out from the data it holds, and the guess
 * she is least equipped to make is the one that matters most: how much
 * "FCPS" should count against "free on Thursday". So she gets a list, in
 * order, each entry saying in words why it sits where it does.
 */
const db = require('../config/db');
const authModel = require('./authModel');
const checks = require('./doctorCheckModel');
const licence = require('./licenceModel');
const { careOpen } = require('./careEndingModel');
const { registerFor } = require('../config/registers');

/** Consulting times a clinic offers in a day. */
const SLOT_TIMES = [
  '09:00', '09:40', '10:20', '11:00', '11:40',
  '14:00', '14:40', '15:20', '16:00',
];

/**
 * Every doctor with their live diary counts and their answering record.
 *
 * This used to be one query for the list plus two per doctor for the booked
 * and pending counts — fifteen round trips for seven clinicians, which is
 * about two seconds against a database in Sydney. The counts are correlated
 * subqueries now, so it is one.
 *
 * `answered` and `reply_hours` come from the requests they have already been
 * sent: `requested_at` to `responded_at`, which the appointment flow has
 * always written and nothing has ever read. It is the one thing here measured
 * from what a clinician did rather than what they told us about themselves.
 */
const WITH_COUNTS = `
  SELECT d.*,
         /* the level of each degree an admin has confirmed; a claimed one counts for nothing */
         ARRAY(SELECT g.level FROM doctor_degrees g WHERE g.doctor_id = d.id AND g.status = 'confirmed') AS levels,
         /* an admin suspended the account behind this entry */
         EXISTS (SELECT 1 FROM users su WHERE su.id = d.user_id AND su.suspended_at IS NOT NULL) AS suspended,
         /* the mothers actually under this clinician — the same definition
            /patients uses, so the directory's "busy" and the profile's
            patient count cannot disagree. The patients column was a number typed
            into the seed and never touched again; it said 22 for a doctor
            with two. */
         (SELECT count(*) FROM users u
           WHERE u.role = 'mother' AND u.deleted_at IS NULL
             AND u.id IN (SELECT a.user_id FROM appointments a WHERE a.doctor_id = d.id)
             AND ${careOpen('u.id', 'd.id')}) AS caseload,
         (SELECT count(*) FROM appointments a
           WHERE a.doctor_id = d.id
             AND a.status IN ('requested','accepted')
             AND a.date >= CURRENT_DATE)                  AS booked,
         (SELECT count(*) FROM appointments a
           WHERE a.doctor_id = d.id AND a.status = 'requested') AS queue,
         (SELECT count(*) FROM appointments a
           WHERE a.doctor_id = d.id
             AND a.responded_at IS NOT NULL
             AND a.requested_at IS NOT NULL)               AS answered,
         (SELECT avg(EXTRACT(EPOCH FROM (a.responded_at - a.requested_at)) / 3600.0)
            FROM appointments a
           WHERE a.doctor_id = d.id
             AND a.responded_at IS NOT NULL
             AND a.requested_at IS NOT NULL)               AS reply_hours
  FROM doctors d
`;

/**
 * Weight for what a clinician is trained in. Postgraduate maternal
 * qualifications count for more than years served, because that is the
 * distinction a mother is actually choosing between. Capped so a long list of
 * letters cannot outrank being available at all.
 *
 * Read from the levels an admin confirmed, not from the words typed: the
 * words used to be searched, and "FCPS Part-1" was paid as a full FCPS.
 */
function qualificationScore({ levels = [], years = 0 }) {
  let score = 0;
  if (levels.includes('fellowship')) score += 26;    // FCPS, MRCOG
  if (levels.includes('doctorate')) score += 16;     // MD or MS after MBBS, MRCPCH
  if (levels.includes('diploma')) score += 8;        // DGO, DCH, MPH
  if (levels.includes('basic')) score += 5;          // MBBS
  score += Math.min(14, years || 0);                 // a point a year, capped
  return Math.min(60, score);
}

/** 0 when the list is full, 30 when it is empty. */
function availabilityScore(load) {
  return Math.round(Math.max(0, 1 - load) * 30);
}

/**
 * Weight for how fast they answer, out of 10.
 *
 * A clinician who has not been asked anything yet scores the middle of the
 * band rather than nothing. Being new is not the same as being slow, and
 * starting everyone at zero would mean no doctor who registered today could
 * ever climb past the seeded roster — the list would ossify on its first day.
 */
function responseScore(answered, hours) {
  if (!answered || answered < 2 || hours == null) return 5;   // no record yet
  if (hours <= 6) return 10;
  if (hours <= 24) return 8;
  if (hours <= 48) return 5;
  if (hours <= 96) return 2;
  return 0;
}

/**
 * Weight for how she is rated, out of 10, with an unrated clinician held at
 * the roster average for the same reason as above.
 */
function ratingScore(rating, average) {
  const r = rating == null ? average : rating;
  return Math.round(Math.max(0, Math.min(5, r)) * 2);
}

/** What every clinic visit costs before seniority is added, in taka. */
const BASE_FEE_BDT = 400;

/** What a clinician can charge, in taka, and for how long. A visit fits the 40 minutes between slots. */
const FEE_LIMITS = { min: 50, max: 20000 };
const VISIT_MINUTES = [10, 15, 20, 30, 40];
const CHAT_PERIODS = [7, 15, 30];

/**
 * The charges as a clinician sends them, ready to store; {} when none is sent
 * (an app installed before this was asked).
 */
function readFees(input) {
  const keys = ['visitFeeBdt', 'visitMinutes', 'chatFeeBdt', 'chatDays'];
  if (keys.every((k) => input[k] === undefined)) return {};
  const taka = (k, what) => {
    const n = input[k] === '' || input[k] === null ? NaN : Number(input[k]);
    if (!Number.isInteger(n) || n < FEE_LIMITS.min || n > FEE_LIMITS.max) throw invalid(k, `${what} should be a whole number from ৳${FEE_LIMITS.min} to ৳${FEE_LIMITS.max}`);
    return n;
  };
  const oneOf = (k, list, message) => { const n = Number(input[k]); if (!list.includes(n)) throw invalid(k, message); return n; };
  return {
    visit_fee_bdt: taka('visitFeeBdt', 'The charge for a video visit'),
    visit_minutes: oneOf('visitMinutes', VISIT_MINUTES, 'Choose how long a video visit is'),
    chat_fee_bdt: taka('chatFeeBdt', 'The charge for messaging'),
    chat_days: oneOf('chatDays', CHAT_PERIODS, 'Choose how many days of messaging it buys'),
  };
}

/**
 * The consultation fee for a paid booking, in taka: what the clinician set,
 * and for one who has not set any, a price worked out here.
 *
 * That one is derived from the same two things the ranking already reads — what they are
 * qualified in and how long they have practised — rather than stored as a
 * number somebody has to remember to update. That also makes "varies by
 * clinician" on the booking page a description of the list rather than a
 * disclaimer covering a single hardcoded price.
 */
function consultationFee(doctor) {
  if (doctor.visit_fee_bdt) return doctor.visit_fee_bdt;
  const levels = doctor.levels || [];
  let fee = BASE_FEE_BDT;
  if (levels.includes('fellowship')) fee += 350;
  else if (levels.includes('doctorate')) fee += 200;
  else if (levels.includes('diploma')) fee += 100;
  fee += Math.min(20, doctor.years || 0) * 15;
  return Math.round(fee / 50) * 50;               // clinics quote round numbers
}

/**
 * What messaging adds on top of the visit: what the clinician set, or else a
 * month of it at the price worked out here.
 *
 * Priced off the same visit fee rather than as a flat rate: a month of a
 * consultant's attention is not worth the same as a month of a registrar's.
 * Deliberately well under a second visit, because the point is that she asks
 * the small question instead of saving it up or going without.
 */
function chatFee(doctor) {
  if (doctor.chat_fee_bdt) return doctor.chat_fee_bdt;
  return Math.round((consultationFee(doctor) * 0.6) / 50) * 50;
}

/** Days of messaging a 'visit-plus-chat' booking buys when the clinician has not said. */
const CHAT_DAYS = 30;

/** The two things she can buy, priced for this clinician (as the client reads one, see toDTO). */
function plansFor(doctor) {
  const { feeBdt: visit, chatFeeBdt: chat, chatDays, visitMinutes } = doctor;
  return {
    visit: {
      key: 'visit',
      label: 'The visit',
      priceBdt: visit,
      minutes: visitMinutes,
      blurb: `One ${visitMinutes ? `${visitMinutes}-minute ` : ''}consultation, on call, at the time you pick.`,
    },
    'visit-plus-chat': {
      key: 'visit-plus-chat',
      label: `Visit + ${chatDays} days of chat`,
      days: chatDays,
      priceBdt: visit + chat,
      addOnBdt: chat,
      blurb: `The visit, plus ${chatDays} days of messaging — they answer between appointments and can read the reports you upload in that time.`,
    },
  };
}

/**
 * How a mother's need maps onto a specialty. Anything unmatched still ranks —
 * it simply gets no bonus, rather than being hidden.
 *
 * The optional 'a' matters now that clinicians type their own specialty:
 * "Pediatrics" and "Paediatrics" are the same doctor, and matching only the
 * British spelling would have quietly filed every American-trained
 * paediatrician under "a different specialty to what you need".
 */
const SPECIALTY_FOR = {
  pregnant: /obstetric|maternal|gyn[a]?ec/i,
  planning: /obstetric|gyn[a]?ec|nutrition/i,
  'new-mother': /obstetric|maternal|p[a]?ediatric|nutrition/i,
  parent: /p[a]?ediatric/i,
  loss: /obstetric|gyn[a]?ec|psychiat|psycholog|counsel/i,
};

/** A registration field that came back wrong, with the message to show. */
function invalid(field, message) {
  const err = new Error(message);
  err.code = 'INVALID_REGISTRATION';
  err.field = field;
  return err;
}

/** The form opens a dialog for this one, so it is marked apart from a bad address. */
const emailTaken = () => Object.assign(
  invalid('email', 'This email already has an account. Sign in with it, or register with another email.'),
  { emailTaken: true },
);

/** The licence as sent: which register, the number, and the key that keeps it unique. */
function readLicence(input) {
  const country = clean(input.licenseCountry, 2).toUpperCase() || 'BD';
  if (!registerFor(country)) throw invalid('licenseCountry', 'Choose the country you are registered in');
  const council = country === 'XX' ? clean(input.licenseCouncil, 120) : null;
  if (country === 'XX' && council.length < 4) throw invalid('licenseCouncil', 'Please give the country and its medical council');
  // the shape is not enforced: a rule that turns away a real number is worse
  // than a typo, which the admin sees marked
  const licenseNo = clean(input.licenseNo, 40);
  if (licence.normal(country, licenseNo).length < 3) throw invalid('licenseNo', 'Please give your medical licence number');
  return { country, council, licenseNo, key: licence.keyFor(country, licenseNo, council) };
}

/** Trim, collapse runs of whitespace, and cap — every text field gets this. */
const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Row (already carrying booked/queue) → the shape the client reads. */
function toDTO(d) {
  const panel = Number(d.caseload || 0);
  const capacity = d.capacity || 30;
  const load = Math.min(1, panel / capacity);
  const openings = Math.max(0, capacity - panel);
  const queue = d.queue || 0;

  const status = !d.available ? 'away'
    : openings === 0 ? 'full'
    : load >= 0.85 ? 'busy'
    : 'open';

  return {
    id: String(d.id),
    name: d.name,
    specialty: d.specialty,
    qualification: d.qualification || '',
    years: d.years || 0,
    /** what each confirmed degree counts as; the ranking reads this, and the fee of one who set none */
    levels: d.levels || [],
    /** null until they have been rated — not zero, which would read as bad */
    rating: d.rating == null ? null : d.rating,
    /** requests they have answered, and how long they took on average */
    answered: Number(d.answered || 0),
    replyHours: d.reply_hours == null ? null : Math.round(Number(d.reply_hours) * 10) / 10,
    panel,
    capacity,
    openings,
    queue,
    /** what one paid visit costs, in taka */
    feeBdt: consultationFee(d),
    /** how long that visit is; null when they have not said */
    visitMinutes: d.visit_minutes || null,
    /** what messaging adds on top, and for how many days */
    chatFeeBdt: chatFee(d),
    chatDays: d.chat_days || CHAT_DAYS,
    /** 0–1, how full the list is */
    load: Math.round(load * 100) / 100,
    /** open | busy | full | away */
    status,
    /** true when a request can be sent at all — never before a licence check */
    bookable: Boolean(d.verified_at) && !d.suspended && Boolean(d.available) && openings > 0,
    /** verified | pending | rejected — set by an admin after checking the licence */
    verification: d.verified_at ? 'verified' : d.rejected_at ? 'rejected' : 'pending',
  };
}

/** What only the clinician herself and an admin see. */
function ownFields(row) {
  const register = registerFor(row.license_country);
  return {
    email: row.email || null,
    phone: row.phone || null,
    licenseNo: row.license_no || null,
    licenseCountry: row.license_country,
    licenseCouncil: row.license_council || null,
    licenseExpiresOn: row.license_expires_on || null,
    /** where the number is looked up, and what to paste there */
    register: register && {
      country: register.country, council: register.council || row.license_council, label: register.label, url: register.url, check: register.check,
      search: register.digits ? licence.normal(row.license_country, row.license_no).replace(/\D/g, '') : row.license_no,
    },
    registerCheck: row.register_check || null,
    proposed: row.proposed || null,
    /** false while the charges are the ones worked out for them */
    feesSet: row.visit_fee_bdt != null,
    rejectionNote: row.rejection_note || null,
  };
}

module.exports = {
  /** What we would charge for them: a visit, and a month of messaging. */
  startingFees: ({ years, levels }) => ({ visit: consultationFee({ years, levels }), chat: chatFee({ years, levels }) }),

  /**
   * The clinicians a mother is actually under — the one definition of it.
   *
   * A doctor is on her team when she has a live appointment with them, or
   * when they have written to each other; a cancelled booking does not count,
   * and a doctor she has ended with drops off until she books again.
   *
   * Her profile and "Talk to your doctor" each had their own version of this.
   * The profile's joined doctors to user accounts, so a clinician without a
   * login was in the chat list and missing from "Your care team".
   *
   * `care_open` is false where the visit and the message days are over: she
   * can still read what was said, and that clinician can no longer open her
   * record. One whom either side ended with is not listed at all.
   */
  async careTeamFor(userId) {
    return db.sql(
      `SELECT d.id, d.name, d.specialty, d.qualification, ${careOpen('$1', 'd.id')} AS care_open
         FROM doctors d
        WHERE (EXISTS (SELECT 1 FROM appointments a
                        WHERE a.user_id = $1 AND a.doctor_id = d.id
                          AND a.status IN ('requested', 'accepted', 'completed'))
            OR EXISTS (SELECT 1 FROM messages m
                        WHERE m.user_id = $1 AND m.doctor_id = d.id))
          AND NOT EXISTS (SELECT 1 FROM care_terminations c
                           WHERE c.user_id = $1 AND c.doctor_id = d.id
                             AND c.resumed_at IS NULL)
        ORDER BY d.name`,
      [userId],
    );
  },

  SLOT_TIMES,
  CHAT_DAYS,
  plansFor,

  /**
   * A clinician signing themselves up.
   *
   * A country, a licence number and the basic medical degree are required;
   * other degrees and every picture are not. Nothing here is a credential
   * check: we store what they claim, and the new clinician stays out of the
   * directory (`verified_at` is null) until an admin has checked the licence
   * — see doctorCheckModel.
   */
  async register(input = {}) {
    const name = clean(input.name, 120);
    const specialty = clean(input.specialty, 80);
    const { country, council, licenseNo, key } = readLicence(input);
    const email = clean(input.email, 160).toLowerCase();
    const phone = clean(input.phone, 40);
    const password = String(input.password || '');
    const years = Math.max(0, Math.min(60, Math.round(Number(input.years) || 0)));
    // same rule as a mother's registration, same field name back to the form
    const termsVersion = require('./userModel').termsVersionFrom(input.acceptedTerms);

    if (name.length < 3) throw invalid('name', 'Please give your full name');
    if (!specialty) throw invalid('specialty', 'Please choose a specialty');
    // 0 is an answer (a new doctor); nothing at all used to be saved as 0 too
    if (!String(input.years ?? '').trim()) throw invalid('years', 'Please choose your years of experience');
    const degrees = checks.readDegrees(input, country);
    const fees = readFees(input);
    const businessCard = input.businessCard ? checks.decode(input.businessCard) : null;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      throw invalid('email', 'That does not look like an email address');
    }
    // loose on purpose: numbers are written a dozen ways here, and a format
    // rule that rejects a real number is worse than one that accepts a typo
    if (phone.replace(/\D/g, '').length < 6) throw invalid('phone', 'Please give a phone number');

    const taken = await db.one(
      `SELECT lower(email) = $1 AS by_email FROM doctors
        WHERE lower(email) = $1 OR license_key = $2 LIMIT 1`,
      [email, key],
    );
    if (taken) {
      throw taken.by_email
        ? emailTaken()
        : invalid('licenseNo', 'A clinician is already registered under that licence number');
    }

    let passwordHash;
    try { passwordHash = await authModel.hash(password); }
    catch (err) { throw invalid('password', err.message); }

    try {
      const row = await db.tx(async (t) => {
        const user = await t.one(
          `INSERT INTO users (name, role, email, phone, stage, password_hash,
                              terms_version, terms_accepted_at)
           VALUES ($1, 'clinician', $2, $3, 'general', $4, $5, now()) RETURNING id`,
          [name, email, phone, passwordHash, termsVersion],
        );
        const doctor = await t.one(
          `INSERT INTO doctors (user_id, name, specialty, years, email, phone,
                                license_no, license_country, license_council, license_key, available, capacity,
                                visit_fee_bdt, visit_minutes, chat_fee_bdt, chat_days)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, 30, $11, $12, $13, $14)
           RETURNING id`,
          [user.id, name, specialty, years, email, phone, licenseNo, country, council, key,
            fees.visit_fee_bdt ?? null, fees.visit_minutes ?? null, fees.chat_fee_bdt ?? null, fees.chat_days ?? null],
        );
        await checks.addAll(t, doctor.id, degrees, businessCard);
        return doctor;
      });
      return this.find(row.id);
    } catch (err) {
      if (err.code === '23505') {
        throw err.constraint === 'doctors_license_once'
          ? invalid('licenseNo', 'A clinician is already registered under that licence number')
          : emailTaken();
      }
      throw err;
    }
  },

  /** The public directory: only clinicians an admin has verified and not suspended. */
  async all() {
    const rows = await db.sql(`${WITH_COUNTS} WHERE d.verified_at IS NOT NULL ORDER BY d.id`);
    return rows.filter((d) => !d.suspended).map(toDTO);
  },

  async find(id) {
    const row = await db.one(`${WITH_COUNTS} WHERE d.id = $1`, [id]);
    return row ? toDTO(row) : null;
  },

  /** For the admin page: newest registrations first, with all there is to check. */
  async forReview({ state = 'pending' } = {}) {
    const where = {
      pending: checks.WAITING,
      verified: 'd.verified_at IS NOT NULL',
      rejected: 'd.rejected_at IS NOT NULL',
      all: 'TRUE',
    }[state] || checks.WAITING;
    const rows = await db.sql(`${WITH_COUNTS} WHERE ${where} ORDER BY d.id DESC`);
    const countries = new Map(rows.map((r) => [r.id, r.license_country]));
    const details = await checks.detailsFor(rows.map((r) => r.id), { admin: true, country: (id) => countries.get(id) });
    return rows.map((row) => ({ ...toDTO(row), ...ownFields(row), ...details.get(String(row.id)), verifiedAt: row.verified_at || null, rejectedAt: row.rejected_at || null }));
  },
  async reviewed(id) {
    const row = await db.one(`${WITH_COUNTS} WHERE d.id = $1`, [id]);
    if (!row) return null;
    const details = await checks.detailsFor([row.id], { admin: true, country: () => row.license_country });
    return { ...toDTO(row), ...ownFields(row), ...details.get(String(row.id)), verifiedAt: row.verified_at || null, rejectedAt: row.rejected_at || null };
  },

  async forUser(userId) {
    const row = await db.one(`${WITH_COUNTS} WHERE d.user_id = $1`, [userId]);
    if (!row) return null;
    return { ...toDTO(row), ...ownFields(row), available: Boolean(row.available) };
  },

  /** Her own entry with her degrees and pictures, for the screen that edits them. */
  async withDetails(userId) {
    const doctor = await this.forUser(userId);
    return doctor && { ...doctor, ...(await checks.detailsFor([Number(doctor.id)])).get(doctor.id) };
  },

  /**
   * A clinician correcting her own entry.
   *
   * Once she is verified, her name, specialty and years are what an admin
   * checked, so a change to one waits in `proposed` and mothers keep seeing
   * the checked one. Her licence can be corrected only until she is verified.
   * Degrees have their own list (doctorCheckModel); the email is how she
   * signs in and is not changed here. Capacity and "accepting new patients" are what the
   * directory's open/busy/full and the booking button are decided by, so
   * changing them changes what every mother sees at once.
   */
  async updateForUser(userId, input = {}) {
    const existing = await db.one('SELECT * FROM doctors WHERE user_id = $1', [userId]);
    if (!existing) return null;

    const has = (k) => input[k] !== undefined;
    const next = {};
    if (has('name')) {
      next.name = clean(input.name, 120);
      if (next.name.length < 3) throw invalid('name', 'Please give your full name');
    }
    if (has('specialty')) {
      next.specialty = clean(input.specialty, 80);
      if (!next.specialty) throw invalid('specialty', 'Please choose a specialty');
    }
    if (has('years')) {
      const y = Number(input.years);
      if (!Number.isFinite(y) || y < 0 || y > 60) throw invalid('years', 'Years of experience should be between 0 and 60');
      next.years = Math.round(y);
    }
    if (has('phone')) {
      next.phone = clean(input.phone, 40) || null;
      if (next.phone && next.phone.replace(/\D/g, '').length < 6) throw invalid('phone', 'Please give a valid phone number');
    }
    if (has('capacity')) {
      const c = Number(input.capacity);
      if (!Number.isFinite(c) || c < 1 || c > 200) throw invalid('capacity', 'Capacity should be between 1 and 200 patients');
      next.capacity = Math.round(c);
    }
    if (has('available')) next.available = Boolean(input.available);
    // theirs to change at any time; a visit already paid for keeps its price
    Object.assign(next, readFees(input));

    const verified = Boolean(existing.verified_at);
    if (has('licenseNo') || has('licenseCountry')) {
      if (verified) throw invalid('licenseNo', 'Your licence has been checked. Write to us to change it.');
      const l = readLicence({ licenseCountry: existing.license_country, licenseCouncil: existing.license_council, ...input });
      Object.assign(next, { license_no: l.licenseNo, license_country: l.country, license_council: l.council, license_key: l.key });
    }
    if (verified) {
      const proposed = {};
      for (const k of ['name', 'specialty', 'years']) {
        if (has(k)) { if (next[k] !== existing[k]) proposed[k] = next[k]; delete next[k]; }
      }
      // a save with nothing new in it takes the waiting change back
      if (has('name') || has('specialty') || has('years')) next.proposed = Object.keys(proposed).length ? JSON.stringify(proposed) : null;
    } else if (next.license_no || next.name) {
      next.register_check = null;
    }
    // what an admin turned down goes back in the list once she has put it right
    if (existing.rejected_at && (next.license_no || input.resubmit === true)) Object.assign(next, { rejected_at: null, rejection_note: null });

    const keys = Object.keys(next);
    if (keys.length) {
      const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
      await db.tx(async (t) => {
        await t.run(`UPDATE doctors SET ${sets} WHERE user_id = $1`, [userId, ...keys.map((k) => next[k])]);
        // the sign-in account carries the same name and phone; keep them together
        if (next.name || has('phone')) {
          await t.run(
            'UPDATE users SET name = COALESCE($2, name), phone = COALESCE($3, phone) WHERE id = $1',
            [userId, next.name ?? null, has('phone') ? next.phone : null],
          );
        }
      }).catch((err) => {
        if (err.code === '23505') throw invalid('licenseNo', 'A clinician is already registered under that licence number');
        throw err;
      });
    }
    return this.forUser(userId);
  },

  async exists(id) {
    return Boolean(await db.one('SELECT 1 FROM doctors WHERE id = $1', [id]));
  },

  /**
   * Ranked list for a mother at a given life stage.
   *
   * Ordered in tiers before it is ordered by score, because no amount of
   * qualification makes a paediatrician the right answer for an antenatal
   * visit, and no merit at all helps if the clinician cannot see her:
   *   0 — right specialty and able to take her
   *   1 — able to take her, but a different specialty
   *   2 — full or on leave
   * Only verified clinicians are ranked; the tier is returned so the UI can say why.
   */
  async recommend({ stage } = {}) {
    const pattern = SPECIALTY_FOR[stage];
    const doctors = await this.all();

    // the prior an unrated clinician is held at, taken from the roster she is
    // actually choosing among rather than from a number picked in advance
    const rated = doctors.filter((d) => d.rating != null);
    const average = rated.length
      ? rated.reduce((n, d) => n + d.rating, 0) / rated.length
      : 4;

    return doctors
      .map((d) => {
        const qual = qualificationScore(d);
        const avail = availabilityScore(d.load);
        const relevant = !pattern || pattern.test(d.specialty);
        const stars = ratingScore(d.rating, average);
        const reply = responseScore(d.answered, d.replyHours);

        const tier = !d.bookable ? 2 : relevant ? 0 : 1;

        const reasons = [];
        if (relevant && pattern) reasons.push(`Specialises in ${d.specialty.toLowerCase()}`);
        if (qual >= 40) reasons.push('Senior specialist qualification');
        else if (qual >= 25) reasons.push('Specialist qualified');
        if (d.status === 'open') reasons.push(`${d.openings} places left on their list`);
        // "usually answers same day" used to hang off an empty queue, which
        // was a guess dressed as a fact — and once reply times were measured
        // it could contradict them on the same card. The queue says what is
        // in front of her; how fast they answer is said below, from the record.
        if (d.bookable && d.queue === 0) reasons.push('Nothing waiting to be answered');
        else if (d.bookable) reasons.push(`${d.queue} request${d.queue > 1 ? 's' : ''} ahead of you`);
        if (d.answered >= 2 && d.replyHours != null) {
          reasons.push(d.replyHours <= 24
            ? `Answers requests within a day`
            : `Takes about ${Math.round(d.replyHours / 24)} days to answer`);
        }
        if (d.rating == null) reasons.push('New here — not rated yet');
        if (d.status === 'away') reasons.push('Currently on leave');
        if (d.status === 'full') reasons.push('List is full — not taking new requests');
        if (!relevant && d.bookable) reasons.push('A different specialty to what you need now');

        return {
          ...d,
          tier,
          relevant,
          score: qual + avail + stars + reply,
          breakdown: {
            qualification: qual, availability: avail, rating: stars, response: reply,
          },
          reasons,
        };
      })
      // the tie-break is the queue: same score, so send her to whoever has
      // fewer people already waiting
      .sort((a, b) => a.tier - b.tier || b.score - a.score || a.queue - b.queue);
  },
};
