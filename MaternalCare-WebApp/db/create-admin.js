/**
 * Creates the first admin, or lets one back in. Every other admin is invited
 * by an admin, on the admin page under Admins.
 *
 *   node db/create-admin.js admin@example.org "Site Admin"
 *
 * It asks for the database address (when DATABASE_URL is not set) and the
 * password, and shows neither. ADMIN_PASSWORD in the environment skips the
 * password question. Nothing secret goes on the command line, so nothing is
 * left in your shell history. Running it again for the same email resets that
 * admin's password, signs out their other sessions and undoes a removal.
 */
const readline = require('readline');

let db = null;

/** Asks for each thing in turn without showing what is typed or pasted. */
async function askHidden(questions) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  rl._writeToOutput = () => {};
  rl.on('SIGINT', () => process.exit(130));
  const lines = rl[Symbol.asyncIterator]();
  const answers = [];
  for (const q of questions) {
    process.stdout.write(`  ${q}: `);
    const { value } = await lines.next();
    process.stdout.write('\n');
    answers.push(String(value ?? '').trim());
  }
  rl.close();
  return answers;
}

(async () => {
  try { process.loadEnvFile(require('path').join(__dirname, '..', '.env')); } catch { /* no .env here */ }
  const [emailArg, ...nameParts] = process.argv.slice(2);
  const email = String(emailArg || '').trim().toLowerCase();
  const name = nameParts.join(' ').trim();

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('\n  Usage: node db/create-admin.js <email> "<name>"\n');
    process.exit(1);
  }

  const needUrl = !process.env.DATABASE_URL && !process.env.PGHOST;
  const needPassword = !process.env.ADMIN_PASSWORD;
  if (needUrl || needPassword) console.log('\n  What you type or paste is not shown. Press Enter after each one.\n');
  const answers = await askHidden([
    ...(needUrl ? ['DATABASE_URL (copy it from Render, Environment)'] : []),
    ...(needPassword ? ['New admin password (12 characters or more)', 'The same password again'] : []),
  ]);
  if (needUrl) {
    const url = answers.shift().replace(/^DATABASE_URL=/, '').replace(/^["']|["']$/g, '');
    if (!/^postgres(ql)?:\/\/\S+$/.test(url)) throw new Error('That is not a database address. It starts with postgresql://');
    process.env.DATABASE_URL = url;
  }
  if (needPassword && answers[0] !== answers[1]) throw new Error('The two passwords are not the same. Nothing was changed.');
  const password = needPassword ? answers[0] : process.env.ADMIN_PASSWORD;

  // the passwords of the demo accounts are in the README, for everybody to read
  const host = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : process.env.PGHOST;
  if (/^demo-/i.test(password) && !['localhost', '127.0.0.1', '[::1]'].includes(host)) throw new Error('That is a demo password that anybody can look up. Choose another. Nothing was changed.');

  db = require('../config/db');
  const authModel = require('../models/authModel');
  let hash;
  try { hash = await authModel.hash(password, 'admin'); }
  catch (err) {
    console.error(`\n  ${err.message}\n`);
    process.exit(1);
  }

  const existing = await db.one('SELECT id, role FROM users WHERE lower(email) = $1', [email]);
  if (existing && existing.role !== 'admin') {
    console.error(`\n  ${email} already belongs to a ${existing.role} account. Use another email.\n`);
    await db.pool.end();
    process.exit(1);
  }

  if (existing) {
    await db.run(
      `UPDATE users SET password_hash = $2, name = COALESCE($3, name), suspended_at = NULL, suspended_reason = NULL, suspended_by = NULL,
              deleted_at = NULL, purge_after = NULL WHERE id = $1`, [existing.id, hash, name || null],
    );
    await db.run('DELETE FROM sessions WHERE user_id = $1', [existing.id]);
    console.log(`\n  Admin ${email} updated; other sessions signed out.\n`);
  } else {
    await db.tx(async (t) => {
      // the database refuses an admin whose email was not named first (migration 0044)
      await t.run("SELECT set_config('app.new_admin', $1, true)", [email]);
      await t.run(
        `INSERT INTO users (name, role, email, stage, password_hash) VALUES ($1, 'admin', $2, 'general', $3)`,
        [name || 'Admin', email, hash],
      );
    });
    console.log(`\n  Admin ${email} created. Sign in on the normal sign-in page; it opens the admin page.\n`);
  }
  await db.pool.end();
})().catch(async (err) => {
  console.error(`\n  ${err.message}\n`);
  await db?.pool.end().catch(() => {});
  process.exit(1);
});
