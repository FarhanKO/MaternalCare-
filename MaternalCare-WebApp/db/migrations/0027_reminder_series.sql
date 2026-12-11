-- 0027 — a reminder can be one of a series
--
-- Tests, medicines, exercise and vaccinations could only be set for one day
-- (or "daily"/"weekly" forever). A course of tablets for ten days, yoga on
-- Monday, Wednesday and Friday for a month, or three chosen clinic days had
-- to be entered one at a time.
--
-- Each day of a series is still its own reminder row, so push delivery,
-- local notifications and the clinician's view need no change: every row is
-- an ordinary one-off. series_id ties the rows together so the app can show
-- them as one entry and remove them together. NULL for a single reminder.

ALTER TABLE reminders ADD COLUMN IF NOT EXISTS series_id TEXT
  CHECK (series_id IS NULL OR length(series_id) BETWEEN 1 AND 64);

CREATE INDEX IF NOT EXISTS reminders_series_idx
  ON reminders (user_id, series_id) WHERE series_id IS NOT NULL;
