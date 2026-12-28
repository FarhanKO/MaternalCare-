/**
 * Telling a doctor that a patient wrote, and again when nobody answered.
 *
 * She paid for messaging. If her messages sit unread she will not pay twice,
 * so the doctor's phone is told at once, and reminded while she waits.
 *
 * The words name nobody: a lock screen is read by whoever is near it.
 */
const db = require('../config/db');
const mail = require('../config/mail');
const pushModel = require('./pushModel');
const patientModel = require('./patientModel');

/** Several lines typed in a row are one message to be told about. */
const SAME_BURST = '10 minutes';
/** How long she waits before the doctor is reminded. */
const WAITED = '3 hours';
/** One reminder a day for each conversation; less than 24, so that it does not drift later every day. */
const AGAIN_AFTER = '20 hours';
/** After this with nothing new from her we stop: "thank you" needs no answer. */
const GIVE_UP = '48 hours';
/** No reminders from ten at night to eight in the morning, Dhaka time. The first message still comes at once. */
const DAY = { from: 8, to: 22 };
const EVERY_MS = 5 * 60 * 1000;

const INBOX = '/doctor?tab=requests';
const HER_CHAT = '/mother?tab=care';
const hourInDhaka = (at) => Number(at.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', hour12: false })) % 24;

/** Conversations where she wrote last, long enough ago, and still recently. */
const WAITING = `
  SELECT m.user_id, m.doctor_id, d.user_id AS doctor_user, du.email
    FROM messages m
    JOIN doctors d ON d.id = m.doctor_id
    JOIN users du  ON du.id = d.user_id AND du.suspended_at IS NULL AND du.deleted_at IS NULL
    JOIN users u   ON u.id = m.user_id  AND u.deleted_at IS NULL
   WHERE m.sender = 'mother'
     AND NOT EXISTS (SELECT 1 FROM messages r WHERE r.user_id = m.user_id AND r.doctor_id = m.doctor_id
                        AND r.sender = 'doctor' AND r.sent_at > m.sent_at)
   GROUP BY m.user_id, m.doctor_id, d.user_id, du.email
  HAVING min(m.sent_at) <= now() - $1::interval AND max(m.sent_at) > now() - $2::interval`;

async function email(to, title) {
  if (!to || /@demo\.maternalcare\.app$/i.test(to)) return false;
  const base = mail.siteUrl();
  const link = base ? `${base}${INBOX}` : null;
  const line = 'Please open your inbox and answer when you can.';
  return mail.send({
    to,
    subject: `MaternalCare+: ${title}`,
    text: `${title}. ${line}${link ? `\n\n${link}` : ''}`,
    html: `<p>${title}. ${line}</p>${link ? `<p><a href="${link}">Open your inbox</a></p>` : ''}`,
  });
}

module.exports = {
  /** Called when a mother has sent `messageId`. Never fails the sending. */
  async wrote(userId, doctorId, messageId) {
    try {
      const doctor = await db.one(
        `SELECT d.user_id FROM doctors d WHERE d.id = $1 AND NOT EXISTS (
           SELECT 1 FROM messages m WHERE m.user_id = $2 AND m.doctor_id = d.id AND m.sender = 'mother'
              AND m.id < $3 AND m.read_at IS NULL AND m.sent_at > now() - $4::interval)`,
        [doctorId, userId, messageId, SAME_BURST],
      );
      if (!doctor?.user_id) return 0;
      const { delivered } = await pushModel.sendToUser(doctor.user_id, {
        title: 'A patient sent you a message', body: 'Tap to read it and reply.', kind: 'message', tag: `message-${userId}`, url: INBOX,
        // the app offers a reply on the notification itself
        doctorId, patientId: userId,
      });
      return delivered;
    } catch (err) {
      console.warn(`  [replies] doctor not told: ${err.message}`);
      return 0;
    }
  },

  /** Called when a doctor has sent `messageId`: she may have been waiting for it. */
  async answered(userId, doctorId, messageId) {
    try {
      const again = await db.one(
        `SELECT 1 FROM messages WHERE user_id = $1 AND doctor_id = $2 AND sender = 'doctor'
            AND id < $3 AND read_at IS NULL AND sent_at > now() - $4::interval`,
        [userId, doctorId, messageId, SAME_BURST],
      );
      if (again) return 0;
      const { delivered } = await pushModel.sendToUser(userId, {
        title: 'Your doctor sent you a message', body: 'Tap to read it and reply.', kind: 'message', tag: `message-${doctorId}`, url: HER_CHAT, doctorId,
      });
      return delivered;
    } catch (err) {
      console.warn(`  [replies] mother not told: ${err.message}`);
      return 0;
    }
  },

  /** One pass. Answers how many doctors were reminded. */
  async remind(at = new Date()) {
    const hour = hourInDhaka(at);
    if (hour < DAY.from || hour >= DAY.to) return 0;
    const byDoctor = new Map();
    for (const w of await db.sql(WAITING, [WAITED, GIVE_UP])) {
      // care that has ended cannot be answered any more
      if (!(await patientModel.existsForDoctor(w.user_id, w.doctor_id))) continue;
      const entry = byDoctor.get(w.doctor_id) || { ...w, patients: 0, due: false };
      entry.patients += 1;
      // claimed before it is sent, so two servers cannot both send it
      const claimed = await db.run(
        `INSERT INTO reply_reminders (user_id, doctor_id) VALUES ($1, $2)
         ON CONFLICT (user_id, doctor_id) DO UPDATE SET reminded_at = now()
          WHERE reply_reminders.reminded_at < now() - $3::interval`,
        [w.user_id, w.doctor_id, AGAIN_AFTER],
      );
      if (claimed) entry.due = true;
      byDoctor.set(w.doctor_id, entry);
    }
    let reminded = 0;
    for (const { doctor_user: doctorUser, email: address, patients, due } of byDoctor.values()) {
      if (!due) continue;
      const title = patients === 1 ? 'A patient is waiting for your reply' : `${patients} patients are waiting for your reply`;
      const { delivered } = await pushModel.sendToUser(doctorUser, {
        title, body: 'Please answer when you can.', kind: 'message', tag: 'waiting', url: INBOX,
      });
      // no device could be reached: the phone app cannot receive these
      if (!delivered) await email(address, title);
      reminded += 1;
    }
    return reminded;
  },

  start() {
    const pass = () => this.remind()
      .then((n) => { if (n) console.log(`  [replies] ${n} doctor(s) reminded`); })
      .catch((err) => console.error(`  [replies] ${err.message}`));
    pass();
    const timer = setInterval(pass, EVERY_MS);
    timer.unref();
    return timer;
  },
};
