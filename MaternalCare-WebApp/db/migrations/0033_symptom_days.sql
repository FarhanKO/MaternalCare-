-- What she felt on each day.
--
-- `symptoms` is only the journal as it stands now: every save deletes her
-- list and writes it again, so yesterday was gone. This keeps one row per
-- symptom per day, written when she saves (symptomModel.js), and is what the
-- clinician's day-by-day history reads. The same for each child.

CREATE TABLE IF NOT EXISTS symptom_days (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  child_id   INTEGER REFERENCES children(id) ON DELETE CASCADE,
  date       DATE    NOT NULL,
  name       TEXT    NOT NULL,
  intensity  TEXT    NOT NULL CHECK (intensity IN ('mild', 'mid', 'high', 'severe')),
  -- how many days she has reported it, this one included
  day_number INTEGER NOT NULL DEFAULT 1
);

CREATE UNIQUE INDEX IF NOT EXISTS symptom_days_one_a_day
  ON symptom_days (user_id, COALESCE(child_id, 0), date, name);
CREATE INDEX IF NOT EXISTS symptom_days_child ON symptom_days (child_id) WHERE child_id IS NOT NULL;

ALTER TABLE symptom_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON symptom_days FROM anon, authenticated;

-- The one day that is still known for journals written before this table: the
-- day they were last saved. Earlier days cannot be recovered.
INSERT INTO symptom_days (user_id, child_id, date, name, intensity, day_number)
SELECT DISTINCT ON (user_id, COALESCE(child_id, 0), logged_at::date, name)
       user_id, child_id, logged_at::date, name, intensity, days_present
  FROM symptoms
 ORDER BY user_id, COALESCE(child_id, 0), logged_at::date, name, id DESC
ON CONFLICT DO NOTHING;
