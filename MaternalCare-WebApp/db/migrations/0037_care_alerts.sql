-- Two things the clinical rule library needs from the database.

-- 1. Who has already been told about what.
--
-- Saving a dangerous reading or symptom tells her care team. This remembers
-- what was sent so that saving the same journal five times in an evening is
-- one message and not five. It holds rule names, never readings: the reading
-- itself stays in `vitals` and `symptoms`.
CREATE TABLE IF NOT EXISTS care_alerts (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  child_id   INTEGER REFERENCES children(id) ON DELETE CASCADE,
  day        DATE    NOT NULL DEFAULT CURRENT_DATE,
  -- the rule that fired, as clinical/ names it: 'v:bp_crisis', 's:bleeding'
  finding    TEXT    NOT NULL,
  level      TEXT    NOT NULL CHECK (level IN ('today', 'emergency')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS care_alerts_once_a_day
  ON care_alerts (user_id, COALESCE(child_id, 0), day, finding, level);

ALTER TABLE care_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON care_alerts FROM anon, authenticated;

-- 2. A stage for after a pregnancy loss.
--
-- There was none, so a mother who miscarried had to stay "pregnant", with a
-- week that kept counting and a baby the app went on describing, or call
-- herself a new mother.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_stage_check;
ALTER TABLE users ADD CONSTRAINT users_stage_check
  CHECK (stage IN ('planning', 'pregnant', 'new-mother', 'loss', 'parent', 'general'));
