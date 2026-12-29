-- The day a mother was last looked at for "good to update" (models/readingReminderModel.js).
-- One row each, so she hears about her readings at most once a day, however
-- many servers are running.
CREATE TABLE IF NOT EXISTS reading_reminders (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sent_on DATE    NOT NULL
);

ALTER TABLE reading_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON reading_reminders FROM anon, authenticated;
