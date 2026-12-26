-- Feedback about the app itself, sent from the profile panel to the admin.
--
-- Not clinical and not a message to a doctor: nobody on her care team sees
-- it, only an admin account does. It is hers, so it goes when her account is
-- purged (CASCADE), and it is included in her data export.

CREATE TABLE IF NOT EXISTS feedback (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT        NOT NULL CHECK (kind IN ('problem', 'idea', 'praise', 'other')),
  message     TEXT        NOT NULL CHECK (length(message) BETWEEN 1 AND 1000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- when an admin marked it read, and which one
  read_at     TIMESTAMPTZ,
  read_by     INTEGER     REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS feedback_recent ON feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS feedback_user   ON feedback (user_id);
CREATE INDEX IF NOT EXISTS feedback_unread ON feedback (created_at DESC) WHERE read_at IS NULL;

ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON feedback FROM anon, authenticated;
