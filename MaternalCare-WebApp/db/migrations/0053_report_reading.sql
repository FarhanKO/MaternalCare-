-- What was read from her test reports (Care Plus).
--
-- A report has many pages, so it is read after it is filed, while she does
-- something else. Papers added together are read together: `documents` point
-- at their reading. What was read waits in `found` until she has checked it;
-- only what she confirms is used, and then `found` is emptied.

CREATE TABLE IF NOT EXISTS report_readings (
  id           INTEGER     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       TEXT        NOT NULL DEFAULT 'reading'
               CHECK (status IN ('reading', 'ready', 'confirmed', 'nothing', 'too-long', 'unavailable')),
  -- { on, forChild, results, findings }, as read
  found        JSONB,
  -- { on, forChild, results, findings }, as she left them
  taken        JSONB,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at TIMESTAMPTZ,
  CHECK ((status = 'confirmed') = (taken IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS report_readings_user_idx ON report_readings (user_id, started_at DESC);

ALTER TABLE documents ADD COLUMN IF NOT EXISTS report_reading_id INTEGER REFERENCES report_readings(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS documents_report_reading_fk ON documents (report_reading_id) WHERE report_reading_id IS NOT NULL;

-- A yes of its own: a report says more than a prescription does.
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS report_consent_at      TIMESTAMPTZ;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS report_consent_version TEXT;

ALTER TABLE ai_usage DROP CONSTRAINT IF EXISTS ai_usage_kind_check;
ALTER TABLE ai_usage ADD CONSTRAINT ai_usage_kind_check
  CHECK (kind IN ('everyday', 'review', 'vaccine', 'exercise', 'call', 'check', 'companion', 'prescription', 'report'));

-- same lock-down as every other table (see 0002)
ALTER TABLE report_readings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON report_readings FROM anon, authenticated;
