-- Uploaded pictures are kept in the database, so that a host that wipes its
-- disk at every deploy does not lose them. The file on disk is only a copy to
-- read from: it is written back when it is missing.
--
-- Prescriptions and reports use document_bytes (0036), which so far held only
-- the pictures of a call. This is the same for the other three: a profile
-- photo, a photo in a chat, a picture on a community post. Each row goes with
-- the thing it belongs to.
CREATE TABLE IF NOT EXISTS picture_bytes (
  user_id    INTEGER UNIQUE REFERENCES users(id)    ON DELETE CASCADE,
  message_id INTEGER UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
  post_id    INTEGER UNIQUE REFERENCES posts(id)    ON DELETE CASCADE,
  bytes      BYTEA   NOT NULL,
  CHECK (num_nonnulls(user_id, message_id, post_id) = 1)
);

ALTER TABLE picture_bytes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON picture_bytes FROM anon, authenticated;
