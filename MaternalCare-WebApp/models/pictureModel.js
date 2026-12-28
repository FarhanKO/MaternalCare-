/**
 * Picture Model — the bytes of profile photos, chat photos and community
 * pictures, in the database (migration 0050).
 *
 * The disk under data/uploads is only a copy to read from: the host wipes it
 * at every deploy. Prescriptions and reports do the same in documentModel,
 * with document_bytes.
 */
const db = require('../config/db');
const { fetchUpload } = require('../config/uploads');

/** Whose picture it is: the key in picture_bytes, and where its file name is. */
const OWNERS = {
  user: { key: 'user_id', table: 'users', name: 'avatar_file' },
  message: { key: 'message_id', table: 'messages', name: 'file_name' },
  post: { key: 'post_id', table: 'posts', name: 'image_file' },
};

module.exports = {
  /** Inside the caller's transaction, with the row it belongs to. A new one takes the old one's place. */
  async keep(t, owner, id, bytes) {
    const { key } = OWNERS[owner];
    await t.run(`INSERT INTO picture_bytes (${key}, bytes) VALUES ($1, $2) ON CONFLICT (${key}) DO UPDATE SET bytes = EXCLUDED.bytes`, [id, bytes]);
  },

  async drop(t, owner, id) {
    await t.run(`DELETE FROM picture_bytes WHERE ${OWNERS[owner].key} = $1`, [id]);
  },

  /** Absolute path of the file, written back from the database if the disk has lost it, or null. */
  pathFor(owner, dir, fileName) {
    const { key, table, name } = OWNERS[owner];
    return fetchUpload(dir, fileName, async () => (await db.one(
      `SELECT b.bytes FROM ${table} o JOIN picture_bytes b ON b.${key} = o.id WHERE o.${name} = $1`, [fileName],
    ))?.bytes);
  },
};
