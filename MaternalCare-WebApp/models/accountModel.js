/**
 * Account deletion — the request, the export, and the purge.
 *
 * Deletion here is a two-stage thing. Confirming it locks the account out
 * immediately and schedules the data for destruction seven days later; the
 * sweep then destroys it. Both halves live in this file so the promise made
 * on screen and the code that keeps it cannot drift apart.
 *
 * The seven days are not a grace period for changing her mind — there is no
 * undelete, and the screen does not offer one. They exist because this holds
 * a maternity record: if an account goes during a clinical episode, a care
 * team and an auditor need somewhere to look before it stops existing.
 */
const fs = require('fs');
const path = require('path');
const db = require('../config/db');

/** How long the rows survive after she confirms. */
const GRACE_DAYS = 7;

const UPLOAD_DIR = path.join(__dirname, '..', 'data', 'uploads');

/**
 * Everything of hers, as one object.
 *
 * Offered before deleting so that "delete everything" is not the same as
 * "lose everything". Documents are listed rather than embedded — the bytes
 * are files, and a JSON export with several megabytes of base64 in it is not
 * a thing anyone can open.
 */
async function exportFor(userId) {
  // the AI tables came with migration 0038; without it there is nothing in them to export
  const ai = (sql) => db.sql(sql, [userId]).catch((err) => { if (err.code === '42P01') return []; throw err; });
  const one = (sql, args = [userId]) => db.one(sql, args);
  const many = (sql, args = [userId]) => db.sql(sql, args);

  const [
    user, pregnancy, children, vitals, dailyLogs, symptoms, reminders,
    appointments, vaccinations, documents, posts, comments, contacts, growth, feedback, ratings, symptomDays,
    calls, callMessages, callWords, aiConsent, aiPlans, aiSuggestions, doctorMessages, prescriptionsRead, reportsRead, companionChat, planPayments, daysOpened, clinician, degrees, pictures, pastPregnancies, stageChanges,
  ] = await Promise.all([
    one(`SELECT id, name, email, phone, role, stage, age, blood_group, conditions,
                bio, language, last_login_at
           FROM users WHERE id = $1`),
    one('SELECT lmp, own_lmp, edd_set_at AS due_date_set_by_doctor_at, height_cm, pre_weight_kg FROM pregnancies WHERE user_id = $1'),
    many('SELECT id, name, dob, gender, feeding, delivery FROM children WHERE user_id = $1'),
    many('SELECT date, systolic, diastolic, sugar, weight_kg, temp_c, fetal_bpm FROM vitals WHERE user_id = $1 ORDER BY date'),
    many('SELECT date, mood, kicks, water_litres, sleep_hours FROM daily_logs WHERE user_id = $1 ORDER BY date'),
    many('SELECT name, intensity, days_present, logged_at, child_id FROM symptoms WHERE user_id = $1'),
    many('SELECT kind, title, note, due_at, repeat FROM reminders WHERE user_id = $1 ORDER BY due_at'),
    many("SELECT date, time, reason, status, fee_bdt, (to_jsonb(a) ->> 'discount_bdt')::int AS discount_bdt, plan FROM appointments a WHERE user_id = $1 ORDER BY date"),
    many('SELECT subject, name, dose, due_date, status, completed_on FROM vaccinations WHERE user_id = $1'),
    many('SELECT title, kind, original_name, mime, size, taken_on FROM documents WHERE user_id = $1'),
    many('SELECT title, body, topic, created_at FROM posts WHERE user_id = $1 ORDER BY created_at'),
    many('SELECT body, created_at FROM post_comments WHERE user_id = $1 ORDER BY created_at'),
    many('SELECT name, relation, phone FROM emergency_contacts WHERE user_id = $1'),
    many(`SELECT g.date, g.age_months, g.weight_kg, g.height_cm, g.head_cm
            FROM growth_records g JOIN children c ON c.id = g.child_id
           WHERE c.user_id = $1 ORDER BY g.age_months`),
    many('SELECT kind, message, created_at FROM feedback WHERE user_id = $1 ORDER BY created_at'),
    // the ratings they gave; those about them are hidden and stay with the admin
    many(`SELECT r.stars, r.concerns, r.comment, r.created_at
            FROM conduct_ratings r JOIN doctors d ON d.id = r.doctor_id
           WHERE (r.author = 'mother' AND r.mother_id = $1)
              OR (r.author = 'doctor' AND d.user_id = $1)
           ORDER BY r.created_at`),
    many('SELECT date, name, intensity, day_number, child_id FROM symptom_days WHERE user_id = $1 ORDER BY date, name'),
    // calls: what this person wrote, typed and said; the other side's words are theirs to export
    many(`SELECT c.id, c.kind, c.status, c.created_at, c.answered_at, c.ended_at, n.notes, n.summary
            FROM video_calls c JOIN doctors d ON d.id = c.doctor_id
            LEFT JOIN video_call_notes n ON n.call_id = c.id AND n.user_id = $1
           WHERE c.mother_id = $1 OR d.user_id = $1 ORDER BY c.created_at`),
    many(`SELECT m.call_id, m.body, m.sent_at
            FROM video_call_messages m JOIN video_calls c ON c.id = m.call_id JOIN doctors d ON d.id = c.doctor_id
           WHERE (m.sender = 'mother' AND c.mother_id = $1) OR (m.sender = 'doctor' AND d.user_id = $1)
           ORDER BY m.id`),
    many(`SELECT t.call_id, t.body, t.said_at
            FROM video_call_transcript t JOIN video_calls c ON c.id = t.call_id JOIN doctors d ON d.id = c.doctor_id
           WHERE (t.speaker = 'mother' AND c.mother_id = $1) OR (t.speaker = 'doctor' AND d.user_id = $1)
           ORDER BY t.call_id, t.said_at`),
    ai("SELECT consent_at, consent_version, to_jsonb(s) ->> 'companion_consent_at' AS companion_consent_at, to_jsonb(s) ->> 'prescription_consent_at' AS prescription_consent_at, to_jsonb(s) ->> 'report_consent_at' AS report_consent_at FROM ai_settings s WHERE user_id = $1"),
    ai('SELECT plan, status, requested_at, starts_at, ends_at FROM subscriptions WHERE user_id = $1 ORDER BY id'),
    ai('SELECT items, made_at FROM ai_suggestions WHERE user_id = $1'),
    // a review is her doctor's working paper until they send her something
    ai("SELECT status, message, created_at, decided_at FROM ai_reviews WHERE user_id = $1 ORDER BY id"),
    ai('SELECT d.title, d.taken_on, p.taken, p.confirmed_at FROM prescription_readings p JOIN documents d ON d.id = p.document_id WHERE p.user_id = $1 ORDER BY p.document_id'),
    ai('SELECT status, found, taken, started_at, confirmed_at FROM report_readings WHERE user_id = $1 ORDER BY id'),
    ai("SELECT who, body, created_at FROM companion_messages WHERE user_id = $1 AND who <> 'help' ORDER BY id"),
    many('SELECT paid_at, plan, months, amount_bdt, note FROM plan_payments WHERE user_id = $1 ORDER BY paid_at'),
    many("SELECT day, via FROM active_days WHERE user_id = $1 AND via <> 'earlier' ORDER BY day"),
    one('SELECT name, specialty, years, license_country, license_council, license_no, license_expires_on, visit_fee_bdt, visit_minutes, chat_fee_bdt, chat_days, register_check, proposed, registered_at, verified_at, rejected_at, rejection_note FROM doctors WHERE user_id = $1'),
    many('SELECT g.title, g.institution, g.level, g.status, g.note, g.created_at, g.checked_at FROM doctor_degrees g JOIN doctors d ON d.id = g.doctor_id WHERE d.user_id = $1 ORDER BY g.id'),
    many('SELECT p.kind, p.mime, p.size, p.uploaded_at FROM doctor_proofs p JOIN doctors d ON d.id = p.doctor_id WHERE d.user_id = $1 ORDER BY p.id'),
    ai('SELECT lmp, height_cm, pre_weight_kg, multiples, outcome, ended_on FROM past_pregnancies WHERE user_id = $1 ORDER BY lmp'),
    ai('SELECT from_stage, to_stage, changed_at, undone_at FROM stage_changes WHERE user_id = $1 ORDER BY id'),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    note: 'Every record MaternalCare+ holds for this account. Documents are '
      + 'listed by name; the files themselves are downloaded separately. '
      + 'Private ratings other people gave after a visit are not included.',
    account: user,
    pregnancy,
    pastPregnancies,
    stageChanges,
    children,
    growthRecords: growth,
    vitals,
    dailyLogs,
    symptoms,
    symptomHistory: symptomDays,
    reminders,
    appointments,
    vaccinations,
    documents,
    communityPosts: posts,
    communityComments: comments,
    emergencyContacts: contacts,
    feedback,
    ratingsGiven: ratings,
    consultationCalls: calls,
    callMessagesSent: callMessages,
    callWordsSpoken: callWords,
    aiConsent: aiConsent[0] ?? null,
    aiPlans,
    aiSuggestions: aiSuggestions[0] ?? null,
    aiReviews: doctorMessages,
    takenFromPrescriptions: prescriptionsRead,
    readFromReports: reportsRead,
    companionChat,
    planPayments,
    daysOpened,
    clinician: clinician && { ...clinician, degrees, pictures },
  };
}

module.exports = {
  GRACE_DAYS,
  exportFor,

  /** Whether this account is in its window, and when it goes. */
  async deletionState(userId) {
    const u = await db.one(
      'SELECT deleted_at, purge_after FROM users WHERE id = $1', [userId],
    );
    if (!u?.deleted_at) return null;
    return { deletedAt: u.deleted_at, purgeAfter: u.purge_after };
  },

  /**
   * Mark the account deleted and schedule the purge.
   *
   * Every session is dropped in the same transaction, so she is signed out
   * everywhere the moment she confirms rather than staying live on whatever
   * other device happens to be open.
   */
  async requestDeletion(userId, { role, reason, feedback }) {
    const why = String(reason || '').trim() || 'unspecified';
    const words = String(feedback || '').trim().slice(0, 2000) || null;

    return db.tx(async (t) => {
      const existing = await t.one(
        'SELECT deleted_at FROM users WHERE id = $1', [userId],
      );
      if (!existing) throw new Error('That account no longer exists');
      if (existing.deleted_at) throw new Error('This account is already scheduled for deletion');

      const row = await t.one(
        `UPDATE users
            SET deleted_at  = now(),
                purge_after = now() + ($2 || ' days')::interval
          WHERE id = $1
        RETURNING deleted_at, purge_after`,
        [userId, GRACE_DAYS],
      );

      await t.run(
        `INSERT INTO account_deletions (user_id, role, reason, feedback, purge_after)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, role || 'mother', why, words, row.purge_after],
      );

      // signed out everywhere, immediately — and no more notifications: a
      // reminder arriving on the phone of someone who has just deleted her
      // account is the opposite of what she asked for
      await t.run('DELETE FROM sessions WHERE user_id = $1', [userId]);
      await t.run('DELETE FROM push_subscriptions WHERE user_id = $1', [userId]);
      await t.run('DELETE FROM app_devices WHERE user_id = $1', [userId]);

      return { deletedAt: row.deleted_at, purgeAfter: row.purge_after };
    });
  },

  /**
   * Destroy everything belonging to accounts whose window has closed.
   *
   * Most tables cascade from `users.id`, but four do not — posts,
   * post_comments, content_reports and doctors are all ON DELETE SET NULL.
   * Left alone, deleting the user would strip the link and leave her display
   * name and her words sitting on the public board for ever. Those are
   * removed by hand first, and her uploaded files are unlinked from disk,
   * because a row disappearing does not delete a JPEG. The bytes kept in the
   * database go with their rows.
   *
   * Returns what it destroyed, so the caller can say so rather than guess.
   */
  async purgeDue({ now = new Date() } = {}) {
    const due = await db.sql(
      `SELECT id, role FROM users
        WHERE purge_after IS NOT NULL AND purge_after <= $1`,
      [now.toISOString()],
    );
    if (!due.length) return { purged: 0, accounts: [] };

    const done = [];
    for (const u of due) {
      /*
       * The files first. They are named in the database, so once the rows go
       * there is nothing left to say which JPEGs on disk were hers.
       */
      const files = await db.sql(
        'SELECT file_name FROM documents WHERE user_id = $1', [u.id],
      );
      const images = await db.sql(
        'SELECT image_file FROM posts WHERE user_id = $1 AND image_file IS NOT NULL', [u.id],
      );
      const avatar = await db.one('SELECT avatar_file FROM users WHERE id = $1', [u.id]);
      const chat = await db.sql(
        `SELECT file_name FROM messages WHERE file_name IS NOT NULL
            AND (user_id = $1 OR doctor_id IN (SELECT id FROM doctors WHERE user_id = $1))`, [u.id],
      );

      let unlinked = 0;
      for (const name of [
        ...files.map((f) => f.file_name),
        ...images.map((i) => i.image_file),
        ...chat.map((m) => path.join('messages', m.file_name)),
        avatar?.avatar_file,
      ].filter(Boolean)) {
        try {
          const full = path.join(UPLOAD_DIR, name);
          if (fs.existsSync(full)) { fs.unlinkSync(full); unlinked += 1; }
        } catch { /* a file already gone is the state we wanted */ }
      }

      const counts = await db.tx(async (t) => {
        // the four that would otherwise only be unlinked
        const posts = await t.sql('DELETE FROM posts WHERE user_id = $1 RETURNING id', [u.id]);
        const comments = await t.sql('DELETE FROM post_comments WHERE user_id = $1 RETURNING id', [u.id]);
        await t.run('DELETE FROM content_reports WHERE reporter_id = $1', [u.id]);
        await t.run('DELETE FROM doctors WHERE user_id = $1', [u.id]);
        // the books keep the amount and the date; the note may hold a phone number
        await t.run('UPDATE plan_payments SET user_id = NULL, note = NULL WHERE user_id = $1', [u.id]);

        /*
         * The deletion record outlives the account, so sever the link before
         * the row goes rather than relying on SET NULL — and stamp it, so the
         * sweep can prove it ran.
         */
        await t.run(
          `UPDATE account_deletions
              SET user_id = NULL, purged_at = now()
            WHERE user_id = $1`,
          [u.id],
        );

        // everything else cascades from here
        await t.run('DELETE FROM users WHERE id = $1', [u.id]);
        return { posts: posts.length, comments: comments.length };
      });

      done.push({ id: u.id, role: u.role, files: unlinked, ...counts });
    }

    return { purged: done.length, accounts: done };
  },

  /** What is still waiting, for a status line or a report. */
  async pending() {
    return db.sql(
      `SELECT id, role, purge_after,
              GREATEST(0, CEIL(EXTRACT(EPOCH FROM (purge_after - now())) / 86400))::int AS days_left
         FROM users
        WHERE purge_after IS NOT NULL
        ORDER BY purge_after`,
    );
  },
};
