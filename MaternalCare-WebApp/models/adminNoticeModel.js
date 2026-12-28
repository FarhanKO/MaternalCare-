/**
 * Tells the admins by email that something waits for them.
 *
 * The message names nobody: it says what is waiting and links to the page
 * where an admin, signed in, can see who. Nothing here can fail a request:
 * the plan is asked for whether or not an email goes out.
 */
const db = require('../config/db');
const mail = require('../config/mail');

const NOTICES = {
  plan: { subject: 'A new plan request', line: 'Somebody asked for a paid plan. Contact them about the payment, then turn the plan on.', section: 'plans' },
  licence: { subject: 'A doctor is waiting for a licence check', line: 'A doctor registered. Mothers cannot book them until you check the licence.', section: 'licences' },
  doctor: { subject: 'A doctor changed something to check', line: 'A doctor sent a new degree, a corrected licence or a change to their details. Mothers keep seeing the old details until you decide.', section: 'licences' },
  admins: { subject: 'The list of admins changed', line: 'Somebody was invited, joined, was removed or was brought back as an admin. If you did not expect this, open the page and look now.', section: 'admins' },
};
/** The same person asking again and again is one message an hour. */
const QUIET_MS = 60 * 60 * 1000;
const lastSent = new Map();

const siteUrl = () => process.env.PUBLIC_URL || (process.env.CLIENT_ORIGIN || '').split(',')[0].trim() || null;

async function send(to, { subject, line, section }) {
  const base = siteUrl();
  const link = base ? `${base.replace(/\/$/, '')}/admin?section=${section}` : null;
  return mail.send({
    to,
    subject: `MaternalCare+: ${subject}`,
    text: `${line}${link ? `\n\nOpen the admin page: ${link}` : ''}`,
    html: `<p>${line}</p>${link ? `<p><a href="${link}">Open the admin page</a></p>` : ''}`,
  });
}

module.exports = {
  /** Not awaited by the callers. Answers how many emails were accepted. */
  async tell(kind, about) {
    try {
      const key = `${kind}:${about}`;
      const now = Date.now();
      for (const [k, at] of lastSent) if (now - at > QUIET_MS) lastSent.delete(k);
      if (lastSent.has(key)) return 0;
      lastSent.set(key, now);
      const notice = NOTICES[kind];
      const admins = await db.sql("SELECT email FROM users WHERE role = 'admin' AND deleted_at IS NULL AND suspended_at IS NULL AND email IS NOT NULL");
      const sent = await Promise.all(admins.map((a) => send(a.email, notice)));
      return sent.filter(Boolean).length;
    } catch (err) {
      console.warn(`  [admin] notice not sent: ${err.message}`);
      return 0;
    }
  },

  /** From the System section: does email reach me? */
  async test(admin) {
    return send(admin.email, { subject: 'test email', line: 'Email works. You will get one when somebody asks for a plan or a doctor registers.', section: 'system' });
  },
};
