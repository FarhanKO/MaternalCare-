-- What was read from a prescription, once she has checked it.
-- Nothing is kept of a reading she did not confirm.

CREATE TABLE IF NOT EXISTS prescription_readings (
  -- the paper it came from: when she removes the paper, this goes too
  document_id  INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  user_id      INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- { items, conditions, complaints, readings }, as she left them
  taken        JSONB       NOT NULL,
  -- how many reminders were set from it
  reminders    INTEGER     NOT NULL DEFAULT 0,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- when she opened the notification about it
  seen_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS prescription_readings_user_idx ON prescription_readings (user_id, confirmed_at DESC);

-- Her yes to sending the photo is separate: a photo carries whatever is
-- printed on the paper, her name included.
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS prescription_consent_at      TIMESTAMPTZ;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS prescription_consent_version TEXT;

ALTER TABLE ai_usage DROP CONSTRAINT IF EXISTS ai_usage_kind_check;
ALTER TABLE ai_usage ADD CONSTRAINT ai_usage_kind_check
  CHECK (kind IN ('everyday', 'review', 'vaccine', 'exercise', 'call', 'check', 'companion', 'prescription'));

-- same lock-down as every other table (see 0002)
ALTER TABLE prescription_readings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON prescription_readings FROM anon, authenticated;
