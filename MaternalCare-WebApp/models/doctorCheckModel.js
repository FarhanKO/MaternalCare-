/**
 * Doctor Check Model — what a clinician says about themselves, and what an
 * admin has seen for it.
 *
 * Only the licence stands between a clinician and the directory. Degrees are
 * checked one by one after that: a claimed one is seen by the clinician and
 * the admins and by nobody else, and moves neither the fee nor the ranking.
 * There are thousands of degrees in the world and no list of them all, so the
 * title is free text and the admin who confirms it says what level it is.
 *
 * No picture is required. A business card is printed by the person it names,
 * so it helps to read the degrees off, and proves none of them.
 */
const db = require('../config/db');
const { sourceFor } = require('../config/registers');
const licence = require('./licenceModel');

const LEVELS = ['basic', 'diploma', 'doctorate', 'fellowship', 'other'];
/** How an admin made sure the person here is the person on the register. */
const IDENTITY = {
  photo: 'the register photo matches their picture',
  video: 'seen on a video call with their card',
  workplace: 'confirmed by their hospital, on a number we found ourselves',
};
const PROOF_KINDS = ['business-card', 'licence-card', 'id-card', 'selfie'];
/** Only needed for the decision, so they go with it. */
const DELETED_ON_VERIFY = ['id-card', 'selfie'];
const MAX_DEGREES = 12;
const MAX_BYTES = 5 * 1024 * 1024;

function refuse(field, message) {
  return Object.assign(new Error(message), { code: 'INVALID_REGISTRATION', field });
}
/** db.tx keeps only the message of what is thrown inside it; a refusal also has to say which field. */
async function inTx(work) {
  let refusal = null;
  try {
    return await db.tx(async (t) => {
      try { return await work(t); } catch (err) { if (err.code === 'INVALID_REGISTRATION') refusal = err; throw err; }
    });
  } catch (err) { throw refusal ?? err; }
}
const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/* ------------------------------------------------------------- degrees */

/** Not finished, or a training post. BMDC names these as not to be used as degrees. */
const UNFINISHED = /\b(part|course|thesis|training|trainee|PGT|BHS)\b/i;
/** Fellowships and training titles BMDC's 2021 notice lists as not recognised in Bangladesh. */
const NOT_IN_BD = /\b(FRCP|FRHS|FICA|FICS|FAMS|FIAGP)\b/i;
/** Where MD is the degree a doctor starts with, not one earned after MBBS. */
const MD_IS_BASIC = ['US', 'CA', 'PH'];

/** The level a title looks like. A first guess for the admin, never a decision. */
function suggest(title, country = 'BD') {
  const t = String(title || '').replace(/\./g, '');
  if (UNFINISHED.test(t)) return { level: 'other', warning: 'Not a finished degree. BMDC does not allow it to be used as one.' };
  const warning = country === 'BD' && NOT_IN_BD.test(t) ? 'BMDC lists this title as not recognised.' : null;
  const level = /\b(FCPS|MRCOG|FRCOG)\b/i.test(t) ? 'fellowship'
    : /\bMD\b/i.test(t) && MD_IS_BASIC.includes(country) ? 'basic'
    : /\b(MD|MS|MRCPCH)\b/i.test(t) ? 'doctorate'
    : /\b(DGO|DCH|MPH)\b/i.test(t) ? 'diploma'
    : /\b(MB ?BS|BM ?BS|MB ?ChB|MB ?BCh|MB ?BChir|BM ?BCh|BDS|DO)\b/i.test(t) ? 'basic'
    : 'other';
  return { level, warning };
}

/** "MBBS, FCPS (Obs, Gynae)" → its degrees; a comma inside brackets does not split. */
const split = (text) => [...new Map(String(text || '').split(/,\s*(?![^(]*\))/).map((x) => clean(x, 120))
  .filter((x) => x.length >= 2).map((x) => [x.toLowerCase(), x])).values()];

/** What was sent, as degrees ready to store. One of them is the basic medical degree. */
function readDegrees(input, country) {
  // an app installed before degrees were asked one by one sends a single line
  if (!Array.isArray(input.degrees)) {
    const line = split(clean(input.qualification, 400));
    if (!line.length) throw refuse('qualification', 'Please list your qualifications as they appear on your certificate');
    return line.slice(0, MAX_DEGREES).map((title) => ({ title, institution: null, level: suggest(title, country).level, file: null }));
  }
  const rows = input.degrees.map((d) => ({
    title: clean(d?.title, 120), institution: clean(d?.institution, 160) || null, basic: d?.basic === true, file: d?.file ? decode(d.file) : null,
  })).filter((d) => d.title);
  if (rows.length > MAX_DEGREES) throw refuse('degrees', `Please list up to ${MAX_DEGREES} degrees`);
  if (rows.filter((d) => d.basic).length !== 1) throw refuse('degrees', 'Please give your basic medical degree, such as MBBS');
  if (rows.some((d) => d.title.length < 2)) throw refuse('degrees', 'Please write each degree as it is on your certificate');
  if (new Set(rows.map((d) => d.title.toLowerCase())).size !== rows.length) throw refuse('degrees', 'The same degree is listed twice');
  return rows.map(({ basic, ...d }) => ({ ...d, level: basic ? 'basic' : suggest(d.title, country).level }));
}

/**
 * The one line every screen shows. For a listed clinician it holds confirmed
 * degrees only; before that nobody but the clinician and the admins sees it.
 */
async function syncLine(t, doctorId) {
  await t.run(
    `UPDATE doctors d SET qualification = COALESCE((
       SELECT string_agg(g.title, ', ' ORDER BY g.level <> 'basic', g.id) FROM doctor_degrees g
        WHERE g.doctor_id = d.id AND (g.status = 'confirmed' OR (g.status = 'claimed' AND d.verified_at IS NULL))), '')
      WHERE d.id = $1`, [doctorId],
  );
}

/* -------------------------------------------------------------- pictures */

const STARTS = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8,
  'image/png': (b) => b.subarray(0, 4).toString('latin1') === '\x89PNG',
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  'application/pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
};
function decode(dataUrl) {
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl || ''));
  const mime = m?.[1].toLowerCase();
  if (!m || !STARTS[mime]) throw refuse('file', 'Send a photo (JPG, PNG, WEBP) or a PDF');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > MAX_BYTES) throw refuse('file', 'Files must be 5 MB or smaller');
  if (!STARTS[mime](bytes)) throw refuse('file', 'That file could not be opened');
  return { mime, bytes };
}

async function putProof(t, doctorId, kind, file, degreeId = null) {
  if (degreeId) await t.run('DELETE FROM doctor_proofs WHERE degree_id = $1', [degreeId]);
  else await t.run('DELETE FROM doctor_proofs WHERE doctor_id = $1 AND kind = $2 AND degree_id IS NULL', [doctorId, kind]);
  await t.run('INSERT INTO doctor_proofs (doctor_id, degree_id, kind, mime, size, bytes) VALUES ($1, $2, $3, $4, $5, $6)',
    [doctorId, degreeId, kind, file.mime, file.bytes.length, file.bytes]);
}

const proofDTO = (p) => ({ id: String(p.id), kind: p.kind, mime: p.mime, size: p.size, uploadedAt: p.uploaded_at, url: `/api/doctor-proofs/${p.id}/file` });
const log = (t, doctorId, adminId, what, detail) => t.run(
  'INSERT INTO doctor_checks (doctor_id, admin_id, what, detail) VALUES ($1, $2, $3, $4)', [doctorId, adminId, what, detail || null],
);

/** SQL: this clinician (`d`) has something for an admin to look at. */
const WAITING = `(d.rejected_at IS NULL AND (d.verified_at IS NULL
    OR EXISTS (SELECT 1 FROM doctor_degrees g WHERE g.doctor_id = d.id AND g.status = 'claimed')
    OR (d.proposed IS NOT NULL AND NOT jsonb_exists(d.proposed, 'refused'))
    OR d.license_expires_on < CURRENT_DATE + 30))`;

module.exports = {
  LEVELS, IDENTITY, PROOF_KINDS, WAITING, MAX_DEGREES,
  suggest, split, readDegrees, decode, syncLine,

  /** At registration, inside its transaction. */
  async addAll(t, doctorId, degrees, businessCard) {
    for (const d of degrees) {
      const row = await t.one('INSERT INTO doctor_degrees (doctor_id, title, institution, level) VALUES ($1, $2, $3, $4) RETURNING id', [doctorId, d.title, d.institution, d.level]);
      if (d.file) await putProof(t, doctorId, 'certificate', d.file, row.id);
    }
    if (businessCard) await putProof(t, doctorId, 'business-card', businessCard);
    await syncLine(t, doctorId);
  },

  /** Degrees and pictures of these clinicians, by doctor id. `admin` adds the hints and the record of checks. */
  async detailsFor(ids, { admin = false, country = () => 'BD' } = {}) {
    if (!ids.length) return new Map();
    const [degrees, proofs, checks] = await Promise.all([
      db.sql('SELECT * FROM doctor_degrees WHERE doctor_id = ANY($1::int[]) ORDER BY level <> \'basic\', id', [ids]),
      db.sql('SELECT id, doctor_id, degree_id, kind, mime, size, uploaded_at FROM doctor_proofs WHERE doctor_id = ANY($1::int[]) ORDER BY id', [ids]),
      admin ? db.sql(`SELECT c.*, u.name AS admin_name FROM doctor_checks c LEFT JOIN users u ON u.id = c.admin_id
                       WHERE c.doctor_id = ANY($1::int[]) ORDER BY c.id DESC`, [ids]) : [],
    ]);
    return new Map(ids.map((id) => [String(id), {
      degrees: degrees.filter((g) => g.doctor_id === Number(id)).map((g) => {
        const p = proofs.find((x) => x.degree_id === g.id);
        return {
          id: String(g.id), title: g.title, institution: g.institution, level: g.level, status: g.status, note: g.note, file: p ? proofDTO(p) : null,
          ...(admin ? { warning: suggest(g.title, country(id)).warning, source: sourceFor(g.title) } : {}),
        };
      }),
      proofs: proofs.filter((p) => p.doctor_id === Number(id) && !p.degree_id).map(proofDTO),
      ...(admin ? { checks: checks.filter((c) => c.doctor_id === Number(id)).map((c) => ({ id: String(c.id), what: c.what, detail: c.detail, at: c.at, by: c.admin_name || null })) } : {}),
    }]));
  },

  /* ------------------------------------------------ the clinician's own side */

  async addDegree(doctorId, { title, institution, file } = {}) {
    const name = clean(title, 120);
    if (name.length < 2) throw refuse('title', 'Please write the degree as it is on your certificate');
    const picture = file ? decode(file) : null;
    try {
      await inTx(async (t) => {
        // one at a time per clinician, so the limit holds
        const d = await t.one('SELECT license_country FROM doctors WHERE id = $1 FOR UPDATE', [doctorId]);
        const { n } = await t.one("SELECT count(*) AS n FROM doctor_degrees WHERE doctor_id = $1 AND status <> 'refused'", [doctorId]);
        if (n >= MAX_DEGREES) throw refuse('title', `Please list up to ${MAX_DEGREES} degrees`);
        // the refused try is replaced by this one
        await t.run("DELETE FROM doctor_degrees WHERE doctor_id = $1 AND lower(title) = lower($2) AND status = 'refused'", [doctorId, name]);
        const row = await t.one('INSERT INTO doctor_degrees (doctor_id, title, institution, level) VALUES ($1, $2, $3, $4) RETURNING id',
          [doctorId, name, clean(institution, 160) || null, suggest(name, d.license_country).level]);
        if (picture) await putProof(t, doctorId, 'certificate', picture, row.id);
        await syncLine(t, doctorId);
      });
    } catch (err) {
      if (err.code === '23505') throw refuse('title', 'That degree is already on your list');
      throw err;
    }
  },

  async removeDegree(doctorId, degreeId) {
    return inTx(async (t) => {
      // a wrong one can be replaced, but no entry is left with nothing to check
      const all = await t.sql('SELECT id FROM doctor_degrees WHERE doctor_id = $1', [doctorId]);
      if (all.length === 1 && Number(all[0].id) === Number(degreeId)) throw refuse('title', 'Add the right degree first, then remove this one');
      const gone = await t.one("DELETE FROM doctor_degrees WHERE id = $1 AND doctor_id = $2 AND (level <> 'basic' OR status = 'refused' OR EXISTS (SELECT 1 FROM doctors WHERE id = $2 AND verified_at IS NULL)) RETURNING id", [degreeId, doctorId]);
      if (gone) await syncLine(t, doctorId);
      return Boolean(gone);
    });
  },

  /** A picture of a degree when `degreeId` is given, otherwise one of PROOF_KINDS. */
  async addProof(doctorId, { kind, degreeId, file } = {}) {
    if (!degreeId && !PROOF_KINDS.includes(kind)) throw refuse('kind', 'Unknown kind of picture');
    const picture = decode(file);
    return inTx(async (t) => {
      await t.one('SELECT id FROM doctors WHERE id = $1 FOR UPDATE', [doctorId]);
      if (degreeId && !(await t.one('SELECT id FROM doctor_degrees WHERE id = $1 AND doctor_id = $2', [Number(degreeId) || 0, doctorId]))) return false;
      await putProof(t, doctorId, degreeId ? 'certificate' : kind, picture, degreeId ? Number(degreeId) : null);
      return true;
    });
  },

  async removeProof(doctorId, id) {
    return (await db.run('DELETE FROM doctor_proofs WHERE id = $1 AND doctor_id = $2', [id, doctorId])) > 0;
  },

  /** The bytes, for the clinician they belong to and for an admin. Anyone else gets null. */
  async proofFor(id, user) {
    return db.one(
      `SELECT p.bytes, p.mime FROM doctor_proofs p JOIN doctors d ON d.id = p.doctor_id
        WHERE p.id = $1 AND ($2 OR d.user_id = $3)`, [id, user.role === 'admin', user.id],
    );
  },

  /* ---------------------------------------------------------- the admin's side */

  /** Ask the register, where one answers programs, and keep what it said. */
  async lookUp(doctorId) {
    const d = await db.one('SELECT name, license_no, license_country FROM doctors WHERE id = $1', [doctorId]);
    if (!d || !d.license_no) return null;
    const answer = await licence.check({ country: d.license_country, number: d.license_no, name: d.name });
    // a licence or a name changed meanwhile has its own look-up on the way
    const kept = await db.run('UPDATE doctors SET register_check = $2 WHERE id = $1 AND license_no = $3 AND name = $4', [doctorId, JSON.stringify(answer), d.license_no, d.name]);
    if (kept && !['by-hand', 'bad-number'].includes(answer.result)) await log(db, doctorId, null, 'register', `${answer.says}${answer.found ? ` ${answer.found.name}` : ''}`);
    return answer;
  },

  /**
   * The licence is good and the person is its owner. Both are asked for by
   * name, because "Verify" pressed on a number alone lets in anyone who
   * copied it from a prescription.
   */
  async verify(doctorId, adminId, { onRegister, sameName, identity, expiresOn, note } = {}) {
    if (onRegister !== true || sameName !== true) throw refuse('onRegister', 'Tick that the licence is on the register and that the name is the same');
    if (!Object.hasOwn(IDENTITY, String(identity))) throw refuse('identity', 'Choose how you made sure it is really this person');
    const until = expiresOn ? String(expiresOn) : null;
    if (until && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until)) || new Date(until).toISOString().slice(0, 10) !== until)) throw refuse('expiresOn', 'That is not a date');
    if (until && until < new Date().toISOString().slice(0, 10)) throw refuse('expiresOn', 'That licence has already run out');
    return inTx(async (t) => {
      const row = await t.one(
        `UPDATE doctors SET verified_at = COALESCE(verified_at, now()), verified_by = $2, rejected_at = NULL, rejection_note = NULL, license_expires_on = $3
          WHERE id = $1 RETURNING id, license_no`, [doctorId, adminId, until],
      );
      if (!row) return false;
      // no council registers a doctor without the first degree
      await t.run("UPDATE doctor_degrees SET status = 'confirmed', checked_at = now(), checked_by = $2, note = 'Comes with the registration' WHERE doctor_id = $1 AND level = 'basic' AND status = 'claimed'", [doctorId, adminId]);
      await t.run('DELETE FROM doctor_proofs WHERE doctor_id = $1 AND kind = ANY($2)', [doctorId, DELETED_ON_VERIFY]);
      await syncLine(t, doctorId);
      await log(t, doctorId, adminId, 'verified', [`Licence ${row.license_no}: ${IDENTITY[identity]}`, until && `valid until ${until}`, clean(note, 300)].filter(Boolean).join('. '));
      return true;
    });
  },

  async reject(doctorId, adminId, note) {
    const reason = clean(note, 500);
    if (reason.length < 5) throw refuse('note', 'Say why, so the clinician knows what to fix');
    return inTx(async (t) => {
      const row = await t.one('UPDATE doctors SET verified_at = NULL, verified_by = $2, rejected_at = now(), rejection_note = $3 WHERE id = $1 RETURNING id', [doctorId, adminId, reason]);
      if (!row) return false;
      await syncLine(t, doctorId);
      await log(t, doctorId, adminId, 'rejected', reason);
      return true;
    });
  },

  /** Confirm with a level and where it was seen, or refuse with a reason. */
  async decideDegree(doctorId, degreeId, adminId, { confirm, level, note } = {}) {
    const words = clean(note, 300);
    if (confirm && !LEVELS.includes(level)) throw refuse('level', 'Choose what level the degree is');
    if (words.length < 3) throw refuse('note', confirm ? 'Say where you saw it, such as "BCPS list"' : 'Say why, so the clinician knows what to fix');
    return inTx(async (t) => {
      const row = await t.one(
        `UPDATE doctor_degrees SET status = $3, level = COALESCE($4, level), note = $5, checked_at = now(), checked_by = $6
          WHERE id = $2 AND doctor_id = $1 RETURNING title`, [doctorId, degreeId, confirm ? 'confirmed' : 'refused', confirm ? level : null, words, adminId],
      );
      if (!row) return false;
      await syncLine(t, doctorId);
      await log(t, doctorId, adminId, confirm ? 'degree-confirmed' : 'degree-refused', `${row.title}: ${words}`);
      return true;
    });
  },

  /** A verified clinician's new name, specialty or years. */
  async decideChange(doctorId, adminId, { accept, note } = {}) {
    const words = clean(note, 300);
    if (!accept && words.length < 3) throw refuse('note', 'Say why, so the clinician knows what to fix');
    return inTx(async (t) => {
      const d = await t.one('SELECT user_id, proposed FROM doctors WHERE id = $1 FOR UPDATE', [doctorId]);
      if (!d?.proposed || d.proposed.refused) return false;
      const p = d.proposed;
      const what = Object.entries(p).map(([k, v]) => `${k}: ${v}`).join(', ');
      if (accept) {
        await t.run('UPDATE doctors SET name = COALESCE($2, name), specialty = COALESCE($3, specialty), years = COALESCE($4, years), proposed = NULL WHERE id = $1', [doctorId, p.name ?? null, p.specialty ?? null, p.years ?? null]);
        if (p.name && d.user_id) await t.run('UPDATE users SET name = $2 WHERE id = $1', [d.user_id, p.name]);
      } else {
        await t.run('UPDATE doctors SET proposed = $2 WHERE id = $1', [doctorId, JSON.stringify({ ...p, refused: words })]);
      }
      await log(t, doctorId, adminId, accept ? 'change-accepted' : 'change-refused', [what, words].filter(Boolean).join('. '));
      return true;
    });
  },
};
